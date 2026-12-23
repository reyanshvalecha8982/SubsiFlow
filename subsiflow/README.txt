SUBSIFLOW  (version for the existing Firestore data model)
==========================================================

PAGES
  login.html          sign in (index.html just forwards here)
  admin.html          dashboard
  substitutions.html  arrange cover for a day: suggest / approve / reject / cancel / assign
  absences.html       record absences (full day or selected periods)
  timetable.html      weekly timetable per class
  teachers.html       teachers + their login accounts
  classes.html        classes and subjects
  notifications.html  send announcements (everyone / teachers / students / one class / one teacher)
  reports.html        substitution history, CSV export, timetable CSV import
  teacher.html        teacher's own week, covers and notices
  student.html        student's class: approved substitutions and notices
  appearance.html     everyone: themes, colours, background picture, effect layers, intensity (saved in the browser)

DATA MODEL (collection -> document id)
  users/{uid}                        email, displayName, role admin|teacher|student, active, teacherId / classId
  teachers/{TEACHER_ID}              teacherId, fullName, email, uid, subjects[], classes[], phone
  classes/{slug}  subjects/{slug}    name
  settings/general                   schoolName, periodsPerDay, workingDays[]   (optional; defaults are used)
  timetable/{day}_{period}_{classId} day, period, classId, className, subject, teacherId, teacherName
  teacherSlots/{teacherId}_{day}_{period}      lock: one regular class per teacher per slot
  absences/{teacherId}_{date}        teacherId, teacherName, date, type full|periods, periods[], reason
  substitutions/{date}_{period}_{classId}      slot + substitute + status pending|approved|rejected|cancelled
  subLocks/{teacherId}_{date}_{period}         lock: one cover per teacher per slot
  notifications/{auto}               type, audience, recipientId / classId, title, message, createdAt

SET UP
 1. js/firebase-config.js : paste the firebaseConfig of the SAME Firebase project as the old app.
 2. js/common.js : LOGIN_DOMAIN. Usernames without "@" are turned into username@LOGIN_DOMAIN.
    Look at Authentication > Users in the Firebase console; if existing users end in a different
    domain, put that domain here, otherwise their logins will fail.
 3. Rules: firestore.rules is the same rule set as the old app. Publish it only if it differs.
 4. Back up first (Firestore > Import/Export).
 5. Run it: open the *subsiflow* folder in VS Code (File > Open Folder), right-click login.html,
    "Open with Live Server".

FIRST ADMIN (only for a brand-new project)
  Authentication > Add user, then Firestore > users > document id = that UID with fields:
  email (string), displayName (string), role = "admin", active = true (boolean).

LOOK
  The round switch in the top bar (top-right on the login page) changes dark/light mode and
  remembers the choice in the browser. Default is dark. All colours live in css/theme.css.
  The background is a live layer: drifting aurora lights, a slow scanline and floating particles that
  link up and react to the mouse (built in js/common.js, colours in css/theme.css).
  More motion: cursor spotlight and 3D tilt on cards, a sliding sidebar highlight, spinning borders on
  stat cards, comets / click rings / parallax in the background, animated toasts with sparks, button spinners,
  a wave through the timetable grid, a scroll progress bar and a glowing orb on the login page.
  Even more: page-wipe curtain between pages, floating shapes + waves in the background, magnetic buttons,
  a cursor trail, springy dialogs, a page title that decodes itself, a tilting login card, an online dot.
  Dashboard extras: a live clock + greeting panel and an animated heartbeat line in the top bar.
  (The page colour is painted on <html>, not <body>, so the animated layers show behind the whole page.)
  Background layers: stars (3 depths, twinkling + drifting), faint falling code, northern-lights ribbons,
  rising bubbles, radar sweep, sonar rings, light beams, breathing vignette and film grain.
  The round sparkle button in the top bar turns ALL animations off/on (remembered in the browser).
  Login page extras: typewriter tagline, card shake on a wrong password, fade-out after signing in.
  Animations are switched off automatically for people who use "reduce motion".

THINGS TO KNOW
  * Page checks in the browser are only for convenience. The real protection is firestore.rules, so publish it.
  * Changing a timetable entry does not touch substitutions already made for future dates.
  * Deleting a teacher does not delete their Authentication login; delete it in the console too.
  * Announcements are sent from notifications.html and shown on the dashboard and on the teacher/student pages.
  * Timetable import never overwrites a slot that already has a class; it skips and reports it.
