/* ==========================================================
   SubsiFlow - teacher.js : a teacher's own schedule (teacher role)
   Reads only what the Security Rules allow a teacher to see:
   - timetable entries where teacherId == their own ID
   - APPROVED substitutions where they are the substitute
   - notices for all / teachers / addressed to them
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderShell, showToast, describeError, todayISO, formatISODate, formatTimestamp } from "./common.js";
import { el, table, badge, DAYS, dayOf, tsMillis } from "./utils.js";
import { loadSettings } from "./data.js";
import { db } from "./firebase-config.js";
import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["teacher"]);
renderShell({ active: "schedule", title: "My schedule", profile });
const settings = await loadSettings();
const tid = profile.teacherId;
const $ = id => document.getElementById(id);
const fail = err => { console.error(err); showToast(describeError(err), "error"); };

const PERIODS = Array.from({ length: settings.periodsPerDay }, (_, i) => i + 1);
const today = todayISO();

// dates of this week, Monday first (on Sunday show next week)
const now = new Date();
const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + (now.getDay() === 0 ? 7 : 0));
const weekDate = day => {
  const d = new Date(monday); d.setDate(monday.getDate() + DAYS.indexOf(day));
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

let entries = [], covers = [];
const notices = { all: [], teachers: [], mine: [] };

onSnapshot(query(collection(db, "timetable"), where("teacherId", "==", tid)), snap => {
  entries = snap.docs.map(d => d.data()); render();
}, fail);
onSnapshot(query(collection(db, "substitutions"), where("substituteTeacherId", "==", tid), where("status", "==", "approved")), snap => {
  covers = snap.docs.map(d => d.data()); render();
}, fail);

const watchNotices = (key, q) => onSnapshot(q, snap => { notices[key] = snap.docs.map(d => d.data()); renderNotices(); }, fail);
watchNotices("all", query(collection(db, "notifications"), where("audience", "==", "all")));
watchNotices("teachers", query(collection(db, "notifications"), where("audience", "==", "teachers")));
watchNotices("mine", query(collection(db, "notifications"), where("audience", "==", "teacher"), where("recipientId", "==", tid)));

function render() {
  const upcoming = covers.filter(c => c.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period);
  const todayDay = dayOf(today);
  const todayItems = PERIODS.map(p => ({
    p, reg: entries.find(e => e.day === todayDay && e.period === p), cov: covers.find(c => c.date === today && c.period === p)
  })).filter(x => x.reg || x.cov);

  $("tStats").replaceChildren(
    ...[["Periods you teach each week", entries.length, ""], ["Upcoming covers", upcoming.length, upcoming.length ? "warn" : ""],
        ["Your periods today", todayItems.length, ""]]
      .map(([label, value, kind]) => el("div", { class: "stat-card " + kind }, el("div", { class: "stat-label" }, label), el("div", { class: "stat-value" }, String(value)))));

  $("todayTitle").textContent = "Today, " + formatISODate(today);
  $("todayList").replaceChildren(...(todayItems.length
    ? todayItems.map(({ p, reg, cov }) => el("li", {}, el("span", {}, el("strong", {}, "Period " + p),
        el("small", {}, [reg ? `${reg.className}, ${reg.subject}` : "", cov ? `Cover: ${cov.className}, ${cov.subject}` : ""].filter(Boolean).join(" · ")))))
    : [el("li", { class: "empty-state" }, "You have no classes today.")]));

  const days = settings.workingDays;
  $("weekGrid").replaceChildren(el("table", { class: "tt-grid readonly" },
    el("thead", {}, el("tr", {}, el("th", { class: "period" }, "Period"),
      days.map(d => el("th", { class: weekDate(d) === today ? "today" : "" }, d, el("br"), el("small", {}, weekDate(d).slice(8) + "/" + weekDate(d).slice(5, 7)))))),
    el("tbody", {}, PERIODS.map(p => el("tr", {}, el("th", { class: "period", scope: "row" }, String(p)),
      days.map(d => {
        const reg = entries.find(e => e.day === d && e.period === p);
        const cov = covers.find(c => c.date === weekDate(d) && c.period === p);
        const parts = [reg ? `${reg.className} · ${reg.subject}` : "", cov ? `Cover: ${cov.className}` : ""].filter(Boolean);
        return el("td", { class: (cov ? "sub" : reg ? "filled" : "free") + (weekDate(d) === today ? " today" : "") },
          parts.length ? parts.join(" / ") : "Free");
      }))))));

  $("coverBox").replaceChildren(table(["Date", "Period", "Class", "Subject", "Covering for"],
    upcoming.map(c => [formatISODate(c.date), "P" + c.period, c.className, c.subject, c.absentTeacherName]),
    "You have no upcoming substitutions."));
}

function renderNotices() {
  const all = [...notices.all, ...notices.teachers, ...notices.mine]
    .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt)).slice(0, 8);
  $("noticeList").replaceChildren(...(all.length
    ? all.map(n => el("li", {}, el("span", {}, el("strong", {}, n.title), el("small", {}, n.message)), el("small", {}, formatTimestamp(n.createdAt))))
    : [el("li", { class: "empty-state" }, "No notices yet.")]));
}
render();
renderNotices();
