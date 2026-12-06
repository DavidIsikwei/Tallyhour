// =========================================================
// timekeeper.js – the timekeeper scans a worker's face with the
// phone camera, then signs them in or out. The record shows on the
// admin dashboard and in HR's dashboard at once.
// =========================================================
let me, matcher, people = {}, lastKind = {}, lastTime = {}, current = null, face = null;

async function loadToday() {
  const rows = await fetchAll(() => db.from("attendance").select("id,worker_id,kind,created_at,workers(full_name)")
    .eq("site_id", me.site_id).gte("created_at", startOfToday()).order("created_at", { ascending: true }).order("id"));
  rows.forEach((r) => { lastKind[r.worker_id] = r.kind; lastTime[r.worker_id] = new Date(r.created_at).getTime(); });
  const recent = rows.slice().reverse().slice(0, 12);
  $("log").innerHTML = recent.length
    ? `<table><tr><th>Time</th><th>Worker</th><th>Action</th></tr>${recent.map((r) => `<tr><td>${timeOf(r.created_at)}</td><td>${esc(r.workers?.full_name)}</td><td>${r.kind === "in" ? "Signed in" : "Signed out"}</td></tr>`).join("")}</table>`
    : `<div class="empty">No activity yet today.</div>`;
}

async function loadPeople() {
  const ws = await fetchAll(() => db.from("workers").select("id,full_name,position,photo,face_descriptor").eq("site_id", me.site_id).eq("status", "approved").order("id"));
  people = {}; ws.forEach((w) => (people[w.id] = w));
  const labeled = ws.filter((w) => w.face_descriptor).map((w) => new faceapi.LabeledFaceDescriptors(w.id, [new Float32Array(w.face_descriptor)]));
  matcher = labeled.length ? new faceapi.FaceMatcher(labeled, 0.5) : null;   // 0.5 = how strict (lower = stricter)
}

$("scan").onclick = async () => {
  $("found").classList.add("hide"); $("scan").disabled = true; $("msg").textContent = "Scanning…";
  face = await readFace($("cam"));
  $("scan").disabled = false;
  if (!face) { $("msg").textContent = "No face found. Move closer and try again."; return; }
  if (!matcher) { $("msg").textContent = "No approved workers with a face scan yet."; return; }
  const best = matcher.findBestMatch(Float32Array.from(face.descriptor));
  if (best.label === "unknown") { $("msg").textContent = "Not recognised. The worker may need to register first."; return; }
  current = people[best.label];
  $("msg").textContent = "Face recognised.";
  $("fphoto").src = current.photo || ""; $("fname").textContent = current.full_name; $("fpos").textContent = current.position || "";
  const next = lastKind[current.id] === "in" ? "out" : "in";   // suggest the next action
  $("bin").className = next === "in" ? "btn" : "btn alt"; $("bout").className = next === "out" ? "btn" : "btn alt";
  $("found").classList.remove("hide");
};

async function record(kind) {
  if (!current) return;
  if (Date.now() - (lastTime[current.id] || 0) < 60000) { toast("Already recorded a moment ago"); return; }
  const { error } = await db.from("attendance").insert({ worker_id: current.id, site_id: me.site_id, timekeeper_id: me.id, kind, photo: face?.photo });
  if (error) { toast(error.message); return; }
  toast(current.full_name + (kind === "in" ? " signed in" : " signed out"));
  $("found").classList.add("hide"); $("msg").textContent = "Ready for the next worker."; current = null;
  loadToday();
}
$("bin").onclick = () => record("in");
$("bout").onclick = () => record("out");
$("out").onclick = signOut;

(async () => {
  me = await requireProfile("timekeeper");
  if (!me) return;
  $("who").textContent = me.full_name;
  const { data: s } = await db.from("sites").select("name").eq("id", me.site_id).single();
  $("site").textContent = s?.name || "Tallyhour";
  if (me.status !== "approved") {
    $("waiting").classList.remove("hide");
    $("waiting").innerHTML = "<h2>Waiting for your admin’s approval</h2><p class='mut'>Refresh this page once you’re approved.</p>";
    return;
  }
  $("main").classList.remove("hide");
  try {
    await loadFaceModels(); await startCamera($("cam")); await loadPeople(); await loadToday();
    $("msg").textContent = "Ready. Ask the worker to look at the camera."; $("scan").disabled = false;
  } catch (e) { console.error(e); $("msg").textContent = "Camera problem: allow camera access (needs https or localhost)."; }
})();
