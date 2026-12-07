TALLYHOUR WEBSITE – HOW TO OPEN AND EDIT
========================================
1. Unzip this folder (right-click > Extract All).
2. Open VS Code > File > Open Folder > choose "tallyhour-site".
3. In the left panel, click index.html.
4. Install the "Live Server" extension (four-squares icon on the left),
   then right-click index.html > "Open with Live Server".
   (No Live Server? Just double-click index.html to open it in your browser.)

WHERE TO EDIT
- index.html     = the website (landing page)
- app.html       = the app screens (login, worker, admin). Website buttons open it.
- css/app.css, js/app.js = styling and logic for the app screens
- css/style.css  = colours, fonts, layout (change --brand for a new colour)
- js/main.js     = the clock-in demo, tabs and pricing toggle

After editing: press Ctrl+S to save, then refresh the browser (F5).

LOGIN & DASHBOARDS (step 2)
- login.html + js/login.js : sign in / admin registration
- hr.html + js/hr.js       : HR dashboard
- admin.html + js/admin.js : admin dashboard
- js/config.js             : your Supabase URL and publishable key
- css/pages.css            : small extra styles
- app.html is the old demo and can be ignored

STEP 3 ADDITIONS
- register.html + js/register.js     : workers register (name, phone, position, face scan)
- timekeeper.html + js/timekeeper.js : timekeeper scans a face, signs worker in/out
- js/face.js                         : camera + face recognition
- database/schema.sql (already run) and database/update1.sql (run once, see instructions)
- NOTE: phones only allow the camera on https websites. Opening files on your laptop
  (localhost / Live Server) works for testing; for phones the site must be hosted.

STEP 4 UPDATE
- Run database/update2.sql once in Supabase (adds projects to sites).
- Light theme everywhere; HR dashboard has 3 tabs (Overview, Projects and sites, Analytics).
- Admin/timekeeper pages show Sign in AND Sign out columns.
