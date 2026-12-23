/* ==========================================================
   SubsiFlow - student.js : a student's class view (student role)
   Shows APPROVED substitutions for their class and notices for
   all / students / their class. users/{uid} must contain classId.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderShell, showToast, describeError, todayISO, formatISODate, formatTimestamp } from "./common.js";
import { el, table, tsMillis } from "./utils.js";
import { db } from "./firebase-config.js";
import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["student"]);
renderShell({ active: "class", title: "My class", profile });
const $ = id => document.getElementById(id);
const fail = err => { console.error(err); showToast(describeError(err), "error"); };
const classId = profile.classId;
const today = todayISO();

if (!classId) {
  $("subBox").replaceChildren(el("p", { class: "empty-state" }, "Your account has no class yet. Ask the administrator."));
} else {
  onSnapshot(query(collection(db, "substitutions"), where("classId", "==", classId), where("status", "==", "approved")), snap => {
    const rows = snap.docs.map(d => d.data()).filter(s => s.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period)
      .map(s => [formatISODate(s.date), "P" + s.period, s.subject, s.substituteTeacherName, s.absentTeacherName]);
    $("subBox").replaceChildren(table(["Date", "Period", "Subject", "Taken by", "Instead of"], rows, "No substitutions are planned for your class."));
  }, fail);

  const notices = { all: [], students: [], cls: [] };
  const show = () => {
    const list = [...notices.all, ...notices.students, ...notices.cls].sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt)).slice(0, 8);
    $("noticeList").replaceChildren(...(list.length
      ? list.map(n => el("li", {}, el("span", {}, el("strong", {}, n.title), el("small", {}, n.message)), el("small", {}, formatTimestamp(n.createdAt))))
      : [el("li", { class: "empty-state" }, "No notices yet.")]));
  };
  const watch = (key, q) => onSnapshot(q, snap => { notices[key] = snap.docs.map(d => d.data()); show(); }, fail);
  watch("all", query(collection(db, "notifications"), where("audience", "==", "all")));
  watch("students", query(collection(db, "notifications"), where("audience", "==", "students")));
  watch("cls", query(collection(db, "notifications"), where("audience", "==", "class"), where("classId", "==", classId)));
}
