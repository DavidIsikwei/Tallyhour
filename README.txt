Tallyhour
=========

This is the attendance system for the company: workers sign in and out with
their face, admins run their own project, and HR sees everything. It is plain
HTML, CSS and JavaScript, so you can edit any file in VS Code and see the
change straight away. The data lives in Supabase and the site is hosted on
Vercel.


Who uses what

  HR            hr.html           sees every project, approves admins, payroll
  Admin         admin.html        runs one project: workers, timekeepers
  Timekeeper    timekeeper.html   scans faces and signs workers in and out
  Worker        register.html     fills the form once (no login needed)

Everyone except workers signs in at login.html.


Files

  index.html            the public website
  login.html            sign in, and registration for admins and timekeepers
  register.html         worker registration form with the face scan
  css/                  app.css is the main look, pages.css has the extras
  js/config.js          the Supabase keys, the overtime rules, shared helpers
  js/face.js            camera and face matching
  js/login.js, hr.js, admin.js, timekeeper.js, register.js   one per page
  database/             the SQL that was run in Supabase (see below)


Running it on your computer

Open the folder in VS Code, install the Live Server extension, then right-click
index.html and choose "Open with Live Server". Save a file with Ctrl+S and the
browser refreshes on its own.

The camera only works on localhost or on an https address. Phones need the
Vercel address, they can't use the Live Server one.


Putting changes online

Upload the changed files to the GitHub repository (open the file on GitHub,
click the pencil, paste, commit). Vercel picks it up in about a minute. Press
Ctrl+F5 on the site afterwards so the browser doesn't show the old copy.


The database

The SQL files in database/ were run in the Supabase SQL Editor, in this order:
schema.sql, update1.sql, update2.sql, update3.sql. If you ever start a fresh
Supabase project you would run them again in that order. Only schema.sql is
needed on its own for the very first setup.

After that, make the HR login by hand: add the user under Authentication,
then run the insert that is written at the bottom of schema.sql.


Overtime

Normal hours are 7am to 4pm. Anyone who is on site through the 12 to 1 break
gets that hour as overtime, and so does every hour after 4pm. So signing out at
4pm gives 1 hour overtime, 5pm gives 2, and so on up to 9pm which gives 6. From
10pm it is marked "Day & night". The numbers are at the top of js/config.js in
PAY_RULES if the company ever changes them.

The hours before 7am are counted as normal hours, not overtime. Change that in
overtimeOf() in config.js if payroll wants it differently.

Things that are not done yet

  - breaks and leave requests
  - GPS check on sign-ins (left out on purpose to keep things simple)
  - blink check so a photo can't be held up to the camera
  - letting an admin close a forgotten sign-out by hand
  - photos are stored inside the database for now; move them to Supabase
    Storage when the numbers grow
