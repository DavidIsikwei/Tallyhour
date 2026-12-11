// =========================================================
// face.js – camera + face recognition (runs in the browser).
// Used by register.html and timekeeper.html.
// A face becomes 128 numbers; two scans of the same person
// give numbers that are close together.
// =========================================================
const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/";
let modelsPromise = null;

// Safe to call more than once: the models are only downloaded one time per page.
// Pages call it as soon as they open, so the download runs while the person logs in or fills the form.
function loadFaceModels() {
  if (!modelsPromise) {
    modelsPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
    ]).catch((e) => { modelsPromise = null; throw e; });
  }
  return modelsPromise;
}

async function startCamera(video) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 } }, audio: false });
  video.srcObject = stream;
  await video.play();
}
function stopCamera(video) { video.srcObject?.getTracks().forEach((t) => t.stop()); }

// Small JPEG of the current camera picture
function snapshot(video, w = 200) {
  const c = document.createElement("canvas");
  c.width = w; c.height = Math.round(w * video.videoHeight / video.videoWidth);
  c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.6);
}

// Returns { descriptor: [128 numbers], photo } or null if no face is found
async function readFace(video) {
  const r = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
    .withFaceLandmarks().withFaceDescriptor();
  return r ? { descriptor: Array.from(r.descriptor), photo: snapshot(video) } : null;
}

// The first scan after loading is slow because the phone has to prepare the model.
// Running one scan in the background means the first real scan is quick.
async function warmUp(video) {
  try { await readFace(video); } catch (e) { /* not important */ }
}
