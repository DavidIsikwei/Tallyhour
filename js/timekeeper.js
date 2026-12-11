// timekeeper.js – scan a worker's face, then sign them in or out.
// Someone who is signed in can only be signed out, and the other way round.
loadFaceModels().catch(() => {});   // start downloading the face models straight away
let me, site, matcher, people = {}, lastKind = {}, lastTime = {}, current = null, face = null;

async function loadToday() {
  const rows = await fetchAll(() => db.from("attendance").select("id,site_id,worker_id,kind,created_at,workers(full_name,staff_number,position,department),profiles(full_name)")
    .eq("site_id", me.site_id).gte("created_at", startOfToday()).order("created_at", { ascending: true }).order("id"));
  lastKind = {}; lastTime = {};
  rows.forEach((r) => { lastKind[r.worker_id] = r.kind; lastTime[r.worker_id] = new Date(r.created_at).getTime(); });
  const sessions = buildSessions(rows);
  $("onsite").textContent = sessions.filter((s) => s.inAt && !s.outAt).length + " on site now";
  $("log").innerHTML = sessionTable(sessions.slice(0, 15), { tk: false });
}

async function loadPeople() {
  const ws = await fetchAll(() => db.from("workers").select("id,full_name,staff_number,position,department,photo,face_descriptor").eq("site_id", me.site_id).eq("status", "approved").order("id"));
  people = {}; ws.forEach((w) => (people[w.id] = w));
  const labeled = ws.filter((w) => w.face_descriptor).map((w) => new faceapi.LabeledFaceDescriptors(w.id, [new Float32Array(w.face_descriptor)]));
  matcher = labeled.length ? new faceapi.FaceMatcher(labeled, 0.5) : null;   // lower number = stricter match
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
  const isIn = lastKind[current.id] === "in";
  $("msg").textContent = current.full_name + (isIn ? " is signed in." : " is signed out.");
  $("fphoto").src = current.photo || ""; $("fname").textContent = current.full_name;
  $("fpos").textContent = current.position || ""; $("fmeta").textContent = "Staff no. " + (current.staff_number || "—") + " · " + (current.department || "");
  $("bin").disabled = isIn;  $("bin").className = isIn ? "btn alt" : "btn";
  $("bout").disabled = !isIn; $("bout").className = isIn ? "btn" : "btn alt";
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
  const { data: s } = await db.from("sites").select("name,project,register_code").eq("id", me.site_id).single();
  site = s; $("site").textContent = s?.project || s?.name || "Tallyhour";
  if (me.status !== "approved") {
    $("waiting").classList.remove("hide");
    $("waiting").innerHTML = "<h2>Waiting for your admin’s approval</h2><p class='mut'>Refresh this page once you’re approved.</p>";
    return;
  }
  $("reg").href = "register.html?code=" + s.register_code + "&from=tk";
  $("main").classList.remove("hide");
  // Each step reports its own problem, so the message says what really failed
  const step = (promise, what) => promise.catch((e) => { console.error(what, e); throw new Error(what + (e?.message ? ": " + e.message : "")); });
  try {
    $("msg").textContent = "Loading the face scanner. The first time can take a minute on a slow connection…";
    await Promise.all([
      step(loadFaceModels(), "Could not load the face files (check your internet)"),
      step(startCamera($("cam")), "Camera is blocked or not available. Allow camera access for this site"),
      step(loadPeople(), "Could not load the worker list. Has the latest SQL update been run?"),
      step(loadToday(), "Could not load today's activity")
    ]);
    $("msg").textContent = "Almost ready…";
    await warmUp($("cam"));
    $("msg").textContent = "Ready. Ask the worker to look at the camera."; $("scan").disabled = false;
  } catch (e) { $("msg").textContent = e.message; }
})();
