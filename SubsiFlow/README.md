# SubsiFlow - School Substitution Manager

HTML5 + CSS3 + vanilla JavaScript, with Firebase (Authentication + Cloud Firestore).
No build step, no frameworks. Every HTML, CSS and JS file is separate.

## 1. Run it
1. Paste your Firebase web config into `js/firebase-config.js` (Firebase Console > Project settings > Your apps).
2. Serve the folder with a static server (VS Code "Live Server", or `npx serve`). Do not open files with `file://`.
3. Open `index.html`. Open `index.html?check` to test the Firebase connection.

## 2. Firebase setup (once)
1. Authentication > Sign-in method > enable **Email/Password**.
2. Firestore Database > create (production mode).
3. Firestore > Rules > paste `firestore.rules` > Publish.
4. Create the first admin by hand:
   - Authentication > Users > Add user (`admin@subsiflow.local` + a strong password) and copy the UID.
   - Firestore > collection `users` > document ID = that UID, fields:
     `email` (string), `displayName` (string), `role` = `admin`, `active` = `true` (boolean), `createdAt` (timestamp).
   - Sign in on `login.html` with username `admin` (the app adds `@subsiflow.local`) or the full email.
5. In the app: Settings -> Classes & Subjects -> Teachers -> Students -> Timetable.

## 3. Daily workflow
1. **Absences** - record who is absent (full day or periods).
2. **Substitutions** - pick the date, click *Generate suggestions*, then *Approve* (or Reject / change the teacher).
   Teachers and the class's students are notified automatically.
3. Teachers see duties, timetable and free periods on their dashboard; students see the class noticeboard.

## 4. Data model (Firestore)
| Collection | Document ID | Purpose |
|---|---|---|
| users | auth uid | role (admin/teacher/student), active, teacherId / classId |
| teachers | TEACHER_ID | name, login email, subjects[], classes[], phone |
| students | STUDENT_ID | name, class, login email |
| classes / subjects | slug of the name | names used everywhere |
| timetable | day_period_classId | one entry per class slot |
| teacherSlots | teacherId_day_period | lock: one regular class per teacher slot |
| absences | teacherId_date | one absence per teacher per day |
| substitutions | date_period_classId | pending / approved / rejected / cancelled |
| subLocks | teacherId_date_period | lock: one substitution per teacher slot |
| notifications | auto | announcements + substitution notices |
| settings | `general` | school name, periods per day, working days |

Double-booking is prevented by **transactions plus the lock documents**, not just by page checks.

## 5. Tests
- Algorithm and CSV unit tests: `npm test` (or `node --test tests/suggest.test.mjs`), needs Node 18+.
- Manual checklist: see `TESTING.md`.

## 6. Known limits (browser-only app, no paid Firebase features)
- Deleting a teacher/student removes their profile (login stops working) but cannot delete the Firebase Authentication
  user from the browser; delete it in the console if you want to reuse that username/email.
- Passwords cannot be reset from inside the app. Accounts with a made-up `@subsiflow.local` email cannot receive reset
  emails: delete and recreate the person, or use real email addresses.
- Profile photos and timetable photo uploads need Firebase Storage, which requires the paid Blaze plan, so they are not included. Use the CSV import instead.
- Export is CSV (opens in Excel), not native .xlsx.
