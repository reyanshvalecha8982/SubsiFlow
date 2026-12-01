/* ==========================================================
   SubsiFlow - firebase-config.js
   The ONLY place where Firebase is initialised.
   Every other page/script imports { auth, db } from here,
   so the whole app talks to one Firebase project.

   NOTE: A Firebase web config is NOT a secret (it only
   identifies your project). Real protection comes from
   Authentication + Firestore Security Rules.
   NEVER put service account keys or admin credentials here.
   ========================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// TODO: paste YOUR values from Firebase Console > Project settings > Your apps > SDK setup
const firebaseConfig = {
  apiKey: "AIzaSyDzcsp72H-WnH3CxGKozWrq4RKU34Ez84c",
  authDomain: "subsiflow-8b3da.firebaseapp.com",
  projectId: "subsiflow-8b3da",
  storageBucket: "subsiflow-8b3da.firebasestorage.app",
  messagingSenderId: "252873186612",
  appId: "1:252873186612:web:6b03f8193b2078c41ed961",
  measurementId: "G-C6DK4R7670"
};
// True while the placeholders above have not been replaced
export const isConfigured = !Object.values(firebaseConfig).some(v => String(v).startsWith("PASTE_"));

const app = isConfigured ? initializeApp(firebaseConfig) : null;

export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;
export const projectId = firebaseConfig.projectId;
