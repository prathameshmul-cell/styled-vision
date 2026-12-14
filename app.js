import { FilesetResolver, FaceLandmarker } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const $ = (id) => document.getElementById(id);
const photoInput = $("photoInput");
const preview = $("photoPreview");
const canvas = $("overlayCanvas");
const ctx = canvas.getContext("2d");
const video = $("cameraVideo");
let faceLandmarker = null;
let selectedKind = "spectacles";
let currentImage = null;
let stream = null;
let lastAnalysis = null;

const modelUrl = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const wasmUrl = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";

function setStatus(message, error=false) {
  $("status").textContent = message;
  $("status").style.color = error ? "#b42318" : "";
}
function setShopName(name) {
  const clean = (name || "").trim() || "Eyewear Advisor";
  $("shopName").textContent = clean;
  $("footerShop").textContent = clean;
  document.title = clean + " | Eyewear Advisor";
  localStorage.setItem("eyewearShopName", clean);
}
setShopName(localStorage.getItem("eyewearShopName") || "Eyewear Advisor");

$("settingsBtn").addEventListener("click", () => {
  $("shopNameInput").value = localStorage.getItem("eyewearShopName") || "";
  $("settingsDialog").showModal();
});
$("saveShopBtn").addEventListener("click", (event) => {
  event.preventDefault();
  setShopName($("shopNameInput").value);
  $("settingsDialog").close();
});

document.querySelectorAll(".choice").forEach(button => {
  button.addEventListener("click", () => {
    selectedKind = button.dataset.kind;
    document.querySelectorAll(".choice").forEach(b => b.classList.toggle("selected", b === button));
    if (lastAnalysis) renderRecommendations(lastAnalysis);
  });
});

async function getLandmarker() {
  if (faceLandmarker) return faceLandmarker;
  setStatus("Loading the face-analysis model for the first time…");
  const vision = await FilesetResolver.forVisionTasks(wasmUrl);
  faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: modelUrl, delegate: "CPU" },
    runningMode: "IMAGE",
    numFaces: 1,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: false
  });
  return faceLandmarker;
}

function showImage(file) {
  stopCamera();
  const url = URL.createObjectURL(file);
  preview.onload = () => {
    currentImage = preview;
    preview.hidden = false;
    video.hidden = true;
    $("emptyState").hidden = true;
    canvas.hidden = true;
    $("analyseBtn").disabled = false;
    $("results").hidden = true;
    setStatus("Photo ready. Select eyewear and analyse.");
    URL.revokeObjectURL(url);
  };
  preview.onerror = () => setStatus("Could not load that image. Try another photo.", true);
  preview.src = url;
}
photoInput.addEventListener("change", e => {
  const file = e.target.files?.[0];
  if (file) showImage(file);
});

$("cameraBtn").addEventListener("click", async () => {
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access requires HTTPS and a supported browser.");
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    video.srcObject = stream;
    video.hidden = false;
    preview.hidden = true;
    canvas.hidden = true;
    $("emptyState").hidden = true;
    $("cameraControls").hidden = false;
    $("analyseBtn").disabled = true;
    await video.play();
    setStatus("Camera ready. Capture a clear, front-facing photo.");
  } catch (err) {
    setStatus(err.message || "Camera permission was denied. You can upload a photo instead.", true);
  }
});
function stopCamera() {
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  $("cameraControls").hidden = true;
}
$("stopCameraBtn").addEventListener("click", () => {
  stopCamera();
  video.hidden = true;
  if (!currentImage) $("emptyState").hidden = false;
  setStatus(currentImage ? "Previous photo remains available." : "Camera closed. Upload a photo to continue.");
});
$("captureBtn").addEventListener("click", () => {
  if (!video.videoWidth) return;
  const c = document.createElement("canvas");
  c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext("2d").drawImage(video, 0, 0);
  const img = new Image();
  img.onload = () => {
    currentImage = img;
    preview.src = c.toDataURL("image/jpeg", .92);
    preview.hidden = false;
    video.hidden = true;
    stopCamera();
    $("analyseBtn").disabled = false;
    $("results").hidden = true;
    setStatus("Photo captured. Select eyewear and analyse.");
  };
  img.src = c.toDataURL("image/jpeg", .92);
});

function measureFace(landmarks) {
  const xs = landmarks.map(p => p.x), ys = landmarks.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const height = maxY - minY;
  if (!height) throw new Error("Could not measure the face. Try another photo.");
  const width = maxX - minX;
  const bandWidth = (from, to) => {
    const points = landmarks.filter(p => {
      const y = (p.y - minY) / height;
      return y >= from && y <= to;
    });
    if (points.length < 3) return width;
    return Math.max(...points.map(p=>p.x)) - Math.min(...points.map(p=>p.x));
  };
  const forehead = bandWidth(.16,.34);
  const cheek = bandWidth(.38,.59);
  const jaw = bandWidth(.68,.88);
  return {
    ratio: height / width,
    foreheadRatio: forehead / width,
    cheekRatio: cheek / width,
    jawRatio: jaw / width
  };
}

function classify(m) {
  const {ratio, foreheadRatio:f, cheekRatio:c, jawRatio:j} = m;
  // Heuristic classification from visible landmark proportions; not a validated biometric taxonomy.
  if (ratio > 1.48 && c > .78 && j < c*.88) return {shape:"Diamond", explanation:"Your estimated cheek area is relatively prominent compared with the forehead and jaw."};
  if (ratio < 1.28 && Math.abs(c-j) < .12 && Math.abs(c-f) < .13) return {shape:"Round", explanation:"Your estimated facial height and width are relatively close, with a softer outline."};
  if (ratio > 1.48 && Math.abs(c-j) < .10 && Math.abs(c-f) < .13) return {shape:"Oblong", explanation:"Your estimated face is noticeably longer than it is wide, with fairly balanced width measurements."};
  if (f > c*1.06 && f > j*1.12) return {shape:"Heart", explanation:"Your estimated forehead is wider than the lower face, with a narrower jaw area."};
  if (j > c*1.04 && j > f*1.04) return {shape:"Triangle", explanation:"Your estimated lower-face width is more prominent than the forehead."};
  if (ratio >= 1.28 && ratio <= 1.48 && Math.abs(c-j) < .12) return {shape:"Oval", explanation:"Your estimated face length is moderately greater than its width, with balanced proportions."};
  if (Math.abs(ratio-1.35) < .18 && j > c*.88) return {shape:"Square", explanation:"Your estimated facial proportions suggest a relatively broad lower face."};
  return {shape:"Balanced / mixed", explanation:"Your measurements do not strongly match one traditional face-shape category. Treat the suggestions as a starting point."};
}

const styles = {
  spectacles: {
    Oval: [["Rectangular","Adds definition and contrast to balanced proportions."],["Wayfarer","A versatile shape that gives the face a clear frame outline."],["Round","A softer, more relaxed alternative."]],
    Round: [["Rectangular","Angular lines can add visual structure."],["Square","A defined outline creates contrast with softer contours."],["Browline","A stronger upper edge can add definition."]],
    Square: [["Round","Curved edges can soften the overall look."],["Oval","A rounded silhouette offers contrast to angular contours."],["Aviator","The curved lower edge creates a less rigid outline."]],
    Heart: [["Oval","A balanced curved shape can avoid adding too much width above."],["Round","A softer outline can complement a narrower lower face."],["Rimless","A visually lighter frame keeps attention balanced."]],
    Oblong: [["Wayfarer","A deeper frame can create a broader visual impression."],["Square","A taller, structured lens shape can add balance."],["Oversized","A larger lens area can visually reduce the impression of length."]],
    Diamond: [["Oval","Curved edges can complement prominent cheekbones."],["Browline","The upper frame line can add visual balance."],["Cat-eye","An upswept outline can emphasise the upper face."]],
    Triangle: [["Browline","A stronger upper frame can balance a wider lower face."],["Cat-eye","An upswept shape draws visual attention upward."],["Aviator","A lighter lower outline can be worth trying."]],
    "Balanced / mixed": [["Wayfarer","A versatile starting point for trying different proportions."],["Rectangular","A clean, structured option."],["Oval","A softer alternative to compare."]]
  },
  sunglasses: {
    Oval: [["Aviator","A versatile silhouette to compare against your proportions."],["Wayfarer","A defined everyday sunglasses shape."],["Geometric","Adds a more distinctive angular look."]],
    Round: [["Rectangular","Angular edges create visual contrast."],["Square","A structured outline can add definition."],["Wayfarer","A broad, defined shape is a useful option to try."]],
    Square: [["Round","Curved lenses soften the visual outline."],["Aviator","A curved lower edge contrasts with angular features."],["Oval","A rounded frame is another softer option."]],
    Heart: [["Aviator","A lighter lower shape can balance the upper face."],["Round","A softer outline avoids adding strong width at the top."],["Rimless","A minimal frame can keep the look visually light."]],
    Oblong: [["Oversized","A taller lens shape can add visual width."],["Square","A deeper frame creates a broader visual impression."],["Wayfarer","A balanced, substantial shape to compare."]],
    Diamond: [["Cat-eye","An upswept frame can emphasise the upper face."],["Oval","Curved lines can complement cheekbones."],["Browline","Adds definition around the upper part of the frame."]],
    Triangle: [["Browline","The upper frame draws attention upward."],["Cat-eye","An upswept silhouette can balance the lower face."],["Aviator","A comparatively light upper outline is worth trying."]],
    "Balanced / mixed": [["Aviator","A versatile starting point."],["Wayfarer","A classic structured option."],["Round","A softer alternative to compare."]]
  }
};

function renderRecommendations(result) {
  const options = styles[selectedKind][result.shape] || styles[selectedKind]["Balanced / mixed"];
  $("recommendations").innerHTML = options.map((item,i)=>`
    <article class="recommendation">
      <span class="rank">RECOMMENDATION ${i+1}</span>
      <h3>${item[0]}</h3>
      <p>${item[1]}</p>
      <span class="tag">${selectedKind === "spectacles" ? "Prescription frame style" : "Sunglasses style"}</span>
    </article>`).join("");
  $("faceShape").textContent = result.shape;
  $("faceExplanation").textContent = result.explanation;
  $("confidence").textContent = "Approximate estimate";
  $("results").hidden = false;
}

$("analyseBtn").addEventListener("click", async () => {
  if (!currentImage) return;
  $("analyseBtn").disabled = true;
  try {
    const detector = await getLandmarker();
    const result = detector.detect(currentImage);
    if (!result.faceLandmarks?.length) throw new Error("No face detected. Use a clear, front-facing photo with the face unobstructed.");
    const measurements = measureFace(result.faceLandmarks[0]);
    const classification = classify(measurements);
    lastAnalysis = {...classification, measurements};
    renderRecommendations(lastAnalysis);
    setStatus("Analysis complete. Review the suggestions with the customer.");
    $("results").scrollIntoView({behavior:"smooth",block:"start"});
  } catch (err) {
    setStatus(err.message || "Analysis failed. Please try again.", true);
  } finally {
    $("analyseBtn").disabled = false;
  }
});
$("printBtn").addEventListener("click", () => window.print());
$("resetBtn").addEventListener("click", () => {
  stopCamera();
  currentImage = null; lastAnalysis = null;
  preview.hidden = true; preview.removeAttribute("src");
  video.hidden = true; canvas.hidden = true;
  $("emptyState").hidden = false;
  $("results").hidden = true;
  photoInput.value = "";
  $("analyseBtn").disabled = true;
  setStatus("Add a photo to begin.");
  window.scrollTo({top:0,behavior:"smooth"});
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}
