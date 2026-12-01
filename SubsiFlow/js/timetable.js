/* ==========================================================
   SubsiFlow - timetable.js : timetable management (admin only)
   Saving goes through saveTimetableEntry() (data.js), a transaction
   that refuses: two entries for one class slot, or one teacher in two
   classes in the same day+period. The list updates live.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, describeError } from "./common.js";
import { el, table, DAYS, DAY_NAMES } from "./utils.js";
import { loadSettings, saveTimetableEntry, deleteTimetableEntry } from "./data.js";
import { db } from "./firebase-config.js";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "timetable", title: "Timetable", profile });
const settings = await loadSettings();

const view = document.getElementById("ttView");
const countNote = document.getElementById("countNote");
const dialog = document.getElementById("formDialog");
const form = document.getElementById("entryForm");
const formError = document.getElementById("formError");
const saveBtn = document.getElementById("saveBtn");
const F = { cls: fId("fClass"), teacher: fId("fTeacher"), subject: fId("fSubject"), day: fId("fDay") };
function fId(id) { return document.getElementById(id); }

let entries = [], classes = [], teachers = [], subjects = [];
let mode = "list", editing = null;
const fail = err => { console.error(err); showToast(describeError(err), "error"); };
const dayIndex = d => DAYS.indexOf(d);
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

/* ---------- live data ---------- */
onSnapshot(collection(db, "timetable"), snap => {
  entries = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  render();
}, err => { fail(err); view.replaceChildren(el("p", { class: "empty-state" }, describeError(err))); });
onSnapshot(collection(db, "classes"), snap => { classes = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort(byName); fillFilters(); }, fail);
onSnapshot(collection(db, "subjects"), snap => { subjects = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort(byName); fillFilters(); }, fail);
onSnapshot(collection(db, "teachers"), snap => {
  teachers = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.fullName || "").localeCompare(b.fullName || ""));
  fillFilters();
}, fail);

function fillFilters() {
  const keep = (select, first, options) => {
    const current = select.value;
    select.replaceChildren(new Option(first, ""), ...options);
    select.value = options.some(o => o.value === current) ? current : "";
  };
  keep(F.cls, "All classes", classes.map(c => new Option(c.name, c.id)));
  keep(F.teacher, "All teachers", teachers.map(t => new Option(`${t.fullName} (${t.teacherId})`, t.teacherId)));
  keep(F.subject, "All subjects", subjects.map(s => new Option(s.name, s.name)));
  keep(F.day, "All days", settings.workingDays.map(d => new Option(DAY_NAMES[d], d)));
  render();
}

/* ---------- rendering ---------- */
function filtered() {
  return entries.filter(e =>
    (!F.cls.value || e.classId === F.cls.value) && (!F.teacher.value || e.teacherId === F.teacher.value) &&
    (!F.subject.value || e.subject === F.subject.value) && (!F.day.value || e.day === F.day.value));
}

function render() {
  document.getElementById("listBtn").classList.toggle("active", mode === "list");
  document.getElementById("gridBtn").classList.toggle("active", mode === "grid");
  const shown = filtered();
  if (mode === "grid") renderGrid(shown); else renderList(shown);
  countNote.textContent = "Showing " + shown.length + " of " + entries.length + " entries";
}

function renderList(shown) {
  const rows = [...shown]
    .sort((a, b) => dayIndex(a.day) - dayIndex(b.day) || a.period - b.period || a.className.localeCompare(b.className))
    .map(e => [DAY_NAMES[e.day], e.period, e.className, e.subject, e.teacherName,
      el("div", { class: "row-actions" },
        el("button", { type: "button", class: "btn btn-secondary btn-sm", onclick: () => openDialog(e) }, "Edit"),
        el("button", { type: "button", class: "btn btn-danger btn-sm", onclick: () => remove(e) }, "Delete"))]);
  view.replaceChildren(table(["Day", "Period", "Class", "Subject", "Teacher", "Actions"], rows,
    entries.length ? "No entries match the filters." : "No timetable entries yet. Click \"Add entry\"."));
}

function renderGrid(shown) {
  if (!F.cls.value && !F.teacher.value) {
    view.replaceChildren(el("p", { class: "empty-state" }, "Choose a class or a teacher in the filters to see the weekly grid."));
    return;
  }
  const days = F.day.value ? [F.day.value] : settings.workingDays;
  const head = el("tr", {}, el("th", {}, "Period"), days.map(d => el("th", {}, DAY_NAMES[d])));
  const body = [];
  for (let p = 1; p <= settings.periodsPerDay; p++) {
    body.push(el("tr", {}, el("td", { class: "tt-period" }, p), days.map(d => {
      const e = shown.find(x => x.day === d && x.period === p);
      const label = e ? (F.cls.value && !F.teacher.value ? [e.subject, el("small", {}, e.teacherName)] : [e.className, el("small", {}, e.subject)]) : "+";
      return el("td", {}, el("button", {
        type: "button", class: "tt-cell" + (e ? " filled" : ""),
        onclick: () => e ? openDialog(e) : openDialog(null, { day: d, period: p })
      }, label));
    })));
  }
  view.replaceChildren(el("div", { class: "table-wrap" }, el("table", { class: "data-table tt-grid" }, el("thead", {}, head), el("tbody", {}, body))));
}

Object.values(F).forEach(s => s.addEventListener("change", render));
document.getElementById("listBtn").addEventListener("click", () => { mode = "list"; render(); });
document.getElementById("gridBtn").addEventListener("click", () => { mode = "grid"; render(); });

/* ---------- dialog ---------- */
const showFormError = m => { formError.textContent = m; formError.hidden = false; };

function openDialog(entry, preset = {}) {
  if (classes.length === 0 || subjects.length === 0 || teachers.length === 0) {
    showToast("Add at least one class, subject and teacher first.", "error");
    return;
  }
  editing = entry;
  formError.hidden = true;
  document.getElementById("dialogTitle").textContent = entry ? "Edit timetable entry" : "Add timetable entry";
  fId("eDay").replaceChildren(...settings.workingDays.map(d => new Option(DAY_NAMES[d], d)));
  fId("ePeriod").replaceChildren(...Array.from({ length: settings.periodsPerDay }, (_, i) => new Option("Period " + (i + 1), String(i + 1))));
  fId("eClass").replaceChildren(...classes.map(c => new Option(c.name, c.id)));
  fId("eSubject").replaceChildren(...subjects.map(s => new Option(s.name, s.name)));
  fId("eTeacher").replaceChildren(...teachers.map(t => new Option(`${t.fullName} (${(t.subjects || []).join(", ")})`, t.teacherId)));

  fId("eDay").value = entry ? entry.day : preset.day || F.day.value || settings.workingDays[0];
  fId("ePeriod").value = String(entry ? entry.period : preset.period || 1);
  fId("eClass").value = entry ? entry.classId : F.cls.value || classes[0].id;
  fId("eSubject").value = entry ? entry.subject : F.subject.value || subjects[0].name;
  fId("eTeacher").value = entry ? entry.teacherId : F.teacher.value || teachers[0].teacherId;
  dialog.showModal();
}
document.getElementById("addBtn").addEventListener("click", () => openDialog(null));
document.getElementById("cancelBtn").addEventListener("click", () => dialog.close());

form.addEventListener("submit", async event => {
  event.preventDefault();
  formError.hidden = true;
  const cls = classes.find(c => c.id === fId("eClass").value);
  const teacher = teachers.find(t => t.teacherId === fId("eTeacher").value);
  const subject = fId("eSubject").value;
  const day = fId("eDay").value;
  const period = Number(fId("ePeriod").value);
  if (!cls || !teacher || !subject || !day || !(period >= 1)) return showFormError("Please fill in every field.");

  if (!(teacher.subjects || []).some(s => s.toLowerCase() === subject.toLowerCase())) {
    const go = await confirmDialog(`${teacher.fullName} is not registered to teach ${subject}. Save anyway?`, { confirmText: "Save anyway" });
    if (!go) return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";
  try {
    await saveTimetableEntry(editing, {
      day, period, classId: cls.id, className: cls.name, subject, teacherId: teacher.teacherId, teacherName: teacher.fullName
    });
    dialog.close();
    showToast("Timetable entry saved.", "success");
  } catch (err) {
    console.error(err);
    showFormError(describeError(err));
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save entry";
  }
});

async function remove(e) {
  const ok = await confirmDialog(`Delete ${e.className} ${e.subject} (${DAY_NAMES[e.day]}, period ${e.period})?`, { confirmText: "Delete", danger: true });
  if (!ok) return;
  try { await deleteTimetableEntry(e); showToast("Entry deleted.", "success"); } catch (err) { fail(err); }
}
