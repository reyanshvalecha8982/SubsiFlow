/* ==========================================================
   SubsiFlow - timetable.js : weekly timetable per class (admin only)
   Each cell is one timetable/{day}_{period}_{classId} document.
   Saving goes through saveTimetableEntry(), which refuses a double-booked
   class slot or teacher (see data.js).
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, describeError } from "./common.js";
import { el } from "./utils.js";
import { loadSettings, saveTimetableEntry, deleteTimetableEntry } from "./data.js";
import { db } from "./firebase-config.js";
import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "timetable", title: "Timetable", profile });
const settings = await loadSettings();
const DAYS = settings.workingDays;
const PERIODS = Array.from({ length: settings.periodsPerDay }, (_, i) => i + 1);

const $ = id => document.getElementById(id);
const fail = err => { console.error(err); showToast(describeError(err), "error"); };

let classes = [], teachers = [], entries = [];
let classId = null, unwatch = null;
let slot = null; // { day, period, old }

onSnapshot(collection(db, "classes"), snap => {
  classes = snap.docs.map(d => ({ id: d.id, name: d.data().name || d.id }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const select = $("classSelect");
  select.replaceChildren(...(classes.length ? classes.map(c => new Option(c.name, c.id)) : [new Option("No classes yet", "")]));
  if (!classes.some(c => c.id === classId)) pickClass(classes[0] ? classes[0].id : null);
  else select.value = classId;
}, fail);

onSnapshot(collection(db, "teachers"), snap => {
  teachers = snap.docs.map(d => d.data()).sort((a, b) => (a.fullName || "").localeCompare(b.fullName || ""));
}, fail);

onSnapshot(collection(db, "subjects"), snap => {
  $("subjectOptions").replaceChildren(...snap.docs.map(d => new Option(d.data().name)));
}, fail);

function pickClass(id) {
  classId = id;
  $("classSelect").value = id || "";
  if (unwatch) { unwatch(); unwatch = null; }
  entries = [];
  renderGrid();
  if (!id) return;
  unwatch = onSnapshot(query(collection(db, "timetable"), where("classId", "==", id)), snap => {
    entries = snap.docs.map(d => d.data());
    renderGrid();
  }, fail);
}
$("classSelect").addEventListener("change", e => pickClass(e.target.value || null));

function renderGrid() {
  const cls = classes.find(c => c.id === classId);
  $("gridTitle").textContent = cls ? "Timetable for " + cls.name : "Timetable";
  const box = $("gridBox");
  if (!cls) { box.replaceChildren(el("p", { class: "empty-state" }, "Add a class on the Classes & subjects page first.")); return; }

  const find = (day, period) => entries.find(e => e.day === day && e.period === period);
  box.replaceChildren(el("table", { class: "tt-grid editable" },
    el("thead", {}, el("tr", {}, el("th", { class: "period" }, "Period"), DAYS.map(d => el("th", {}, d)))),
    el("tbody", {}, PERIODS.map(p => el("tr", {},
      el("th", { class: "period", scope: "row" }, String(p)),
      DAYS.map(d => {
        const e = find(d, p);
        return el("td", {}, el("button", {
          type: "button", class: "tt-slot" + (e ? " filled" : ""), "aria-label": `${d} period ${p}`,
          onclick: () => openDialog(d, p, e || null)
        }, e ? [el("strong", {}, e.subject), el("small", {}, e.teacherName)] : "+"));
      }))))));
}

/* ---------- dialog ---------- */
function openDialog(day, period, old) {
  const cls = classes.find(c => c.id === classId);
  slot = { day, period, old };
  $("slotForm").reset();
  $("slotError").hidden = true;
  $("slotTitle").textContent = (old ? "Edit" : "Add") + " class: " + cls.name;
  $("slotWhen").textContent = `${day}, period ${period}`;
  $("slotTeacher").replaceChildren(new Option("Choose a teacher…", ""),
    ...teachers.map(t => new Option(`${t.fullName} (${t.teacherId})`, t.teacherId)));
  if (old) { $("slotSubject").value = old.subject; $("slotTeacher").value = old.teacherId; }
  $("slotDelete").hidden = !old;
  $("slotDialog").showModal();
}
$("slotCancel").addEventListener("click", () => $("slotDialog").close());

$("slotForm").addEventListener("submit", async event => {
  event.preventDefault();
  const err = $("slotError");
  err.hidden = true;
  const subject = $("slotSubject").value.trim().replace(/\s+/g, " ");
  const teacher = teachers.find(t => t.teacherId === $("slotTeacher").value);
  if (!subject) { err.textContent = "Enter the subject."; err.hidden = false; return; }
  if (!teacher) { err.textContent = "Choose a teacher."; err.hidden = false; return; }

  const cls = classes.find(c => c.id === classId);
  const btn = $("slotSave");
  btn.disabled = true;
  btn.textContent = "Saving...";
  try {
    await saveTimetableEntry(slot.old, {
      day: slot.day, period: slot.period, classId: cls.id, className: cls.name,
      subject, teacherId: teacher.teacherId, teacherName: teacher.fullName
    });
    $("slotDialog").close();
    showToast("Timetable saved.", "success");
  } catch (e) {
    console.error(e);
    err.textContent = describeError(e);
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "Save";
  }
});

$("slotDelete").addEventListener("click", async () => {
  if (!slot.old) return;
  if (!await confirmDialog("Remove this period from the timetable?", { confirmText: "Remove", danger: true })) return;
  try {
    await deleteTimetableEntry(slot.old);
    $("slotDialog").close();
    showToast("Period removed.", "success");
  } catch (e) { fail(e); }
});
