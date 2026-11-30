
"use strict";

const $ = (id) => document.getElementById(id);

let cameraStream = null;
let recognition = null;
let availableVoices = [];

function setStatus(message) {
  $("assistantStatus").textContent = message;
}

// Load available voices
function loadVoices() {
  if (!("speechSynthesis" in window)) return;
  availableVoices = window.speechSynthesis.getVoices();
}

if ("speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

// Detect Hindi or English
function detectLanguage(message) {
  if (/[\u0900-\u097F]/.test(message)) return "hi-IN";

  const hindiWords =
    /\b(hello|namaste|kaise|ho|hai|hain|kya|mera|meri|naam|accha|theek|dhanyavaad|shukriya|batao|suno|mujhe|aap|tum|kar|raha|rahi)\b/i;

  if (hindiWords.test(message)) return "hi-IN";

  return "en-IN";
}

// Select the best available voice
function selectVoice(language) {
  const voices = availableVoices.length
    ? availableVoices
    : window.speechSynthesis.getVoices();

  const langPrefix = language.toLowerCase().split("-")[0];

  const matchingVoices = voices.filter(
    voice => voice.lang.toLowerCase().startsWith(langPrefix)
  );

  if (!matchingVoices.length) return null;

  const femaleVoice = matchingVoices.find(voice =>
    /female|woman|zira|samantha|heera|google.*female/i.test(voice.name)
  );

  const indianVoice = matchingVoices.find(voice =>
    /india|indian|heera/i.test(voice.name)
  );

  return femaleVoice || indianVoice || matchingVoices[0];
}

// AARU speaks
function speak(message) {
  if (!("speechSynthesis" in window)) {
    setStatus(message);
    return;
  }

  window.speechSynthesis.cancel();

  const language = detectLanguage(message);
  const utterance = new SpeechSynthesisUtterance(message);

  utterance.lang = language;
  utterance.rate = 0.93;
  utterance.pitch = 1.08;
  utterance.volume = 1;

  const voice = selectVoice(language);
  if (voice) utterance.voice = voice;

  window.speechSynthesis.speak(utterance);
  setStatus(message);
}

function addMessage(sender, message, className) {
  const p = document.createElement("p");
  p.className = `message ${className}`;
  p.textContent = `${sender}: ${message}`;

  $("chatMessages").appendChild(p);
  $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
}

// Demo replies in Hindi and English
function basicReply(message) {
  const value = message.toLowerCase();
  const language = detectLanguage(message);
  const hindi = language === "hi-IN";

  if (
    value.includes("hello") ||
    value.includes("नमस्ते") ||
    value.includes("hi")
  ) {
    return hindi
      ? "नमस्ते Boss! बताइए, मैं आपकी क्या मदद करूँ?"
      : "Hello Boss! How can I help you today?";
  }

  if (value.includes("naam") || value.includes("नाम")) {
    return hindi
      ? "मेरा नाम AARU AI ULTRA है, Boss."
      : "My name is AARU AI ULTRA, Boss.";
  }

  if (
    value.includes("kaise ho") ||
    value.includes("कैसी हो") ||
    value.includes("how are you")
  ) {
    return hindi
      ? "मैं तैयार हूँ Boss! आप कैसे हैं?"
      : "I am ready, Boss! How are you?";
  }

  if (value.includes("time") || value.includes("समय")) {
    return hindi
      ? `Boss, अभी ${new Date().toLocaleTimeString("hi-IN")} बजे हैं।`
      : `Boss, the time is ${new Date().toLocaleTimeString("en-IN")}.`;
  }

  return hindi
    ? "Boss, आपकी बात समझी। अभी मैं Demo Mode में हूँ। असली AI जवाबों के लिए सुरक्षित AI service जोड़नी होगी।"
    : "Boss, I understood you. I am currently in Demo Mode. A secure AI service is needed for real AI answers.";
}

// Chat
$("chatForm").addEventListener("submit", (event) => {
  event.preventDefault();

  const message = $("messageInput").value.trim();
  if (!message) return;

  addMessage("Boss", message, "boss-message");

  const reply = basicReply(message);

  addMessage("AARU", reply, "aaru-message");

  $("messageInput").value = "";
  speak(reply);
});

// Camera
$("startCamera").addEventListener("click", async () => {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera unavailable");
    }

    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user" },
      audio: false
    });

    $("cameraPreview").srcObject = cameraStream;
    $("cameraPreview").style.display = "block";
    $("cameraStatus").textContent = "Camera is on. Press Stop camera when finished.";

  } catch (error) {
    $("cameraStatus").textContent =
      "Camera could not start. Check browser permission and HTTPS.";
  }
});

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
  }

  cameraStream = null;
  $("cameraPreview").srcObject = null;
  $("cameraPreview").style.display = "none";
  $("cameraStatus").textContent = "Camera is off.";
}

$("stopCamera").addEventListener("click", stopCamera);
window.addEventListener("pagehide", stopCamera);

// Memory
$("saveMemory").addEventListener("click", () => {
  const value = $("memoryInput").value.trim();
  if (!value) return;

  if (!window.confirm("Boss, क्या इस नोट को इसी browser में सेव करना है?")) return;

  const items = JSON.parse(
    localStorage.getItem("aaruDemoMemories") || "[]"
  );

  items.push({
    text: value,
    savedAt: new Date().toISOString()
  });

  localStorage.setItem("aaruDemoMemories", JSON.stringify(items));

  $("memoryInput").value = "";
  $("memoryList").textContent = "नोट सेव हो गया। View दबाकर देख सकते हैं।";
});

$("showMemory").addEventListener("click", () => {
  const items = JSON.parse(
    localStorage.getItem("aaruDemoMemories") || "[]"
  );

  $("memoryList").textContent = items.length
    ? items.map((item, index) => `${index + 1}. ${item.text}`).join(" • ")
    : "अभी कोई demo memory सेव नहीं है।";
});

// Diary
$("saveDiary").addEventListener("click", () => {
  const value = $("diaryInput").value.trim();
  if (!value) return;

  if (!window.confirm("क्या यह diary note इसी browser में सेव करना है?")) return;

  const notes = JSON.parse(
    localStorage.getItem("aaruDiary") || "[]"
  );

  notes.push({
    text: value,
    savedAt: new Date().toISOString()
  });

  localStorage.setItem("aaruDiary", JSON.stringify(notes));

  $("diaryInput").value = "";
  $("diaryStatus").textContent =
    "Diary note इस browser में सेव हो गया।";
});

// Modes
document.querySelectorAll(".mode").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".mode").forEach(item => {
      item.classList.remove("selected");
    });

    button.classList.add("selected");

    $("modeStatus").textContent =
      `${button.dataset.mode} Mode selected (demo).`;
  });
});

// Voice recognition
const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();

  recognition.lang = "hi-IN";
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    $("voiceStatus").textContent = "AARU is listening...";
  };

  recognition.onresult = (event) => {
    $("messageInput").value =
      event.results[0][0].transcript;

    $("chatForm").requestSubmit();
  };

  recognition.onerror = () => {
    $("voiceStatus").textContent =
      "Voice recognition unavailable or permission denied.";
  };

  recognition.onend = () => {
    $("voiceStatus").textContent = "Voice is off.";
  };
}

$("startVoice").addEventListener("click", () => {
  if (!recognition) {
    $("voiceStatus").textContent =
      "This browser does not support speech recognition.";
    return;
  }

  try {
    recognition.start();
  } catch {
    $("voiceStatus").textContent =
      "Voice is already starting. Please wait.";
  }
});

$("stopVoice").addEventListener("click", () => {
  if (recognition) recognition.stop();

  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }

  $("voiceStatus").textContent = "Voice stopped.";
});

setStatus("नमस्ते Boss! AARU का local demo तैयार है।");
