// =========================================================
// face.js – camera + face recognition (runs in the browser).
// Used by register.html and timekeeper.html.
// A face becomes 128 numbers; two scans of the same person
// give numbers that are close together.
// =========================================================
const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/";
let modelsReady = false;

async function loadFaceModels() {
  if (modelsReady) return;
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
    faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
    faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
  ]);
  modelsReady = true;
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
