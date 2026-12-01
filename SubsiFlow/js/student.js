/* ==========================================================
   SubsiFlow - student.js : student noticeboard (student role, read-only)
   Shows approved substitutions for the student's own class and the
   announcements meant for students. Students cannot change any data
   (enforced by firestore.rules).
   ========================================================== */

import { requireRole } from "./auth.js";
import { showToast, todayISO, formatLongDate, formatTimestamp, describeError } from "./common.js";
import { el, table, badge, dayOf, tsMillis } from "./utils.js";
import { db } from "./firebase-config.js";
import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["student"]);
const cid = profile.classId;
const content = document.getElementById("content");

let subs = [], notesA = [], notesB = [];
const fail = err => { console.error(err); showToast(describeError(err), "error"); };
const docs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));

if (!cid) {
  content.replaceChildren(el("p", { class: "empty-state" }, "Your account has no class yet. Please ask the school office."));
} else {
  onSnapshot(query(collection(db, "substitutions"), where("classId", "==", cid), where("status", "==", "approved")),
    s => { subs = docs(s); render(); }, fail);
  onSnapshot(query(collection(db, "notifications"), where("audience", "in", ["all", "students"])), s => { notesA = docs(s); render(); }, fail);
  onSnapshot(query(collection(db, "notifications"), where("audience", "==", "class"), where("classId", "==", cid)),
    s => { notesB = docs(s); render(); }, fail);
  render();
}

function panel(title, ...body) { return el("section", { class: "panel" }, el("h2", {}, title), ...body); }

function render() {
  const today = todayISO();
  const rows = list => list.map(s => [s.date === today ? "Today" : s.date + " (" + dayOf(s.date) + ")", s.period, s.subject,
    el("strong", {}, s.substituteTeacherName), s.absentTeacherName + " is absent"]);
  const head = ["Date", "Period", "Subject", "Teacher taking the class", "Reason"];

  const todays = subs.filter(s => s.date === today).sort((a, b) => a.period - b.period);
  const upcoming = subs.filter(s => s.date > today).sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period);

  const merged = new Map();
  [...notesA, ...notesB].forEach(n => merged.set(n.id, n));
  const notes = [...merged.values()].sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt)).slice(0, 20);

  content.replaceChildren(
    el("p", { class: "page-date" }, `Class ${profile.className || ""} - ${formatLongDate()}`),
    el("div", { class: "panel-grid" },
      panel("Today's substitutions", table(head, rows(todays), "No substitutions today. Your timetable is unchanged.")),
      panel("Upcoming substitutions", table(head, rows(upcoming), "No upcoming substitutions."))),
    el("h2", { class: "section-title" }, "Noticeboard"),
    el("section", { class: "panel" }, el("ul", { class: "item-list" }, notes.length
      ? notes.map(n => el("li", {}, el("span", {}, el("strong", {}, n.title), el("small", {}, n.message),
          n.type !== "announcement" ? badge("Substitution update", "warning") : null), el("small", {}, formatTimestamp(n.createdAt))))
      : [el("li", { class: "empty-state" }, "No announcements.")]))
  );
}
