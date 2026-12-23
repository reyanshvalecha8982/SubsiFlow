/* ==========================================================
   SubsiFlow - admin.js : admin dashboard
   Counts come live from Firestore. If a count cannot be loaded
   the card shows "-" (never a made-up number).
   ASSUMPTION to confirm in Phase 8/9: absences and substitutions
   store their day in a "date" field as "YYYY-MM-DD", and
   substitutions have status "pending" until approved.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, todayISO, formatLongDate, formatTimestamp } from "./common.js";
import { el, tsMillis } from "./utils.js";
import { db } from "./firebase-config.js";
import { collection, query, where, getCountFromServer, onSnapshot }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "dashboard", title: "Dashboard", profile });
document.getElementById("pageDate").textContent = formatLongDate();

const today = todayISO();
const STATS = [
  { id: "statTeachers", q: () => collection(db, "teachers") },
  { id: "statClasses",  q: () => collection(db, "classes") },
  { id: "statAbsent",   q: () => query(collection(db, "absences"), where("date", "==", today)) },
  { id: "statSubs",     q: () => query(collection(db, "substitutions"), where("date", "==", today)) },
  { id: "statPending",  q: () => query(collection(db, "substitutions"), where("status", "==", "pending")) }
];

let failures = 0;
await Promise.all(STATS.map(async stat => {
  const el = document.getElementById(stat.id);
  try {
    const snap = await getCountFromServer(stat.q());
    el.textContent = snap.data().count;
  } catch (err) {
    console.error("Could not load " + stat.id, err);
    el.textContent = "-";
    failures++;
  } finally {
    el.classList.remove("loading");
  }
}));

if (failures > 0) {
  showToast("Some figures could not be loaded. Check that the latest Firestore rules are published.", "error");
}

/* ---------- recent activity: newest notifications (substitutions, announcements) ---------- */
const activity = document.getElementById("activityList");
onSnapshot(collection(db, "notifications"), snap => {
  const items = snap.docs.map(d => d.data())
    .filter(n => n.audience !== "teacher")            // one line per event (teacher copies repeat class notices)
    .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt)).slice(0, 6);
  activity.replaceChildren(...(items.length
    ? items.map(n => el("li", {}, el("span", {}, el("strong", {}, n.title), el("small", {}, n.message)), el("small", {}, formatTimestamp(n.createdAt))))
    : [el("li", { class: "empty-state" }, "No activity yet. Absences, substitutions and announcements will appear here.")]));
}, err => console.error(err));
