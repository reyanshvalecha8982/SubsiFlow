/* ==========================================================
   SubsiFlow - index.js : entry point.
   Sends people to their dashboard (or the login page).
   Open index.html?check to test the Firebase connection instead.
   ========================================================== */

import { auth, isConfigured } from "./firebase-config.js";
import { ROLE_HOME, checkFirebaseConnection } from "./common.js";
import { getProfile } from "./auth.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const statusEl = document.getElementById("status");

if (new URLSearchParams(location.search).has("check")) {
  checkFirebaseConnection().then(result => {
    statusEl.textContent = (result.ok ? "OK: " : "Problem: ") + result.message;
    statusEl.className = result.ok ? "ok" : "error";
  });
} else if (!isConfigured) {
  location.replace("login.html");
} else {
  onAuthStateChanged(auth, async user => {
    if (!user) { location.replace("login.html"); return; }
    try {
      const profile = await getProfile(user.uid);
      location.replace(profile ? ROLE_HOME[profile.role] : "login.html");
    } catch (err) {
      console.error(err);
      location.replace("login.html");
    }
  });
}
