/* ==========================================================
   SubsiFlow - auth.js
   Login, logout, and role-based page protection.

   IMPORTANT: page guards here only control what the browser shows.
   The REAL protection is the Firestore Security Rules (firestore.rules).
   ========================================================== */

import { auth, db, isConfigured } from "./firebase-config.js";
import { ROLE_HOME, toEmail, friendlyAuthError, fadeOutPage } from "./common.js";
import {
  signInWithEmailAndPassword, signOut, onAuthStateChanged,
  setPersistence, browserLocalPersistence, browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/** Reads users/{uid}. Returns the profile, or null if missing/inactive/invalid role. */
export async function getProfile(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  if (data.active !== true || !ROLE_HOME[data.role]) return null;
  return { uid, ...data };
}

/** Signs in and returns the user's profile. Throws if not allowed. */
export async function login(identifier, password, remember) {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  const cred = await signInWithEmailAndPassword(auth, toEmail(identifier), password);
  let profile = null;
  try {
    profile = await getProfile(cred.user.uid);
  } catch (err) {
    await signOut(auth);
    throw err;
  }
  if (!profile) {
    await signOut(auth);
    throw { code: "app/no-profile" };
  }
  return profile;
}

export async function logout() {
  await signOut(auth);
  location.replace("login.html");
}

/**
 * Call at the top of every protected page's script, e.g.
 *   requireRole(["admin"]);
 * Not logged in -> login.html. Wrong role -> that user's own dashboard.
 * Resolves with { user, profile } once access is confirmed.
 */
export function requireRole(allowedRoles) {
  return new Promise(resolve => {
    if (!isConfigured) { location.replace("login.html"); return; }

    onAuthStateChanged(auth, async user => {
      if (!user) { location.replace("login.html"); return; }

      let profile = null;
      try { profile = await getProfile(user.uid); } catch (err) { console.error(err); }

      if (!profile) { await signOut(auth); location.replace("login.html"); return; }
      if (!allowedRoles.includes(profile.role)) { location.replace(ROLE_HOME[profile.role]); return; }

      const nameEl = document.getElementById("userName");
      if (nameEl) nameEl.textContent = profile.displayName || profile.email || "";
      const logoutBtn = document.getElementById("logoutBtn");
      if (logoutBtn) logoutBtn.addEventListener("click", logout);

      document.body.classList.remove("auth-pending");
      resolve({ user, profile });
    });
  });
}

/* ---------- Login page logic (runs only when #loginForm exists) ---------- */
function initLoginPage() {
  const form = document.getElementById("loginForm");
  const errorBox = document.getElementById("loginError");
  const button = document.getElementById("loginButton");
  let submitting = false;

  const showError = msg => { errorBox.textContent = msg; errorBox.hidden = false; };

  if (!isConfigured) {
    showError("Firebase is not configured yet. Edit js/firebase-config.js first.");
    button.disabled = true;
    return;
  }

  // Already signed in? Go straight to the right dashboard.
  onAuthStateChanged(auth, async user => {
    if (!user || submitting) return;
    try {
      const profile = await getProfile(user.uid);
      if (profile) location.replace(ROLE_HOME[profile.role]);
      else await signOut(auth);
    } catch (err) { console.error(err); }
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    errorBox.hidden = true;

    const identifier = form.identifier.value.trim();
    const password = form.password.value;
    if (!identifier || !password) { showError("Please enter your username/email and password."); return; }

    submitting = true;
    button.disabled = true;
    button.textContent = "Signing in...";
    try {
      const profile = await login(identifier, password, form.remember.checked);
      await fadeOutPage();   // short fade-out, then go to the dashboard
      location.replace(ROLE_HOME[profile.role]);
    } catch (err) {
      showError(friendlyAuthError(err));
      submitting = false;
      button.disabled = false;
      button.textContent = "Sign in";
    }
  });
}

if (document.getElementById("loginForm")) initLoginPage();
