/* ==========================================================
   SubsiFlow - students.js : student management (admin only)
   students/{STUDENT_ID} -> studentId, fullName, classId, className, email, uid
   users/{uid}           -> role:"student", classId, className, studentId, active
   Students log in to see their class's substitutions and announcements.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, toEmail, describeError } from "./common.js";
import { el, table } from "./utils.js";
import { withNewLogin } from "./accounts.js";
import { db } from "./firebase-config.js";
import {
  collection, doc, getDoc, onSnapshot, runTransaction, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "students", title: "Students", profile });

const listBox = document.getElementById("listBox");
const countNote = document.getElementById("countNote");
const searchEl = document.getElementById("searchInput");
const classFilter = document.getElementById("classFilter");
const dialog = document.getElementById("formDialog");
const form = document.getElementById("studentForm");
const formError = document.getElementById("formError");
const saveBtn = document.getElementById("saveBtn");
const classSelect = document.getElementById("classSelect");

let students = [], classes = [], editing = null;
const fail = err => { console.error(err); showToast(describeError(err), "error"); };

onSnapshot(collection(db, "classes"), snap => {
  classes = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const current = classFilter.value;
  classFilter.replaceChildren(new Option("All classes", ""), ...classes.map(c => new Option(c.name, c.id)));
  classFilter.value = classes.some(c => c.id === current) ? current : "";
  render();
}, fail);

onSnapshot(collection(db, "students"), snap => {
  students = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.fullName || "").localeCompare(b.fullName || ""));
  render();
}, err => { fail(err); listBox.replaceChildren(el("p", { class: "empty-state" }, describeError(err))); });

function render() {
  const text = searchEl.value.trim().toLowerCase();
  const cls = classFilter.value;
  const shown = students.filter(s => (!cls || s.classId === cls) &&
    (!text || [s.studentId, s.fullName].join(" ").toLowerCase().includes(text)));
  const rows = shown.map(s => [s.studentId, s.fullName, s.className, s.email,
    el("div", { class: "row-actions" },
      el("button", { type: "button", class: "btn btn-secondary btn-sm", onclick: () => openDialog(s) }, "Edit"),
      el("button", { type: "button", class: "btn btn-danger btn-sm", onclick: () => remove(s) }, "Delete"))]);
  listBox.replaceChildren(table(["Student ID", "Name", "Class", "Login", "Actions"], rows,
    students.length ? "No students match your search." : "No students yet. Add classes first, then click \"Add student\"."));
  countNote.textContent = "Showing " + shown.length + " of " + students.length + " students";
}
searchEl.addEventListener("input", render);
classFilter.addEventListener("change", render);

const showFormError = m => { formError.textContent = m; formError.hidden = false; };

function openDialog(student) {
  editing = student;
  form.reset();
  formError.hidden = true;
  document.getElementById("dialogTitle").textContent = student ? "Edit student" : "Add student";
  classSelect.replaceChildren(...classes.map(c => new Option(c.name, c.id)));
  document.getElementById("studentId").disabled = !!student;
  document.getElementById("login").disabled = !!student;
  document.getElementById("passwordField").hidden = !!student;
  if (student) {
    document.getElementById("studentId").value = student.studentId;
    document.getElementById("fullName").value = student.fullName;
    document.getElementById("login").value = student.email || "";
    classSelect.value = student.classId;
  }
  dialog.showModal();
}
document.getElementById("addBtn").addEventListener("click", () => {
  if (classes.length === 0) { showToast("Add at least one class first (Classes & Subjects).", "error"); return; }
  openDialog(null);
});
document.getElementById("cancelBtn").addEventListener("click", () => dialog.close());

form.addEventListener("submit", async event => {
  event.preventDefault();
  formError.hidden = true;
  const fullName = document.getElementById("fullName").value.trim().replace(/\s+/g, " ");
  const cls = classes.find(c => c.id === classSelect.value);
  if (fullName.length < 2) return showFormError("Please enter the student's full name.");
  if (!cls) return showFormError("Choose a class.");

  let data = { fullName, classId: cls.id, className: cls.name };
  if (!editing) {
    const studentId = document.getElementById("studentId").value.trim().toUpperCase();
    const loginRaw = document.getElementById("login").value.trim();
    const password = document.getElementById("password").value;
    if (!/^[A-Z0-9_-]{2,20}$/.test(studentId)) return showFormError("Student ID must be 2-20 letters, numbers, - or _.");
    if (!loginRaw) return showFormError("Enter a username or email for the login.");
    if (!loginRaw.includes("@") && !/^[a-z0-9._-]{3,30}$/i.test(loginRaw)) return showFormError("Username must be 3-30 letters, numbers, dots, - or _ (no spaces).");
    const email = toEmail(loginRaw);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showFormError("That email address looks invalid.");
    if (password.length < 8) return showFormError("Password must be at least 8 characters.");
    data = { ...data, studentId, email, password };
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";
  try {
    if (editing) await update(editing, data); else await create(data);
    dialog.close();
    showToast("Student saved.", "success");
  } catch (err) {
    console.error(err);
    showFormError(err && err.code === "app/duplicate-id" ? "A student with this ID already exists." : describeError(err));
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save student";
  }
});

async function create(d) {
  const ref = doc(db, "students", d.studentId);
  if ((await getDoc(ref)).exists()) throw { code: "app/duplicate-id" };
  await withNewLogin(d.email, d.password, async uid => {
    await runTransaction(db, async tx => {
      if ((await tx.get(ref)).exists()) throw { code: "app/duplicate-id" };
      tx.set(doc(db, "users", uid), {
        email: d.email, displayName: d.fullName, role: "student", active: true,
        studentId: d.studentId, classId: d.classId, className: d.className, createdAt: serverTimestamp()
      });
      tx.set(ref, {
        studentId: d.studentId, fullName: d.fullName, classId: d.classId, className: d.className,
        email: d.email, uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
    });
  });
}

async function update(s, d) {
  const batch = writeBatch(db);
  batch.update(doc(db, "students", s.id), { fullName: d.fullName, classId: d.classId, className: d.className, updatedAt: serverTimestamp() });
  if (s.uid) batch.update(doc(db, "users", s.uid), { displayName: d.fullName, classId: d.classId, className: d.className });
  await batch.commit();
}

async function remove(s) {
  const ok = await confirmDialog(
    `Delete ${s.fullName} (${s.studentId})? Their login will stop working. To reuse the same username/email later, also delete that user in Firebase Authentication.`,
    { confirmText: "Delete student", danger: true });
  if (!ok) return;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, "students", s.id));
    if (s.uid) batch.delete(doc(db, "users", s.uid));
    await batch.commit();
    showToast("Student deleted.", "success");
  } catch (err) { fail(err); }
}
