/* ==========================================================
   SubsiFlow - teacher.js : teacher dashboard (teacher role)
   Everything updates live. A teacher can only read their own timetable,
   their own approved substitution duties and notifications meant for them
   (enforced by firestore.rules, not just by this page).
   ========================================================== */

import { requireRole } from "./auth.js";
import { showToast, todayISO, formatLongDate, formatTimestamp, describeError } from "./common.js";
import { el, table, badge, dayOf, DAYS, DAY_NAMES, tsMillis } from "./utils.js";
import { loadSettings } from "./data.js";
import { db } from "./firebase-config.js";
import { doc, getDoc, collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["teacher"]);
const tid = profile.teacherId;
const settings = await loadSettings();
const content = document.getElementById("content");

let me = null, timetable = [], duties = [], notesA = [], notesB = [];
const fail = err => { console.error(err); showToast(describeError(err), "error"); };
const docs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));

try { const snap = await getDoc(doc(db, "teachers", tid)); me = snap.exists() ? snap.data() : null; } catch (err) { fail(err); }

onSnapshot(query(collection(db, "timetable"), where("teacherId", "==", tid)), s => { timetable = docs(s); render(); }, fail);
onSnapshot(query(collection(db, "substitutions"), where("substituteTeacherId", "==", tid), where("status", "==", "approved")),
  s => { duties = docs(s); render(); }, fail);
onSnapshot(query(collection(db, "notifications"), where("audience", "in", ["all", "teachers"])), s => { notesA = docs(s); render(); }, fail);
onSnapshot(query(collection(db, "notifications"), where("audience", "==", "teacher"), where("recipientId", "==", tid)),
  s => { notesB = docs(s); render(); }, fail);

function panel(title, ...body) { return el("section", { class: "panel" }, el("h2", {}, title), ...body); }
const stat = (label, value) => el("div", { class: "stat-card" }, el("p", { class: "stat-label" }, label), el("p", { class: "stat-value" }, value));

function render() {
  const today = todayISO();
  const day = dayOf(today);
  const isWorkingDay = settings.workingDays.includes(day);
  const todayEntries = timetable.filter(e => e.day === day);
  const todayDuties = duties.filter(d => d.date === today);
  const busy = new Set([...todayEntries.map(e => e.period), ...todayDuties.map(d => d.period)]);
  const free = [];
  for (let p = 1; p <= settings.periodsPerDay; p++) if (!busy.has(p)) free.push(p);
  const upcoming = duties.filter(d => d.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period);

  /* today's schedule: regular classes + substitution duties */
  const schedule = [
    ...todayEntries.map(e => ({ period: e.period, cls: e.className, subject: e.subject, kind: badge("Regular") })),
    ...todayDuties.map(d => ({ period: d.period, cls: d.className, subject: d.subject, kind: badge("Substitution for " + d.absentTeacherName, "warning") }))
  ].sort((a, b) => a.period - b.period);

  /* weekly grid */
  const days = settings.workingDays;
  const grid = el("div", { class: "table-wrap" }, el("table", { class: "data-table tt-grid" },
    el("thead", {}, el("tr", {}, el("th", {}, "Period"), days.map(d => el("th", {}, DAY_NAMES[d])))),
    el("tbody", {}, Array.from({ length: settings.periodsPerDay }, (_, i) => i + 1).map(p =>
      el("tr", {}, el("td", { class: "tt-period" }, p), days.map(d => {
        const e = timetable.find(x => x.day === d && x.period === p);
        return el("td", {}, e ? el("div", { class: "tt-cell filled" }, e.className, el("small", {}, e.subject))
          : el("div", { class: "tt-cell free" }, "Free"));
      }))))));

  /* notifications */
  const merged = new Map();
  [...notesA, ...notesB].forEach(n => merged.set(n.id, n));
  const notes = [...merged.values()].sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt)).slice(0, 15);
  const noteList = el("ul", { class: "item-list" }, notes.length
    ? notes.map(n => el("li", {}, el("span", {}, el("strong", {}, n.title), el("small", {}, n.message)), el("small", {}, formatTimestamp(n.createdAt))))
    : [el("li", { class: "empty-state" }, "No notifications.")]);

  const history = [...duties].sort((a, b) => b.date.localeCompare(a.date) || a.period - b.period);
  const labels = list => el("div", { class: "cell-badges" }, (list || []).length ? list.map(i => badge(i)) : "-");

  content.replaceChildren(
    el("p", { class: "page-date" }, `Welcome, ${profile.displayName || tid}. ${formatLongDate()}`),
    el("section", { class: "stat-grid" },
      stat("Classes today", todayEntries.length), stat("Substitution duties today", todayDuties.length),
      stat("Free periods today", isWorkingDay ? free.length : 0), stat("Upcoming duties", upcoming.length)),
    el("div", { class: "panel-grid" },
      panel("Today's schedule", table(["Period", "Class", "Subject", "Type"],
        schedule.map(s => [s.period, s.cls, s.subject, s.kind]), isWorkingDay ? "No classes today." : "Today is not a school day.")),
      panel("Free periods today", isWorkingDay
        ? (free.length ? el("div", { class: "cell-badges" }, free.map(p => badge("Period " + p, "success"))) : el("p", { class: "empty-state" }, "No free periods today."))
        : el("p", { class: "empty-state" }, "Today is not a school day.")),
      panel("My details", el("p", {}, el("strong", {}, "Teacher ID: "), tid), el("p", {}, el("strong", {}, "Subjects")), labels(me && me.subjects),
        el("p", {}, el("strong", {}, "Assigned classes")), labels(me && me.classes))),
    el("h2", { class: "section-title" }, "Weekly timetable"), grid,
    el("div", { class: "panel-grid panel-gap" },
      panel("Upcoming substitution duties", table(["Date", "Period", "Class", "Subject", "Covering"],
        upcoming.map(d => [d.date + " (" + dayOf(d.date) + ")", d.period, d.className, d.subject, d.absentTeacherName]), "No upcoming duties.")),
      panel("Notifications and announcements", noteList)),
    el("h2", { class: "section-title" }, "Substitution history"),
    table(["Date", "Period", "Class", "Subject", "Covered for"], history.map(d => [d.date, d.period, d.className, d.subject, d.absentTeacherName]), "No substitutions yet.")
  );
}
render();
