/* ==========================================================
   SubsiFlow - absences.js : record teacher absences (admin only)
   absences/{teacherId}_{date} -> teacherId, teacherName, date "YYYY-MM-DD",
   type "full"|"periods", periods[], reason, createdBy, timestamps.
   One absence per teacher per day (editing updates it).
   Deleting an absence also removes its substitutions and notifies people.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, describeError, todayISO } from "./common.js";
import { el, table, badge } from "./utils.js";
import { loadSettings, saveAbsence, deleteAbsence } from "./data.js";
import { absenceId } from "./utils.js";
import { db } from "./firebase-config.js";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "absences", title: "Absences", profile });
const settings = await loadSettings();
const adminName = profile.displayName || profile.email || "Admin";

const $ = id => document.getElementById(id);
const form = $("absenceForm"), formError = $("formError"), saveBtn = $("saveBtn");
let teachers = [], absences = [], editing = null;
const fail = err => { console.error(err); showToast(describeError(err), "error"); };

/* period checkboxes */
$("periodChecks").replaceChildren(...Array.from({ length: settings.periodsPerDay }, (_, i) =>
  el("label", {}, el("input", { type: "checkbox", value: String(i + 1) }), "P" + (i + 1))));
const typeValue = () => form.elements.aType.value;
const syncType = () => { $("periodsField").hidden = typeValue() !== "periods"; };
form.elements.aType.forEach(r => r.addEventListener("change", syncType));

$("aDate").value = todayISO();

onSnapshot(collection(db, "teachers"), snap => {
  teachers = snap.docs.map(d => d.data()).sort((a, b) => (a.fullName || "").localeCompare(b.fullName || ""));
  const keep = $("aTeacher").value;
  $("aTeacher").replaceChildren(...teachers.map(t => new Option(`${t.fullName} (${t.teacherId})`, t.teacherId)));
  if (keep) $("aTeacher").value = keep;
}, fail);

onSnapshot(collection(db, "absences"), snap => {
  absences = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  render();
}, err => { fail(err); $("listBox").replaceChildren(el("p", { class: "empty-state" }, describeError(err))); });

function render() {
  const today = todayISO();
  const view = $("viewSelect").value;
  const shown = absences
    .filter(a => view === "all" || (view === "upcoming" ? a.date >= today : a.date < today))
    .sort((a, b) => view === "past" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));

  const rows = shown.map(a => [
    a.date,
    a.teacherName,
    a.type === "full" ? "Full day" : "Periods " + (a.periods || []).join(", "),
    a.reason,
    a.date === today ? badge("Today", "warning") : a.date > today ? badge("Upcoming") : badge("Past", "success"),
    el("div", { class: "row-actions" },
      el("a", { class: "btn btn-secondary btn-sm", href: "substitutions.html?date=" + a.date }, "Substitutes"),
      el("button", { type: "button", class: "btn btn-secondary btn-sm", onclick: () => startEdit(a) }, "Edit"),
      el("button", { type: "button", class: "btn btn-danger btn-sm", onclick: () => remove(a) }, "Delete"))
  ]);
  $("listBox").replaceChildren(table(["Date", "Teacher", "Absent", "Reason", "Status", "Actions"], rows, "No absences to show."));
}
$("viewSelect").addEventListener("change", render);

/* ---------- form ---------- */
function resetForm() {
  editing = null;
  form.reset();
  $("aDate").value = todayISO();
  $("aDate").disabled = false;
  $("aTeacher").disabled = false;
  $("formTitle").textContent = "Record an absence";
  $("cancelEditBtn").hidden = true;
  formError.hidden = true;
  syncType();
}
function startEdit(a) {
  editing = a;
  $("formTitle").textContent = "Edit absence";
  $("aTeacher").value = a.teacherId;
  $("aDate").value = a.date;
  $("aTeacher").disabled = true;
  $("aDate").disabled = true;
  form.elements.aType.value = a.type;
  $("aReason").value = a.reason || "";
  $("periodChecks").querySelectorAll("input").forEach(c => { c.checked = (a.periods || []).includes(Number(c.value)); });
  $("cancelEditBtn").hidden = false;
  syncType();
  $("absenceForm").scrollIntoView({ behavior: "smooth" });
}
$("cancelEditBtn").addEventListener("click", resetForm);
const showFormError = m => { formError.textContent = m; formError.hidden = false; };

form.addEventListener("submit", async event => {
  event.preventDefault();
  formError.hidden = true;
  const teacher = teachers.find(t => t.teacherId === $("aTeacher").value);
  const date = $("aDate").value;
  const type = typeValue();
  const periods = [...$("periodChecks").querySelectorAll("input:checked")].map(c => Number(c.value));

  if (!teacher) return showFormError("Choose a teacher.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return showFormError("Choose a valid date.");
  if (type === "periods" && periods.length === 0) return showFormError("Tick at least one period.");

  if (!editing && absences.some(a => a.id === absenceId(teacher.teacherId, date))) {
    const go = await confirmDialog(`${teacher.fullName} already has an absence on ${date}. Replace it?`, { confirmText: "Replace" });
    if (!go) return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";
  try {
    await saveAbsence({ teacherId: teacher.teacherId, teacherName: teacher.fullName, date, type, periods, reason: $("aReason").value.trim() }, adminName);
    showToast("Absence saved. Open Substitutions to arrange cover.", "success");
    resetForm();
  } catch (err) {
    console.error(err);
    showFormError(describeError(err));
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save absence";
  }
});

async function remove(a) {
  const ok = await confirmDialog(
    `Delete the absence of ${a.teacherName} on ${a.date}? Any substitutions arranged for it are removed and the people involved are notified.`,
    { confirmText: "Delete absence", danger: true });
  if (!ok) return;
  try { await deleteAbsence(a, adminName); showToast("Absence deleted.", "success"); if (editing && editing.id === a.id) resetForm(); }
  catch (err) { fail(err); }
}
