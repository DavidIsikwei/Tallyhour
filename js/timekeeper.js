// =========================================================
// timekeeper.js – scan a worker's face, then sign them IN or OUT.
// The right button is chosen for you: someone who is signed in can
// only be signed out, and the other way round.
// =========================================================
let me, matcher, people = {}, lastKind = {}, lastTime = {}, current = null, face = null;

async function loadToday() {
  const rows = await fetchAll(() => db.from("attendance").select("id,site_id,worker_id,kind,created_at,workers(full_name),profiles(full_name)")
    .eq("site_id", me.site_id).gte("created_at", startOfToday()).order("created_at", { ascending: true }).order("id"));
  lastKind = {}; lastTime = {};
  rows.forEach((r) => { lastKind[r.worker_id] = r.kind; lastTime[r.worker_id] = new Date(r.created_at).getTime(); });
  const sessions = buildSessions(rows);
  $("onsite").textContent = sessions.filter((s) => s.inAt && !s.outAt).length + " on site now";
  $("log").innerHTML = sessionTable(sessions.slice(0, 15), false);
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
  const isIn = lastKind[current.id] === "in";                       // currently on site?
  $("msg").textContent = current.full_name + (isIn ? " is signed in." : " is signed out.");
  $("fphoto").src = current.photo || ""; $("fname").textContent = current.full_name; $("fpos").textContent = current.position || "";
  $("bin").disabled = isIn;  $("bin").className = isIn ? "btn alt" : "btn";    // sign IN only if not already in
  $("bout").disabled = !isIn; $("bout").className = isIn ? "btn" : "btn alt";  // sign OUT only if currently in
  $("found").classList.remove("hide");
};

async function record(kind) {
  if (!current) return;
  if (Date.now() - (lastTime[current.id] || 0) < 15000) { toast("Just recorded. Wait a few seconds."); return; }
  const { error } = await db.from("attendance").insert({ worker_id: current.id, site_id: me.site_id, timekeeper_id: me.id, kind, photo: face?.photo });
  if (error) { toast(error.message); return; }
  lastKind[current.id] = kind; lastTime[current.id] = Date.now();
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
  const { data: s } = await db.from("sites").select("name,register_code").eq("id", me.site_id).single();
  $("site").textContent = s?.name || "Tallyhour";
  if (me.status !== "approved") {
    $("waiting").classList.remove("hide");
    $("waiting").innerHTML = "<h2>Waiting for your admin’s approval</h2><p class='mut'>Refresh this page once you’re approved.</p>";
    return;
  }
  $("reg").href = "register.html?code=" + s.register_code + "&from=tk";   // opens the worker registration form for this site
  $("main").classList.remove("hide");
  try {
    await loadFaceModels(); await startCamera($("cam")); await loadPeople(); await loadToday();
    $("msg").textContent = "Ready. Ask the worker to look at the camera."; $("scan").disabled = false;
  } catch (e) { console.error(e); $("msg").textContent = "Camera problem: allow camera access (needs https or localhost)."; }
})();
