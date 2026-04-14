// ================= UI TOGGLE =================
const container = document.getElementById("container");
const registerBtn = document.getElementById("register");
const loginBtn = document.getElementById("login");

registerBtn.addEventListener("click", () => {
  container.classList.add("active");
  switchCamera("register");
});

loginBtn.addEventListener("click", () => {
  container.classList.remove("active");
  switchCamera("login");
});

// ================= VIDEO =================
const videoLogin = document.getElementById("videoLogin");
const videoRegister = document.getElementById("videoRegister");

let currentStream = null;

// Start camera safely
async function startCamera(video) {
  if (currentStream) {
    currentStream.getTracks().forEach((track) => track.stop());
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });

    video.srcObject = stream;
    currentStream = stream;
  } catch (err) {
    console.error(err);
    alert("Camera not working");
  }
}

// Switch camera between panels
function switchCamera(type) {
  if (type === "login") {
    startCamera(videoLogin);
  } else {
    startCamera(videoRegister);
  }
}

// ================= FACE API =================
async function loadModels() {
  await faceapi.nets.ssdMobilenetv1.loadFromUri("./models");
  await faceapi.nets.faceLandmark68Net.loadFromUri("./models");
  await faceapi.nets.faceRecognitionNet.loadFromUri("./models");
}

// ================= INIT =================
async function init() {
  await loadModels();
  switchCamera("login");

  startLivenessDetection(videoLogin, "loginStatus", "login");
  startLivenessDetection(videoRegister, "registerStatus", "register");

  const canvasLogin = document.getElementById("canvasLogin");
  const canvasRegister = document.getElementById("canvasRegister");

  startFaceBox(videoLogin, canvasLogin);
  startFaceBox(videoRegister, canvasRegister);
}
init();

// ================= VALIDATION =================
function validateUsername(inputId, errorId) {
  const input = document.getElementById(inputId);
  const error = document.getElementById(errorId);
  const value = input.value.trim();

  error.innerText = "";
  input.classList.remove("input-error");

  if (!value) {
    error.innerText = "Username is required";
    input.classList.add("input-error");
    return false;
  }

  if (value.length < 3) {
    error.innerText = "Minimum 3 characters required";
    input.classList.add("input-error");
    return false;
  }

  return true;
}

// ================= BLINK DETECTION =================
let blinkState = {
  login: { detected: false, eyeState: "OPEN", lastBlink: 0 },
  register: { detected: false, eyeState: "OPEN", lastBlink: 0 },
};

function getEyeOpenness(eye) {
  const vertical = Math.abs(eye[1].y - eye[5].y);
  const horizontal = Math.abs(eye[0].x - eye[3].x);
  return vertical / horizontal;
}

function startLivenessDetection(video, statusId, type) {
  setInterval(async () => {
    const detection = await faceapi.detectSingleFace(video).withFaceLandmarks();

    if (!detection) return;

    const leftEye = detection.landmarks.getLeftEye();
    const rightEye = detection.landmarks.getRightEye();

    const avgEAR = (getEyeOpenness(leftEye) + getEyeOpenness(rightEye)) / 2;

    const CLOSED_THRESHOLD = 0.24;

    const state = blinkState[type];
    const currentTime = Date.now();

    const isClosed = avgEAR < CLOSED_THRESHOLD;

    // OPEN → CLOSED
    if (state.eyeState === "OPEN" && isClosed) {
      state.eyeState = "CLOSED";
    }

    // CLOSED → OPEN = BLINK
    if (
      state.eyeState === "CLOSED" &&
      !isClosed &&
      currentTime - state.lastBlink > 1000
    ) {
      state.detected = true;
      state.lastBlink = currentTime;

      document.getElementById(statusId).innerText = "Blink detected ✅";
    }

    if (!isClosed) {
      state.eyeState = "OPEN";
    }
  }, 150);
}

// ================= REGISTER =================
window.registerFace = async function () {
  const btn = document.getElementById("registerBtnAction");

  btn.disabled = true;
  btn.innerHTML = 'Please wait <span class="loader"></span>';

  try {
    // ✅ Username validation
    if (!validateUsername("registerUsername", "registerError")) return;

    // ✅ Blink check
    if (!blinkState.register.detected) {
      document.getElementById("registerStatus").innerText =
        "Please blink first 👁️";
      return;
    }

    const username = document.getElementById("registerUsername").value.trim();

    // ✅ Face detection
    const detection = await faceapi
      .detectSingleFace(videoRegister)
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!detection) {
      document.getElementById("registerStatus").innerText = "No face detected";
      return;
    }

    let users = JSON.parse(localStorage.getItem("users")) || [];

    // ✅ Duplicate username check
    if (users.find((u) => u.username === username)) {
      document.getElementById("registerStatus").innerText =
        "User already exists ❌";
      return;
    }

    // 🔥 Duplicate FACE check
    for (let user of users) {
      const distance = faceapi.euclideanDistance(
        detection.descriptor,
        new Float32Array(user.descriptor),
      );

      if (distance < 0.5) {
        document.getElementById("registerStatus").innerText =
          `Face already registered as ${user.username} ⚠️`;
        return;
      }
    }

    // ✅ Save user
    users.push({
      username,
      descriptor: Array.from(detection.descriptor),
    });

    localStorage.setItem("users", JSON.stringify(users));

    document.getElementById("registerStatus").innerText =
      "Registered Successfully ✅";

    // reset blink
    blinkState.register.detected = false;
  } finally {
    btn.disabled = false;
    btn.innerHTML = "Register Face";
  }
};

// ================= LOGIN =================
window.loginFace = async function () {
  const btn = document.getElementById("loginBtnAction");
  btn.disabled = true;
  btn.innerHTML = "Please wait...";

  try {
    if (!validateUsername("loginUsername", "loginError")) return;

    if (!blinkState.login.detected) {
      document.getElementById("loginStatus").innerText =
        "Please blink first 👁️";
      return;
    }

    const username = document.getElementById("loginUsername").value.trim();

    const detection = await faceapi
      .detectSingleFace(videoLogin)
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!detection) {
      document.getElementById("loginStatus").innerText = "No face detected";
      return;
    }

    const users = JSON.parse(localStorage.getItem("users")) || [];
    const user = users.find((u) => u.username === username);

    if (!user) {
      document.getElementById("loginStatus").innerText = "User not found ❌";
      return;
    }

    const distance = faceapi.euclideanDistance(
      detection.descriptor,
      new Float32Array(user.descriptor),
    );

    if (distance < 0.6) {
      document.getElementById("loginStatus").innerText =
        `Welcome ${username} ✅`;
    } else {
      document.getElementById("loginStatus").innerText = "Face not match ❌";
    }

    blinkState.login.detected = false;
  } finally {
    btn.disabled = false;
    btn.innerHTML = "Login with Face";
  }
};

// ================= FACEBox =================
function startFaceBox(video, canvas) {
  const displaySize = {
    width: video.clientWidth,
    height: video.clientHeight,
  };

  faceapi.matchDimensions(canvas, displaySize);

  setInterval(async () => {
    const detections = await faceapi.detectAllFaces(video).withFaceLandmarks();

    const resized = faceapi.resizeResults(detections, displaySize);

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    faceapi.draw.drawDetections(canvas, resized);
  }, 150);
}
