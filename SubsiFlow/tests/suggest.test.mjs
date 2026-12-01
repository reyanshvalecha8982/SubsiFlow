// Run with:  node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { slotsNeedingCover, findCandidates, suggestAll } from "../js/suggest.js";
import { dayOf, toCSV, parseCSV, normalizeDay, slug } from "../js/utils.js";

// 2026-11-26 is a Thursday
const DATE = "2026-11-26";
const teachers = [
  { teacherId: "T1", fullName: "Asha", subjects: ["Maths"], classes: ["8A"] },
  { teacherId: "T2", fullName: "Bala", subjects: ["Maths"], classes: [] },
  { teacherId: "T3", fullName: "Chen", subjects: ["English"], classes: [] },
  { teacherId: "T4", fullName: "Dev", subjects: ["Maths"], classes: [] }
];
const e = (teacherId, period, classId, subject) => ({ teacherId, day: "Thu", period, classId, className: classId.toUpperCase(), subject });
const timetable = [e("T1", 1, "8a", "Maths"), e("T1", 2, "8b", "Maths"), e("T2", 1, "9a", "Maths"), e("T3", 2, "7a", "English")];
const absences = [{ id: "T1_" + DATE, teacherId: "T1", teacherName: "Asha", date: DATE, type: "full", periods: [] }];

test("dayOf and helpers", () => {
  assert.equal(dayOf(DATE), "Thu");
  assert.equal(normalizeDay("Monday"), "Mon");
  assert.equal(normalizeDay("xyz"), null);
  assert.equal(slug(" 8 A "), "8-a");
});

test("full-day absence creates a slot per period", () => {
  const slots = slotsNeedingCover({ date: DATE, absences, timetable });
  assert.deepEqual(slots.map(s => s.period), [1, 2]);
});

test("partial absence only covers listed periods", () => {
  const partial = [{ ...absences[0], type: "periods", periods: [2] }];
  assert.deepEqual(slotsNeedingCover({ date: DATE, absences: partial, timetable }).map(s => s.period), [2]);
});

test("busy, absent and assigned teachers are never suggested", () => {
  const [p1] = slotsNeedingCover({ date: DATE, absences, timetable });
  const names = findCandidates(p1, { teachers, timetable, absences }).map(c => c.teacherId);
  assert.ok(!names.includes("T1"), "absent teacher excluded");
  assert.ok(!names.includes("T2"), "T2 teaches period 1");
  assert.deepEqual(names, ["T4", "T3"]); // subject match first
  const withAssigned = findCandidates(p1, { teachers, timetable, absences, assigned: [{ key: "x", teacherId: "T4", date: DATE, period: 1 }] });
  assert.ok(!withAssigned.some(c => c.teacherId === "T4"), "already covering period 1");
});

test("a second absent teacher is excluded", () => {
  const abs2 = [...absences, { teacherId: "T4", teacherName: "Dev", date: DATE, type: "periods", periods: [1] }];
  const [p1] = slotsNeedingCover({ date: DATE, absences, timetable });
  assert.ok(!findCandidates(p1, { teachers, timetable, absences: abs2 }).some(c => c.teacherId === "T4"));
});

test("rejected teachers are skipped", () => {
  const [p1] = slotsNeedingCover({ date: DATE, absences, timetable });
  assert.ok(!findCandidates(p1, { teachers, timetable, absences, rejected: ["T4"] }).some(c => c.teacherId === "T4"));
});

test("suggestAll never double-books and balances load", () => {
  const slots = slotsNeedingCover({ date: DATE, absences, timetable });
  const res = suggestAll(slots, { teachers, timetable, absences });
  assert.equal(res[0].pick.teacherId, "T4"); // period 1
  assert.equal(res[1].pick.teacherId, "T2"); // period 2: T2 free, subject match, load 0
  const seen = new Set();
  res.forEach(r => { const k = r.pick.teacherId + r.slot.period; assert.ok(!seen.has(k)); seen.add(k); });
});

test("no candidate when everyone is busy", () => {
  const res = suggestAll(slotsNeedingCover({ date: DATE, absences, timetable }), { teachers: [teachers[0]], timetable, absences });
  assert.equal(res[0].pick, null);
});

test("CSV round trip with quotes, commas and formulas", () => {
  const rows = [["a", 'b,"c"', "=SUM(1)"], ["x\ny", "", "z"]];
  const text = toCSV(rows);
  const back = parseCSV(text);
  assert.equal(back[0][1], 'b,"c"');
  assert.equal(back[0][2], "'=SUM(1)");
  assert.equal(back[1][0], "x\ny");
});
