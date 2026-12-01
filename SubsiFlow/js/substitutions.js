/* ==========================================================
   SubsiFlow - substitutions.js : arrange, approve and cancel cover (admin only)

   For the chosen date: absences + timetable -> periods that need cover.
   "Generate suggestions" saves the best free teacher for each uncovered
   period as a PENDING substitution. Nothing is final until you Approve.
   Approving runs a transaction (data.js) that re-checks that the teacher is
   still free, so a teacher can never be in two places in one period.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, describeError, todayISO } from "./common.js";
import { el, table, badge } from "./utils.js";
import { slotsNeedingCover, findCandidates, suggestAll } from "./suggest.js";
import { assignSubstitute, rejectSubstitution, cancelSubstitution, writeSuggestions } from "./data.js";
import { db } from "./firebase-config.js";
import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "substitutions", title: "Substitutions", profile });
const adminName = profile.displayName || profile.email || "Admin";

const dateInput = document.getElementById("dateInput");
const slotBox = document.getElementById("slotBox");
const summary = document.getElementById("summary");
const generateBtn = document.getElementById("generateBtn");

const paramDate = new URLSearchParams(location.search).get("date");
let date = /^\d{4}-\d{2}-\d{2}$/.test(paramDate || "") ? paramDate : todayISO();
dateInput.value = date;

let teachers = [], timetable = [], absences = [], subs = [], unsubscribe = [];
let busy = false;
const fail = err => { console.error(err); showToast(describeError(err), "error"); };

onSnapshot(collection(db, "teachers"), snap => { teachers = snap.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, fail);
onSnapshot(collection(db, "timetable"), snap => { timetable = snap.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, fail);

function subscribeDate() {
  unsubscribe.forEach(u => u());
  unsubscribe = [
    onSnapshot(query(collection(db, "absences"), where("date", "==", date)),
      snap => { absences = snap.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, fail),
    onSnapshot(query(collection(db, "substitutions"), where("date", "==", date)),
      snap => { subs = snap.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, fail)
  ];
}
subscribeDate();
dateInput.addEventListener("change", () => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) return;
  date = dateInput.value;
  absences = []; subs = [];
  slotBox.replaceChildren(el("p", { class: "empty-state" }, "Loading..."));
  subscribeDate();
});

/* ---------- helpers ---------- */
const asAssigned = list => list.map(s => ({ key: s.id, teacherId: s.substituteTeacherId, date: s.date, period: s.period }));
const statusBadge = s => !s ? badge("Needs cover", "danger")
  : s.status === "approved" ? badge("Approved", "success")
  : s.status === "pending" ? badge("Pending approval", "warning")
  : s.status === "rejected" ? badge("Rejected", "danger") : badge("Cancelled", "danger");

async function run(task, okMessage) {
  if (busy) return;
  busy = true;
  try { await task(); if (okMessage) showToast(okMessage, "success"); }
  catch (err) { console.error(err); showToast(describeError(err), "error"); }
  finally { busy = false; }
}

/* ---------- rendering ---------- */
function render() {
  const slots = slotsNeedingCover({ date, absences, timetable });
  const byKey = new Map(subs.map(s => [s.id, s]));
  const approvedAssigned = asAssigned(subs.filter(s => s.status === "approved"));

  const rows = slots.map(slot => {
    const sub = byKey.get(slot.key);
    const status = sub ? sub.status : null;
    const candidates = findCandidates(slot, {
      teachers, timetable, absences, assigned: approvedAssigned, rejected: sub ? sub.rejectedTeachers || [] : []
    });

    const select = el("select", { class: "sub-select", "aria-label": "Substitute teacher" },
      candidates.length ? candidates.map(c => new Option(c.fullName + (c.subjectMatch ? " (subject match)" : c.classMatch ? " (knows class)" : ""), c.teacherId))
        : [new Option("No free teacher", "")]);
    const preferred = sub && sub.substituteTeacherId;
    if (preferred && candidates.some(c => c.teacherId === preferred)) select.value = preferred;
    select.disabled = candidates.length === 0;

    const chosen = () => candidates.find(c => c.teacherId === select.value);
    const approve = label => el("button", {
      type: "button", class: "btn btn-primary btn-sm", disabled: candidates.length === 0,
      onclick: () => {
        const c = chosen();
        if (c) run(() => assignSubstitute(slot, { teacherId: c.teacherId, fullName: c.fullName }, adminName), "Substitution saved and people notified.");
      }
    }, label);

    const actions = el("div", { class: "cell-stack" }, select);
    if (status === "approved") {
      actions.append(approve("Change"), el("button", { type: "button", class: "btn btn-danger btn-sm",
        onclick: async () => { if (await confirmDialog(`Cancel ${sub.substituteTeacherName} covering ${slot.className} period ${slot.period}?`, { confirmText: "Cancel substitution", danger: true })) run(() => cancelSubstitution(sub, adminName), "Substitution cancelled."); } }, "Cancel"));
    } else {
      actions.append(approve("Approve"));
      if (status === "pending") actions.append(el("button", { type: "button", class: "btn btn-secondary btn-sm",
        onclick: () => run(() => rejectSubstitution(sub.id, adminName), "Suggestion rejected.") }, "Reject"));
    }

    const current = status === "approved" ? sub.substituteTeacherName
      : status === "pending" ? "Suggested: " + sub.substituteTeacherName : "-";
    return [slot.period, slot.className, slot.subject, slot.absentTeacherName, current, statusBadge(sub), actions];
  });

  // Substitutions whose timetable slot no longer exists
  const slotKeys = new Set(slots.map(s => s.key));
  subs.filter(s => !slotKeys.has(s.id)).forEach(s => rows.push([
    s.period, s.className, s.subject, s.absentTeacherName, s.substituteTeacherName, statusBadge(s),
    el("div", { class: "cell-stack" }, el("small", {}, "Not in timetable any more"),
      el("button", { type: "button", class: "btn btn-danger btn-sm",
        onclick: () => run(() => cancelSubstitution(s, adminName, true), "Removed.") }, "Remove"))
  ]));

  slotBox.replaceChildren(table(["Period", "Class", "Subject", "Absent teacher", "Substitute", "Status", "Action"], rows,
    absences.length ? "The absent teachers have no classes on this day." : "No absences recorded for this date."));

  const approved = slots.filter(s => (byKey.get(s.key) || {}).status === "approved").length;
  const pending = slots.filter(s => (byKey.get(s.key) || {}).status === "pending").length;
  summary.textContent = `${slots.length} period(s) need cover: ${approved} approved, ${pending} pending, ${slots.length - approved - pending} open`;
  generateBtn.disabled = slots.length === 0;
}

/* ---------- generate suggestions ---------- */
generateBtn.addEventListener("click", () => run(async () => {
  const slots = slotsNeedingCover({ date, absences, timetable });
  const byKey = new Map(subs.map(s => [s.id, s]));
  const todo = slots.filter(s => { const x = byKey.get(s.key); return !x || x.status === "rejected" || x.status === "cancelled"; });
  if (todo.length === 0) { showToast("Every period already has an approved or pending substitute.", "info"); return; }

  const rejectedBySlot = {};
  subs.forEach(s => { rejectedBySlot[s.id] = s.rejectedTeachers || []; });
  const results = suggestAll(todo, {
    teachers, timetable, absences, rejectedBySlot,
    assigned: asAssigned(subs.filter(s => s.status === "approved" || s.status === "pending"))
  });
  const saved = await writeSuggestions(results);
  const missing = results.filter(r => !r.pick).length;
  showToast(`${saved} suggestion(s) created.` + (missing ? ` ${missing} period(s) have no free teacher.` : ""), missing ? "info" : "success");
}));
  