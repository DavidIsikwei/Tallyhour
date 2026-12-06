// =========================================================
// login.js – sign in, admin registration and timekeeper
// registration (when the page is opened from a timekeeper link).
// After sign-in each person is sent to their own dashboard.
// =========================================================
const siteCode = new URLSearchParams(location.search).get("code");   // present on timekeeper links
let mode = siteCode ? "tk" : "in";                                   // "in" | "admin" | "tk"

function setMode(m) {
  mode = m;
  $("m1").setAttribute("aria-pressed", m === "in");
  $("m2").setAttribute("aria-pressed", m === "admin");
  $("extra").classList.toggle("hide", m === "in");
  $("siteFields").classList.toggle("hide", m !== "admin");
  $("modes").classList.toggle("hide", m === "tk");
  $("title").textContent = { in: "Welcome back", admin: "Register your site", tk: "Timekeeper sign-up" }[m];
  $("sub").textContent = { in: "Sign in with your work email.", admin: "HR must approve your registration before you can start.", tk: "Your admin must approve you before you can start." }[m];
  $("go").textContent = m === "in" ? "Sign in" : "Register";
}
$("m1").onclick = () => setMode("in");
$("m2").onclick = () => setMode("admin");
setMode(mode);

// Send the person to the right dashboard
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
    ? { signup_as: "admin", full_name: name, site_name: $("sn").value.trim(), site_location: $("sl").value.trim() }
    : { signup_as: "timekeeper", full_name: name, site_code: siteCode };
  const { data, error } = await db.auth.signUp({ email, password, options: { data: meta } });
  $("go").disabled = false;
  if (error) { toast(error.message); return; }
  if (!data.session) { toast("Check your email to confirm, then sign in."); location.href = "login.html"; return; }
  goToDashboard();
};
