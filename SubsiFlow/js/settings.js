/* ==========================================================
   SubsiFlow - settings.js : school settings (admin only)
   settings/general -> schoolName, periodsPerDay, workingDays[]
   Used by the timetable grid, absence form and import validation.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, describeError } from "./common.js";
import { el, DAYS, DAY_NAMES } from "./utils.js";
import { loadSettings } from "./data.js";
import { db } from "./firebase-config.js";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "settings", title: "Settings", profile });

const $ = id => document.getElementById(id);
const settings = await loadSettings();
$("schoolName").value = settings.schoolName;
$("periodsPerDay").value = settings.periodsPerDay;
$("dayChecks").replaceChildren(...DAYS.map(d => el("label", {},
  el("input", { type: "checkbox", value: d, checked: settings.workingDays.includes(d) }), DAY_NAMES[d])));

const formError = $("formError");
const showFormError = m => { formError.textContent = m; formError.hidden = false; };

$("settingsForm").addEventListener("submit", async event => {
  event.preventDefault();
  formError.hidden = true;
  const schoolName = $("schoolName").value.trim();
  const periodsPerDay = Number($("periodsPerDay").value);
  const workingDays = [...$("dayChecks").querySelectorAll("input:checked")].map(c => c.value);
  if (!schoolName) return showFormError("Enter the school name.");
  if (!Number.isInteger(periodsPerDay) || periodsPerDay < 1 || periodsPerDay > 12) return showFormError("Periods per day must be a whole number from 1 to 12.");
  if (workingDays.length === 0) return showFormError("Choose at least one working day.");

  $("saveBtn").disabled = true;
  try {
    await setDoc(doc(db, "settings", "general"), { schoolName, periodsPerDay, workingDays, updatedAt: serverTimestamp() }, { merge: true });
    showToast("Settings saved.", "success");
  } catch (err) { console.error(err); showFormError(describeError(err)); }
  finally { $("saveBtn").disabled = false; }
});
