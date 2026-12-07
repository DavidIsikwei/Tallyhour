// =========================================================
// login.js – sign in, admin registration, timekeeper registration.
// A timekeeper link (login.html?code=...) opens with the
// "Register as timekeeper" tab, and "Sign in" is always available.
// =========================================================
const siteCode = new URLSearchParams(location.search).get("code");
const regMode = siteCode ? "tk" : "admin";          // what the second tab does
let mode = siteCode ? "tk" : "in";                  // "in" | "admin" | "tk"

function notice(msg) { $("notice").textContent = msg; $("notice").classList.toggle("hide", !msg); }

function setMode(m) {
  mode = m;
  $("m1").textContent = "Sign in";
  $("m2").textContent = regMode === "tk" ? "Register as timekeeper" : "Register as admin";
  $("m1").setAttribute("aria-pressed", m === "in");
  $("m2").setAttribute("aria-pressed", m !== "in");
  $("extra").classList.toggle("hide", m === "in");
  $("siteFields").classList.toggle("hide", m !== "admin");
  $("title").textContent = { in: "Welcome back", admin: "Register your site", tk: "Timekeeper sign-up" }[m];
  $("sub").textContent = { in: "Sign in with your work email.", admin: "HR must approve your registration before you can start.", tk: "Your admin must approve you before you can start." }[m];
  $("go").textContent = m === "in" ? "Sign in" : "Register";
}
$("m1").onclick = () => setMode("in");
$("m2").onclick = () => setMode(regMode);
setMode(mode);

// After the email-confirmation link: show a message and ask them to sign in
if (new URLSearchParams(location.search).get("confirmed")) {
  setMode("in");
  notice("Email confirmed! Please sign in below.");
  db.auth.getSession().then(() => db.auth.signOut()).then(() => history.replaceState(null, "", "login.html"));
}

async function goToDashboard() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return;
  const { data: p } = await db.from("profiles").select("role").eq("id", session.user.id).single();
  if (!p) { toast("This account has no role yet. Contact HR."); await db.auth.signOut(); return; }
  location.href = { hr: "hr.html", admin: "admin.html", timekeeper: "timekeeper.html" }[p.role];
}

$("go").onclick = async () => {
  const email = $("em").value.trim(), password = $("pw").value;
  if (!email || password.length < 8) { toast("Enter your email and a password of 8+ characters"); return; }
  $("go").disabled = true;

  if (mode === "in") {
    const { error } = await db.auth.signInWithPassword({ email, password });
    $("go").disabled = false;
    if (error) { toast(error.message); return; }
    return goToDashboard();
  }

  const name = $("fn").value.trim();
  if (!name || (mode === "admin" && !$("sn").value.trim())) { toast("Please fill in all the fields"); $("go").disabled = false; return; }
  const meta = mode === "admin"
    ? { signup_as: "admin", full_name: name, site_name: $("sn").value.trim(), site_location: $("sl").value.trim(), project: $("pj").value.trim() }
    : { signup_as: "timekeeper", full_name: name, site_code: siteCode };
  const { data, error } = await db.auth.signUp({
    email, password,
    options: { data: meta, emailRedirectTo: new URL("login.html?confirmed=1", location.href).href }   // the email link brings them back to the login page
  });
  $("go").disabled = false;
  if (error) { toast(error.message); return; }
  if (!data.session) {
    notice("Successful signup! Check your mailbox and confirm your email. The link will bring you back here to sign in.");
    $("pw").value = ""; setMode("in"); return;
  }
  goToDashboard();
};
