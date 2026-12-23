/* ==========================================================
   SubsiFlow - substitutions.js : arrange cover for a day (admin only)

   For the chosen date we build one "slot" for every class period that an
   absent teacher would have taught (timetable x absences). Each slot can be
   suggested automatically (pending), approved, rejected, cancelled, or
   assigned by hand. All writes go through data.js transactions.

   A teacher is a candidate for a period only if they: have no regular class
   then, are not absent then, and are not already covering another class then.
   Ranking: same subject first, then same class, then the lightest workload.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, describeError, todayISO, formatISODate } from "./common.js";
import { el, table, badge, dayOf, substitutionId } from "./utils.js";
import { loadSettings, assignSubstitute, rejectSubstitution, cancelSubstitution, writeSuggestions } from "./data.js";
import { db } from "./firebase-config.js";
import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "substitutions", title: "Substitutions", profile });
const settings = await loadSettings();
const adminName = profile.displayName || profile.email || "Admin";

const $ = id => document.getElementById(id);
const fail = err => { console.error(err); showToast(describeError(err), "error"); };

const state = { date: "", day: "", teachers: [], absences: [], entries: [], subs: [] };
let unsubs = [];

const urlDate = new URLSearchParams(location.search).get("date");
$("dateInput").value = /^\d{4}-\d{2}-\d{2}$/.test(urlDate || "") ? urlDate : todayISO();

onSnapshot(collection(db, "teachers"), snap => {
  state.teachers = snap.docs.map(d => d.data());
  render();
}, fail);

function watch(date) {
  unsubs.forEach(u => u());
  state.date = date;
  state.day = dayOf(date);
  state.absences = []; state.entries = []; state.subs = [];
  const sub = (q, key, map) => onSnapshot(q, snap => { state[key] = snap.docs.map(map); render(); }, fail);
  unsubs = [
    sub(query(collection(db, "absences"), where("date", "==", date)), "absences", d => ({ id: d.id, ...d.data() })),
    sub(query(collection(db, "substitutions"), where("date", "==", date)), "subs", d => ({ id: d.id, ...d.data() })),
    sub(query(collection(db, "timetable"), where("day", "==", state.day)), "entries", d => d.data())
  ];
  render();
}
$("dateInput").addEventListener("change", () => { if ($("dateInput").value) watch($("dateInput").value); });

/* ---------- slots + candidates ---------- */
function buildSlots() {
  const slots = [];
  for (const a of state.absences) {
    for (const e of state.entries) {
      if (e.teacherId !== a.teacherId) continue;
      if (a.type !== "full" && !(a.periods || []).includes(e.period)) continue;
      slots.push({
        key: substitutionId(state.date, e.period, e.classId), date: state.date, day: state.day, period: e.period,
        classId: e.classId, className: e.className, subject: e.subject,
        absentTeacherId: a.teacherId, absentTeacherName: a.teacherName, absenceId: a.id
      });
    }
  }
  return slots.sort((x, y) => x.period - y.period || String(x.className).localeCompare(String(y.className), undefined, { numeric: true }));
}
const subOf = slot => state.subs.find(s => s.id === slot.key) || null;
const isLive = s => s && (s.status === "approved" || s.status === "pending");

function absentIn(teacherId, period) {
  return state.absences.some(a => a.teacherId === teacherId && (a.type === "full" || (a.periods || []).includes(period)));
}

/** Teachers who could take this slot, best first. `extraLoad` = covers already planned in this run. */
function candidates(slot, taken = null, extraLoad = null) {
  const cur = subOf(slot);
  const rejected = new Set((cur && cur.rejectedTeachers) || []);
  const teachingNow = new Set(state.entries.filter(e => e.period === slot.period).map(e => e.teacherId));
  const coveringNow = new Set(state.subs.filter(s => s.status === "approved" && s.period === slot.period && s.id !== slot.key).map(s => s.substituteTeacherId));
  const load = new Map();
  state.subs.filter(s => s.status === "approved").forEach(s => load.set(s.substituteTeacherId, (load.get(s.substituteTeacherId) || 0) + 1));
  if (extraLoad) extraLoad.forEach((n, id) => load.set(id, (load.get(id) || 0) + n));

  const lc = v => String(v).toLowerCase();
  return state.teachers
    .filter(t => !teachingNow.has(t.teacherId) && !coveringNow.has(t.teacherId) && !absentIn(t.teacherId, slot.period))
    .filter(t => !(taken && taken.get(slot.period) && taken.get(slot.period).has(t.teacherId)))
    .map(t => {
      const sameSubject = (t.subjects || []).some(s => lc(s) === lc(slot.subject));
      const sameClass = (t.classes || []).some(c => lc(c) === lc(slot.className));
      return { teacher: t, sameSubject, rejected: rejected.has(t.teacherId),
        score: (sameSubject ? 100 : 0) + (sameClass ? 40 : 0) - 10 * (load.get(t.teacherId) || 0) };
    })
    .sort((a, b) => Number(a.rejected) - Number(b.rejected) || b.score - a.score || String(a.teacher.fullName).localeCompare(String(b.teacher.fullName)));
}

/* ---------- actions ---------- */
async function run(task, okMessage) {
  try { await task(); if (okMessage) showToast(okMessage, "success"); }
  catch (err) { fail(err); }
}

$("suggestBtn").addEventListener("click", () => run(async () => {
  const slots = buildSlots().filter(s => !isLive(subOf(s)));
  if (!slots.length) { showToast("Every slot already has a suggestion or an approved substitute.", "info"); return; }

  const taken = new Map(), extra = new Map();
  const mark = (period, id) => { if (!taken.has(period)) taken.set(period, new Set()); taken.get(period).add(id); };
  state.subs.filter(isLive).forEach(s => mark(s.period, s.substituteTeacherId));

  const results = slots.map(slot => {
    const best = candidates(slot, taken, extra).find(c => !c.rejected);
    if (best) { mark(slot.period, best.teacher.teacherId); extra.set(best.teacher.teacherId, (extra.get(best.teacher.teacherId) || 0) + 1); }
    return { slot, pick: best ? { teacherId: best.teacher.teacherId, fullName: best.teacher.fullName } : null };
  });
  const saved = await writeSuggestions(results);
  const missing = results.filter(r => !r.pick).length;
  showToast(`${saved} suggestion${saved === 1 ? "" : "s"} saved. Review and approve them below.` +
    (missing ? ` ${missing} slot${missing === 1 ? "" : "s"} had no free teacher.` : ""), saved ? "success" : "error");
}));

/* ---------- rendering ---------- */
function statCard(label, value, kind = "") {
  return el("div", { class: "stat-card " + kind }, el("div", { class: "stat-label" }, label), el("div", { class: "stat-value" }, String(value)));
}

function statusBadge(sub) {
  if (!sub) return badge("Needs cover", "danger");
  return {
    approved: badge("Approved", "success"), pending: badge("Pending", "warning"),
    rejected: badge("Rejected", "danger"), cancelled: badge("Cancelled", "danger")
  }[sub.status] || badge(sub.status);
}

function actionsFor(slot, sub) {
  const options = candidates(slot);
  const select = el("select", { "aria-label": `Substitute for ${slot.className}, period ${slot.period}` },
    new Option("Choose a teacher…", ""),
    ...options.map(c => new Option(
      c.teacher.fullName + (c.sameSubject ? " (same subject)" : "") + (c.rejected ? " (rejected before)" : ""), c.teacher.teacherId)));
  const assign = el("button", { type: "button", class: "btn btn-sm", onclick: () => {
    const t = state.teachers.find(x => x.teacherId === select.value);
    if (!t) { showToast("Choose a teacher first.", "error"); return; }
    run(() => assignSubstitute(slot, { teacherId: t.teacherId, fullName: t.fullName }, adminName), t.fullName + " will cover this period.");
  } }, sub && sub.status === "approved" ? "Change" : "Assign");

  const extras = [];
  if (sub && sub.status === "pending") {
    extras.push(
      el("button", { type: "button", class: "btn btn-sm", onclick: () =>
        run(() => assignSubstitute(slot, { teacherId: sub.substituteTeacherId, fullName: sub.substituteTeacherName }, adminName), "Substitution approved.") }, "Approve"),
      el("button", { type: "button", class: "btn btn-secondary btn-sm", onclick: () =>
        run(() => rejectSubstitution(sub.id, adminName), "Suggestion rejected.") }, "Reject"));
  }
  if (sub && sub.status === "approved") {
    extras.push(el("button", { type: "button", class: "btn btn-danger btn-sm", onclick: () =>
      run(() => cancelSubstitution(sub, adminName), "Substitution cancelled.") }, "Cancel"));
  }
  return el("div", { class: "row-actions" }, extras, el("div", { class: "assign" }, select, assign));
}

function render() {
  if (!state.date) return;
  const slots = buildSlots();
  const subs = slots.map(subOf);
  const approved = subs.filter(s => s && s.status === "approved").length;
  const pending = subs.filter(s => s && s.status === "pending").length;

  $("subStats").replaceChildren(
    statCard("Teachers absent", state.absences.length, state.absences.length ? "warn" : ""),
    statCard("Periods to cover", slots.length),
    statCard("Approved", approved, approved ? "good" : ""),
    statCard("Pending / open", slots.length - approved, slots.length - approved ? "bad" : slots.length ? "good" : ""));
  $("listTitle").textContent = "Classes to cover on " + formatISODate(state.date);
  $("suggestBtn").disabled = slots.length === 0;

  let empty = "No teacher is absent on this date. Record an absence first.";
  if (!settings.workingDays.includes(state.day)) empty = state.day + " is not a working day.";
  else if (state.absences.length) empty = "The absent teachers have no classes on this day.";

  $("slotBox").replaceChildren(table(
    ["Period", "Class", "Subject", "Absent teacher", "Substitute", "Status", "Actions"],
    slots.map((slot, i) => [
      "P" + slot.period, slot.className, slot.subject, slot.absentTeacherName,
      subs[i] && subs[i].status !== "cancelled" && subs[i].status !== "rejected" ? subs[i].substituteTeacherName : "",
      statusBadge(subs[i]), actionsFor(slot, subs[i])
    ]), empty));
}

watch($("dateInput").value);
