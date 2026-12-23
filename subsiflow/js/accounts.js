/* ==========================================================
   SubsiFlow - accounts.js
   Creates a Firebase Authentication login for another person
   (teacher / student) WITHOUT signing the admin out, by using a
   second Firebase app instance. Passwords go only to Firebase
   Authentication, never to Firestore.
   ========================================================== */

import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, deleteUser, signOut }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

/**
 * Creates the login, then runs work(uid). If work() fails, the new login is
 * deleted again (no orphan accounts). The helper session is always signed out.
 */
export async function withNewLogin(email, password, work) {
  const app = getApps().find(a => a.name === "secondary") || initializeApp(getApp().options, "secondary");
  const auth = getAuth(app);
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  try {
    return await work(cred.user.uid);
  } catch (err) {
    try { await deleteUser(cred.user); } catch (e) { console.error("Rollback failed", e); }
    throw err;
  } finally {
    await signOut(auth);
  }
}
