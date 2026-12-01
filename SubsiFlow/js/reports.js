/* ==========================================================
   SubsiFlow - reports.js : import, export and reports (admin only)
   Export: CSV files (open in Excel). Import: timetable CSV, validated
   row by row and saved through saveTimetableEntry(), so the same
   no-double-booking transaction protects imported data.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, describeError, todayISO } from "./common.js";
import { el, table, badge, DAYS, normalizeDay, parseCSV, downloadCSV, slug } from "./utils.js";
import { loadSettings, saveTimetableEntry } from "./data.js";
import { db } from "./firebase-config.js";
import { collection, getDocs, query, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "reports", title: "Import / Export", profile });
const settings = await loadSettings();
const $ = id => document.getElementById(id);
const fail = err => { console.error(err); showToast(describeError(err), "error"); };
const all = async name => (await getDocs(collection(db, name))).docs.map(d => ({ id: d.id, ...d.data() }));
const iso = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

$("fromDate").value = iso(-30);
$("toDate").value = todayISO();

/* ---------- history + report ---------- */
async function loadHistory() {
  const from = $("fromDate").value, to = $("toDate").value;
  if (!from || !to || from > to) throw new Error("Choose a valid date range.");
  const snap = await getDocs(query(collection(db, "substitutions"), where("date", ">=", from), where("date", "<=", to)));
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.date.localeCompare(a.date) || a.period - b.period);
}

$("loadBtn").addEventListener("click", async () => {
  try {
    const list = await loadHistory();
    const statusBadge = s => badge(s, s === "approved" ? "success" : s === "pending" ? "warning" : "danger");
    $("historyBox").replaceChildren(table(["Date", "Period", "Class", "Subject", "Absent teacher", "Substitute", "Status"],
      list.map(s => [s.date, s.period, s.className, s.subject, s.absentTeacherName, s.substituteTeacherName, statusBadge(s.status)]),
      "No substitutions in this range."));

    const counts = new Map();
    list.filter(s => s.status === "approved").forEach(s => counts.set(s.substituteTeacherName, (counts.get(s.substituteTeacherName) || 0) + 1));
    const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    $("summaryBox").replaceChildren(el("h3", { class: "section-title" }, "Periods covered per teacher (approved)"),
      table(["Teacher", "Periods covered"], rows, "No approved substitutions in this range."));
  } catch (err) { fail(err); }
});

/* ---------- exports ---------- */
const EXPORTS = {
  teachers: async () => ({
    name: "teachers.csv",
    rows: [["TeacherID", "Name", "Login", "Subjects", "Classes", "Phone"],
      ...(await all("teachers")).sort((a, b) => a.teacherId.localeCompare(b.teacherId))
        .map(t => [t.teacherId, t.fullName, t.email, (t.subjects || []).join("; "), (t.classes || []).join("; "), t.phone || ""])]
  }),
  timetable: async () => ({
    name: "timetable.csv",
    rows: [["Day", "Period", "Class", "Subject", "TeacherID", "Teacher"],
      ...(await all("timetable")).sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.period - b.period || a.className.localeCompare(b.className))
        .map(e => [e.day, e.period, e.className, e.subject, e.teacherId, e.teacherName])]
  }),
  absences: async () => ({
    name: "absences.csv",
    rows: [["Date", "TeacherID", "Teacher", "Type", "Periods", "Reason"],
      ...(await all("absences")).sort((a, b) => b.date.localeCompare(a.date))
        .map(a => [a.date, a.teacherId, a.teacherName, a.type, (a.periods || []).join("; "), a.reason || ""])]
  }),
  substitutions: async () => ({
    name: "substitutions_" + $("fromDate").value + "_to_" + $("toDate").value + ".csv",
    rows: [["Date", "Period", "Class", "Subject", "Absent teacher", "Substitute", "Status", "Decided by"],
      ...(await loadHistory()).map(s => [s.date, s.period, s.className, s.subject, s.absentTeacherName, s.substituteTeacherName, s.status, s.decidedBy || ""])]
  })
};
document.querySelectorAll("[data-export]").forEach(btn => btn.addEventListener("click", async () => {
  try {
    const { name, rows } = await EXPORTS[btn.dataset.export]();
    if (rows.length <= 1) { showToast("Nothing to export yet.", "info"); return; }
    downloadCSV(name, rows);
  } catch (err) { fail(err); }
}));

/* ---------- timetable import ---------- */
$("templateBtn").addEventListener("click", () =>
  downloadCSV("timetable_template.csv", [["Day", "Period", "Class", "Subject", "TeacherID"], ["Mon", 1, "8A", "Maths", "T001"]]));

let pending = [];

$("csvFile").addEventListener("change", async event => {
  pending = [];
  $("importBtn").disabled = true;
  const file = event.target.files[0];
  if (!file) return;
  const out = $("importResult");
  try {
    const rows = parseCSV(await file.text());
    const header = (rows.shift() || []).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
    const col = name => header.indexOf(name);
    const teacherCol = col("teacherid") >= 0 ? col("teacherid") : col("teacher");
    const idx = { day: col("day"), period: col("period"), cls: col("class"), subject: col("subject"), teacher: teacherCol };
    if (Object.values(idx).some(i => i < 0)) throw new Error("Header row must contain: Day, Period, Class, Subject, TeacherID.");

    const [classes, subjects, teachers] = await Promise.all([all("classes"), all("subjects"), all("teachers")]);
    const errors = [], seenClass = new Set(), seenTeacher = new Set();

    rows.forEach((r, i) => {
      const line = i + 2;
      const day = normalizeDay(r[idx.day]);
      const period = Number(String(r[idx.period]).trim());
      const cls = classes.find(c => c.id === slug(r[idx.cls]));
      const subject = subjects.find(s => s.name.toLowerCase() === String(r[idx.subject]).trim().toLowerCase());
      const teacher = teachers.find(t => t.teacherId === String(r[idx.teacher]).trim().toUpperCase());

      if (!day || !settings.workingDays.includes(day)) return errors.push(`Line ${line}: day "${r[idx.day]}" is not a working day.`);
      if (!Number.isInteger(period) || period < 1 || period > settings.periodsPerDay) return errors.push(`Line ${line}: period must be 1-${settings.periodsPerDay}.`);
      if (!cls) return errors.push(`Line ${line}: class "${r[idx.cls]}" does not exist.`);
      if (!subject) return errors.push(`Line ${line}: subject "${r[idx.subject]}" does not exist.`);
      if (!teacher) return errors.push(`Line ${line}: teacher "${r[idx.teacher]}" does not exist.`);
      const classKey = day + period + cls.id, teacherKey = day + period + teacher.teacherId;
      if (seenClass.has(classKey)) return errors.push(`Line ${line}: ${cls.name} already has a class in this period in the file.`);
      if (seenTeacher.has(teacherKey)) return errors.push(`Line ${line}: ${teacher.fullName} is in two classes in this period in the file.`);
      seenClass.add(classKey); seenTeacher.add(teacherKey);
      pending.push({ day, period, classId: cls.id, className: cls.name, subject: subject.name, teacherId: teacher.teacherId, teacherName: teacher.fullName });
    });
    showImportSummary(out, `${pending.length} valid row(s), ${errors.length} problem(s).`, errors);
    $("importBtn").disabled = pending.length === 0;
  } catch (err) {
    pending = [];
    showImportSummary(out, err.message || "Could not read the file.", []);
  }
});

function showImportSummary(out, text, errors) {
  out.replaceChildren(el("p", { class: "table-note" }, text),
    errors.length ? el("ul", { class: "import-errors" }, errors.slice(0, 30).map(e => el("li", {}, e)), errors.length > 30 ? el("li", {}, `...and ${errors.length - 30} more`) : null) : null);
}

$("importBtn").addEventListener("click", async () => {
  $("importBtn").disabled = true;
  const errors = [];
  let saved = 0;
  for (const e of pending) {
    try { await saveTimetableEntry(null, e); saved++; }
    catch (err) { errors.push(`${e.day} period ${e.period} ${e.className}: ${describeError(err)}`); }
  }
  showImportSummary($("importResult"), `Imported ${saved} of ${pending.length} row(s).`, errors);
  showToast(`Imported ${saved} timetable entries.`, errors.length ? "info" : "success");
  pending = [];
  $("csvFile").value = "";
});
