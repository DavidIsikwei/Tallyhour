// =========================================================
// register.js – a worker registers through the site link.
// Saves name, phone, position and face numbers as "pending";
// the admin approves them afterwards.
// =========================================================
loadFaceModels().catch(() => {});   // start downloading the face models while the worker fills in the form
const code = new URLSearchParams(location.search).get("code");
let face = null, camOn = false;

(async () => {
  const { data } = code ? await db.rpc("site_by_code", { code }) : { data: null };
  if (!data || !data.length) { $("site").textContent = "This registration link is not valid."; return; }
  $("site").textContent = "Work site: " + data[0].name;
  $("form").classList.remove("hide");
})();

// One button: open camera, then capture
$("cap").onclick = async () => {
  try {
    if (!camOn) {
      $("cap").textContent = "Loading face scanner…"; $("cap").disabled = true;
      await Promise.all([loadFaceModels(), startCamera($("cam"))]);
      $("cam").classList.remove("hide"); camOn = true;
      $("cap").textContent = "Capture my face"; $("cap").disabled = false;
      return;
    }
    $("cap").disabled = true;
    face = await readFace($("cam"));
    $("cap").disabled = false;
    if (!face) { toast("No face found. Look at the camera in good light and try again."); return; }
    $("prev").src = face.photo; $("shot").classList.remove("hide"); $("cap").textContent = "Capture again";
  } catch (e) {
    console.error(e); $("cap").disabled = false;
    toast("Could not start the camera or face scanner: " + (e.message || e));
  }
};

$("go").onclick = async () => {
  const v = (id) => $(id).value.trim();
  if (!v("fn") || !v("st") || !v("ps") || !v("dp") || !v("ph")) { toast("Please fill in every field, including the staff number"); return; }
  if (!face) { toast("Capture your face first"); return; }
  if (!$("ok").checked) { toast("Please tick the agreement box"); return; }
  $("go").disabled = true;
  const { error } = await db.rpc("register_worker", {
    code, p_name: v("fn"), p_staff: v("st"), p_phone: v("ph"), p_position: v("ps"), p_department: v("dp"),
    p_descriptor: face.descriptor, p_photo: face.photo
  });
  if (error) { $("go").disabled = false; toast(error.message); return; }
  if (camOn) stopCamera($("cam"));
  $("form").classList.add("hide"); $("done").classList.remove("hide");
};

// Buttons on the "You're registered" screen
$("again").onclick = () => location.reload();
if (new URLSearchParams(location.search).get("from") === "tk") $("back").classList.remove("hide");
