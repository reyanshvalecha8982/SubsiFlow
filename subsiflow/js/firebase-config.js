// SubsiFlow - Firebase configuration

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCQY14Ks5lMRnJBcrHtYt_MyBQ-Cq8JMuw",
  authDomain: "subsiflow-lotus.firebaseapp.com",
  projectId: "subsiflow-lotus",
  storageBucket: "subsiflow-lotus.firebasestorage.app",
  messagingSenderId: "41112434057",
  appId: "1:41112434057:web:585853fdf008035c549d58",
  measurementId: "G-QM25NSCLDH"
};

// Initialize Firebase
export const isConfigured = true;
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
