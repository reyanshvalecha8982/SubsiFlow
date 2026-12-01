/* ==========================================================
   SubsiFlow - common.js
   Shared helpers used by many pages.
   ========================================================== */

import { isConfigured, db, projectId } from "./firebase-config.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/** Which page each role lands on after login. */
export const ROLE_HOME = {
  admin: "admin.html",
  teacher: "teacher.html",
  student: "student.html"
};

/**
 * Usernames (no "@") are turned into an email-style login for Firebase Auth.
 * Example: "aagam" -> "aagam@subsiflow.local".
 * Real emails are used as typed. Change the domain here if you wish
 * (existing accounts must then be created with the same domain).
 */
export const USERNAME_DOMAIN = "subsiflow.local";

export function toEmail(identifier) {
  const id = String(identifier || "").trim().toLowerCase();
  return id.includes("@") ? id : id + "@" + USERNAME_DOMAIN;
}

/** Converts Firebase / app error codes into messages a user can understand. */
export function friendlyAuthError(err) {
  const code = (err && err.code) || "";
  if (code.startsWith("app/") && err.message) return err.message;
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "Incorrect username/email or password.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please wait a few minutes and try again.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact the school admin.";
    case "auth/network-request-failed":
      return "Network error. Check your internet connection and try again.";
    case "auth/email-already-in-use":
      return "That username/email already has a login. Use a different one.";
    case "auth/weak-password":
      return "Password is too weak. Use at least 8 characters.";
    case "app/duplicate-id":
      return "A teacher with this Teacher ID already exists.";
    case "app/no-profile":
      return "Your account is not set up for SubsiFlow or has been deactivated. Contact the school admin.";
    case "permission-denied":
      return "Could not read your account profile. The Firestore security rules may not be published yet.";
    default:
      return "Something went wrong (" + (code || "unknown error") + "). Please try again.";
  }
}

/* ---------- Dates ---------- */

/** Today's date as "YYYY-MM-DD" in the browser's local time. */
export function todayISO() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return d.getFullYear() + "-" + mm + "-" + dd;
}

export function formatLongDate(date = new Date()) {
  return date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** Friendly text for a Firestore/Auth error, with hints for the most common setup problems. */
export function describeError(err) {
  const code = (err && err.code) || "";
  if (code === "permission-denied") {
    return "Permission denied. Publish the latest firestore.rules and make sure you are signed in with the right role.";
  }
  if (code === "failed-precondition" && /index/i.test(err.message || "")) {
    return "Firestore needs an index for this query. Open the browser console and follow the link to create it.";
  }
  return friendlyAuthError(err);
}

export function formatTimestamp(ts) {
  return ts && typeof ts.toDate === "function"
    ? ts.toDate().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "";
}

/* ---------- Toast messages (success / error / info) ---------- */

export function showToast(message, type = "info") {
  let box = document.getElementById("toastContainer");
  if (!box) {
    box = document.createElement("div");
    box.id = "toastContainer";
    document.body.appendChild(box);
  }
  const toast = document.createElement("div");
  toast.className = "toast toast-" + type;
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.textContent = message;
  box.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
}

/* ---------- Confirmation dialog ---------- */

/** Resolves true if the user confirms, false otherwise. */
export function confirmDialog(message, { confirmText = "Confirm", cancelText = "Cancel", danger = false } = {}) {
  return new Promise(resolve => {
    const dlg = document.createElement("dialog");
    dlg.className = "confirm-dialog";

    const text = document.createElement("p");
    text.textContent = message;

    const actions = document.createElement("div");
    actions.className = "dialog-actions";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-secondary";
    cancel.textContent = cancelText;
    cancel.addEventListener("click", () => dlg.close("cancel"));

    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "btn " + (danger ? "btn-danger" : "btn-primary");
    ok.textContent = confirmText;
    ok.addEventListener("click", () => dlg.close("ok"));

    actions.append(cancel, ok);
    dlg.append(text, actions);
    dlg.addEventListener("close", () => { resolve(dlg.returnValue === "ok"); dlg.remove(); });

    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

/* ---------- Admin layout (sidebar + top bar), shared by all admin pages ---------- */

/** Sidebar entries. "soon" items are placeholders for later phases. */
const ADMIN_NAV = [
  { id: "dashboard",     label: "Dashboard",          href: "admin.html" },
  { id: "teachers",      label: "Teachers",           href: "teachers.html" },
  { id: "students",      label: "Students",           href: "students.html" },
  { id: "classes",       label: "Classes & Subjects", href: "classes.html" },
  { id: "timetable",     label: "Timetable",          href: "timetable.html" },
  { id: "absences",      label: "Absences",           href: "absences.html" },
  { id: "substitutions", label: "Substitutions",      href: "substitutions.html" },
  { id: "notifications", label: "Notifications",      href: "notifications.html" },
  { id: "reports",       label: "Import / Export",    href: "reports.html" },
  { id: "settings",      label: "Settings",           href: "settings.html" }
];

/**
 * Fills #sidebar and #topbar. Call after requireRole(["admin"]) resolves.
 * @param {{active: string, title: string, profile: object}} opts
 */
export function renderAdminShell({ active, title, profile }) {
  document.title = "SubsiFlow - " + title;

  // Sidebar
  const sidebar = document.getElementById("sidebar");
  sidebar.replaceChildren();

  const brand = document.createElement("div");
  brand.className = "sidebar-brand";
  brand.textContent = "SubsiFlow";
  sidebar.appendChild(brand);

  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "Main navigation");
  ADMIN_NAV.forEach(item => {
    const el = document.createElement(item.href ? "a" : "span");
    el.className = "nav-item";
    el.textContent = item.label;
    if (item.href) {
      el.href = item.href;
      if (item.id === active) { el.classList.add("active"); el.setAttribute("aria-current", "page"); }
    } else {
      el.classList.add("disabled");
      const tag = document.createElement("small");
      tag.textContent = item.soon;
      el.appendChild(tag);
    }
    nav.appendChild(el);
  });
  sidebar.appendChild(nav);

  // Top bar
  const topbar = document.getElementById("topbar");
  topbar.replaceChildren();

  const menu = document.createElement("button");
  menu.type = "button";
  menu.id = "menuToggle";
  menu.className = "menu-toggle";
  menu.setAttribute("aria-label", "Open menu");
  menu.textContent = "\u2630";

  const heading = document.createElement("h1");
  heading.textContent = title;

  const user = document.createElement("div");
  user.className = "topbar-user";
  const name = document.createElement("span");
  name.textContent = profile.displayName || profile.email || "Admin";
  const logoutBtn = document.createElement("button");
  logoutBtn.type = "button";
  logoutBtn.className = "btn btn-secondary btn-sm";
  logoutBtn.textContent = "Log out";
  user.append(name, logoutBtn);
  topbar.append(menu, heading, user);

  // Mobile menu open/close
  const backdrop = document.createElement("div");
  backdrop.className = "sidebar-backdrop";
  document.body.appendChild(backdrop);
  const setOpen = open => document.body.classList.toggle("sidebar-open", open);
  menu.addEventListener("click", () => setOpen(true));
  backdrop.addEventListener("click", () => setOpen(false));

  // Logout with confirmation (imported lazily to avoid a circular import)
  logoutBtn.addEventListener("click", async () => {
    if (await confirmDialog("Log out of SubsiFlow?", { confirmText: "Log out" })) {
      const { logout } = await import("./auth.js");
      logout();
    }
  });
}

/**
 * Checks that the app can reach Firestore. Returns { ok, message }.
 * "permission-denied" still proves the connection works.
 */
export async function checkFirebaseConnection() {
  if (!isConfigured) {
    return { ok: false, message: "Firebase is not configured yet. Edit js/firebase-config.js." };
  }
  try {
    await getDoc(doc(db, "settings", "connection-test"));
    return { ok: true, message: "Connected to Firebase project: " + projectId };
  } catch (err) {
    if (err.code === "permission-denied") {
      return { ok: true, message: "Connected to Firebase project: " + projectId + " (rules are active)" };
    }
    return { ok: false, message: "Firebase error (" + (err.code || "unknown") + "): " + err.message };
  }
}
