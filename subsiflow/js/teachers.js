/* ==========================================================
   SubsiFlow - teachers.js : teacher management (admin only)

   teachers/{TEACHER_ID} -> teacherId, fullName, email, uid, subjects[], classes[], phone, timestamps
   users/{uid}           -> email, displayName, role:"teacher", active:true, teacherId
   The Teacher ID is the document ID, so it is unique by design.
   Subjects/classes typed here are matched (case-insensitively) to the
   subjects/classes collections; missing ones are created automatically so
   names stay consistent for substitute matching.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, toEmail, describeError } from "./common.js";
import { el, slug } from "./utils.js";
import { withNewLogin } from "./accounts.js";
import { db } from "./firebase-config.js";
import {
  collection, doc, getDoc, onSnapshot, runTransaction, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "teachers", title: "Teachers", profile });

const rowsEl = document.getElementById("teacherRows");
const countEl = document.getElementById("teacherCount");
const searchEl = document.getElementById("searchInput");
const filterEl = document.getElementById("subjectFilter");
const dialog = document.getElementById("teacherDialog");
const form = document.getElementById("teacherForm");
const formError = document.getElementById("formError");
const saveBtn = document.getElementById("saveBtn");

let teachers = [], subjectDocs = [], classDocs = [];
let editing = null;

/* ---------- chip input (subjects, classes) ---------- */
function createChipInput(root) {
  const chipsEl = root.querySelector(".chips");
  const input = root.querySelector("input");
  let values = [];
  function render() {
    chipsEl.replaceChildren();
    values.forEach(value => chipsEl.appendChild(el("span", { class: "chip" }, value,
      el("button", { type: "button", "aria-label": "Remove " + value,
        onclick: () => { values = values.filter(v => v !== value); render(); } }, "\u00d7"))));
  }
  function add(raw) {
    const value = raw.trim().replace(/\s+/g, " ");
    if (value && !values.some(v => v.toLowerCase() === value.toLowerCase())) values.push(value);
    render();
  }
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(input.value.replace(/,/g, "")); input.value = ""; }
    else if (event.key === "Backspace" && !input.value && values.length) { values.pop(); render(); }
  });
  input.addEventListener("blur", () => { add(input.value); input.value = ""; });
  return {
    get() { add(input.value); input.value = ""; return [...values]; },
    set(list) { values = [...list]; input.value = ""; render(); }
  };
}
const subjectsInput = createChipInput(document.getElementById("subjectsInput"));
const classesInput = createChipInput(document.getElementById("classesInput"));

/* ---------- live data ---------- */
const fail = err => { console.error(err); showToast(describeError(err), "error"); };

onSnapshot(collection(db, "teachers"), snap => {
  teachers = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.fullName || "").localeCompare(b.fullName || ""));
  refreshSubjectOptions();
  renderTable();
}, err => { rowsEl.replaceChildren(messageRow(describeError(err))); fail(err); });

onSnapshot(collection(db, "subjects"), snap => {
  subjectDocs = snap.docs.map(d => d.data().name);
  refreshSuggestions();
}, fail);
onSnapshot(collection(db, "classes"), snap => {
  classDocs = snap.docs.map(d => d.data().name);
  refreshSuggestions();
}, fail);

function refreshSuggestions() {
  const fill = (id, names) => document.getElementById(id).replaceChildren(...names.map(n => new Option(n)));
  fill("subjectSuggestions", subjectDocs);
  fill("classSuggestions", classDocs);
}

function refreshSubjectOptions() {
  const map = new Map();
  teachers.forEach(t => (t.subjects || []).forEach(s => map.set(s.toLowerCase(), s)));
  const subjects = [...map.values()].sort((a, b) => a.localeCompare(b));
  const current = filterEl.value;
  filterEl.replaceChildren(new Option("All subjects", ""), ...subjects.map(s => new Option(s, s)));
  filterEl.value = subjects.includes(current) ? current : "";
}

/* ---------- table ---------- */
function messageRow(text) {
  return el("tr", {}, el("td", { colSpan: 7, class: "empty-state" }, text));
}
const badges = list => el("div", { class: "cell-badges" }, (list || []).map(i => el("span", { class: "badge" }, i)));

function renderTable() {
  const text = searchEl.value.trim().toLowerCase();
  const subject = filterEl.value;
  const shown = teachers.filter(t => {
    if (subject && !(t.subjects || []).includes(subject)) return false;
    if (!text) return true;
    return [t.teacherId, t.fullName, t.email, ...(t.subjects || [])].join(" ").toLowerCase().includes(text);
  });

  rowsEl.replaceChildren();
  if (teachers.length === 0) rowsEl.appendChild(messageRow("No teachers yet. Click \"Add teacher\" to create the first one."));
  else if (shown.length === 0) rowsEl.appendChild(messageRow("No teachers match your search."));
  else shown.forEach(t => rowsEl.appendChild(el("tr", {},
    el("td", {}, t.teacherId), el("td", {}, t.fullName), el("td", {}, t.email || "-"),
    el("td", {}, badges(t.subjects)), el("td", {}, badges(t.classes)), el("td", {}, t.phone || "-"),
    el("td", {}, el("div", { class: "row-actions" },
      el("button", { type: "button", class: "btn btn-secondary btn-sm", onclick: () => openDialog(t) }, "Edit"),
      el("button", { type: "button", class: "btn btn-danger btn-sm", onclick: () => deleteTeacher(t) }, "Delete"))))));
  countEl.textContent = "Showing " + shown.length + " of " + teachers.length + " teachers";
}
searchEl.addEventListener("input", renderTable);
filterEl.addEventListener("change", renderTable);

/* ---------- dialog ---------- */
const showFormError = message => { formError.textContent = message; formError.hidden = false; };

function openDialog(teacher) {
  editing = teacher;
  form.reset();
  formError.hidden = true;
  document.getElementById("dialogTitle").textContent = teacher ? "Edit teacher" : "Add teacher";
  form.teacherId.disabled = !!teacher;
  form.login.disabled = !!teacher;
  document.getElementById("passwordField").hidden = !!teacher;
  if (teacher) {
    form.teacherId.value = teacher.teacherId || "";
    form.fullName.value = teacher.fullName || "";
    form.login.value = teacher.email || "";
    form.phone.value = teacher.phone || "";
  }
  subjectsInput.set(teacher ? teacher.subjects || [] : []);
  classesInput.set(teacher ? teacher.classes || [] : []);
  dialog.showModal();
}
document.getElementById("addTeacherBtn").addEventListener("click", () => openDialog(null));
document.getElementById("cancelBtn").addEventListener("click", () => dialog.close());

/** Maps typed names to existing spellings; returns the final list and the names to create. */
function canonical(typed, existing, normalize) {
  const final = [], toCreate = [];
  for (const raw of typed) {
    const name = normalize(raw);
    const found = existing.find(e => e.toLowerCase() === name.toLowerCase());
    if (found) final.push(found);
    else { final.push(name); toCreate.push(name); }
  }
  return { final, toCreate };
}

function readForm() {
  const fail = message => { showFormError(message); return null; };
  const fullName = form.fullName.value.trim().replace(/\s+/g, " ");
  const phone = form.phone.value.trim();
  const typedSubjects = subjectsInput.get();
  const typedClasses = classesInput.get();

  if (fullName.length < 2) return fail("Please enter the teacher's full name.");
  if (typedSubjects.length === 0) return fail("Add at least one subject.");
  if ([...typedSubjects, ...typedClasses].some(n => !slug(n))) return fail("Subjects and classes must contain letters or numbers.");
  if (phone && !/^[0-9+()\-\s]{6,20}$/.test(phone)) return fail("Contact number looks invalid.");

  const subj = canonical(typedSubjects, subjectDocs, v => v.trim().replace(/\s+/g, " "));
  const cls = canonical(typedClasses, classDocs, v => v.trim().replace(/\s+/g, " ").toUpperCase());
  const data = { fullName, phone, subjects: subj.final, classes: cls.final, newSubjects: subj.toCreate, newClasses: cls.toCreate };
  if (editing) return data;

  const teacherId = form.teacherId.value.trim().toUpperCase();
  const loginRaw = form.login.value.trim();
  const password = form.password.value;
  if (!/^[A-Z0-9_-]{2,20}$/.test(teacherId)) return fail("Teacher ID must be 2-20 letters, numbers, - or _.");
  if (!loginRaw) return fail("Enter a username or email for the login.");
  if (!loginRaw.includes("@") && !/^[a-z0-9._-]{3,30}$/i.test(loginRaw)) return fail("Username must be 3-30 letters, numbers, dots, - or _ (no spaces).");
  const email = toEmail(loginRaw);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email address looks invalid.");
  if (password.length < 8) return fail("Password must be at least 8 characters.");
  return { ...data, teacherId, email, password };
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  formError.hidden = true;
  const data = readForm();
  if (!data) return;
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";
  try {
    if (editing) await updateTeacher(editing, data); else await createTeacher(data);
    dialog.close();
    showToast("Teacher saved.", "success");
  } catch (err) {
    if (err && err.code === "app/cancelled") return;
    console.error(err);
    showFormError(describeError(err));
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save teacher";
  }
});

/* ---------- writes ---------- */
function writeNewNames(write, d) {
  d.newSubjects.forEach(name => write(doc(db, "subjects", slug(name)), { name, createdAt: serverTimestamp() }));
  d.newClasses.forEach(name => write(doc(db, "classes", slug(name)), { name, createdAt: serverTimestamp() }));
}

async function createTeacher(d) {
  const teacherRef = doc(db, "teachers", d.teacherId);
  if ((await getDoc(teacherRef)).exists()) throw { code: "app/duplicate-id" };

  if (teachers.some(t => (t.fullName || "").toLowerCase() === d.fullName.toLowerCase())) {
    const go = await confirmDialog(`A teacher named "${d.fullName}" already exists. Add this one anyway?`, { confirmText: "Add anyway" });
    if (!go) throw { code: "app/cancelled" };
  }

  await withNewLogin(d.email, d.password, async uid => {
    await runTransaction(db, async tx => {
      if ((await tx.get(teacherRef)).exists()) throw { code: "app/duplicate-id" };
      tx.set(doc(db, "users", uid), {
        email: d.email, displayName: d.fullName, role: "teacher", active: true, teacherId: d.teacherId, createdAt: serverTimestamp()
      });
      tx.set(teacherRef, {
        teacherId: d.teacherId, fullName: d.fullName, email: d.email, uid,
        subjects: d.subjects, classes: d.classes, phone: d.phone,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      writeNewNames((ref, data) => tx.set(ref, data), d);
    });
  });
}

async function updateTeacher(t, d) {
  const batch = writeBatch(db);
  batch.update(doc(db, "teachers", t.id), {
    teacherId: t.teacherId, fullName: d.fullName, subjects: d.subjects,
    classes: d.classes, phone: d.phone, updatedAt: serverTimestamp()
  });
  if (t.uid) batch.update(doc(db, "users", t.uid), { displayName: d.fullName });
  writeNewNames((ref, data) => batch.set(ref, data), d);
  await batch.commit();
}

async function deleteTeacher(t) {
  const ok = await confirmDialog(
    `Delete ${t.fullName} (${t.teacherId})? Their login will stop working and the teacher record is removed. ` +
    "Delete their timetable entries first if they still teach. To reuse the same username/email later, also delete that user in Firebase Authentication.",
    { confirmText: "Delete teacher", danger: true });
  if (!ok) return;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, "teachers", t.id));
    if (t.uid) batch.delete(doc(db, "users", t.uid));
    await batch.commit();
    showToast("Teacher deleted.", "success");
  } catch (err) { fail(err); }
}
