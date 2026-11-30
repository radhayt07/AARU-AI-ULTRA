"use strict";

const $ = (id) => document.getElementById(id);
let cameraStream = null;
let recognition = null;

function setStatus(message) {
  $("assistantStatus").textContent = message;
}

function speak(message) {
  if (!("speechSynthesis" in window)) {
    setStatus(message);
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = "hi-IN";
  utterance.rate = 0.96;
  utterance.pitch = 1.04;
  const voices = window.speechSynthesis.getVoices();
  const hindi = voices.find(v => v.lang.toLowerCase().startsWith("hi"));
  if (hindi) utterance.voice = hindi;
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

function basicReply(message) {
  const value = message.toLowerCase();
  if (value.includes("hello") || value.includes("नमस्ते") || value.includes("hi")) {
    return "नमस्ते Boss! बताइए, मैं आपकी क्या मदद करूँ?";
  }
  if (value.includes("naam") || value.includes("नाम")) {
    return "मेरा नाम AARU AI ULTRA है, Boss.";
  }
  if (value.includes("kaise ho") || value.includes("कैसी हो")) {
    return "मैं तैयार हूँ Boss! आप कैसे हैं?";
  }
  if (value.includes("time") || value.includes("समय")) {
    return `Boss, अभी ${new Date().toLocaleTimeString("hi-IN")} बजे हैं।`;
  }
  return "Boss, आपकी बात समझी। अभी मैं Demo Mode में हूँ। असली AI जवाबों के लिए सुरक्षित AI service जोड़नी होगी।";
}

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

$("startCamera").addEventListener("click", async () => {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera API unavailable. Use HTTPS and a supported browser.");
    }
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    $("cameraPreview").srcObject = cameraStream;
    $("cameraPreview").style.display = "block";
    $("cameraStatus").textContent = "Camera is on. Press Stop camera when finished.";
  } catch (error) {
    $("cameraStatus").textContent = "Camera could not start. Check browser permission and HTTPS.";
  }
});

function stopCamera() {
  if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
  cameraStream = null;
  $("cameraPreview").srcObject = null;
  $("cameraPreview").style.display = "none";
  $("cameraStatus").textContent = "Camera is off.";
}
$("stopCamera").addEventListener("click", stopCamera);
window.addEventListener("pagehide", stopCamera);

$("saveMemory").addEventListener("click", () => {
  const value = $("memoryInput").value.trim();
  if (!value) return;
  if (!window.confirm("Boss, क्या इस नोट को इसी browser में सेव करना है?")) return;
  const items = JSON.parse(localStorage.getItem("aaruDemoMemories") || "[]");
  items.push({ text: value, savedAt: new Date().toISOString() });
  localStorage.setItem("aaruDemoMemories", JSON.stringify(items));
  $("memoryInput").value = "";
  $("memoryList").textContent = "नोट सेव हो गया। View दबाकर देख सकते हैं।";
});

$("showMemory").addEventListener("click", () => {
  const items = JSON.parse(localStorage.getItem("aaruDemoMemories") || "[]");
  $("memoryList").textContent = items.length
    ? items.map((item, index) => `${index + 1}. ${item.text}`).join(" • ")
    : "अभी कोई demo memory सेव नहीं है।";
});

$("saveDiary").addEventListener("click", () => {
  const value = $("diaryInput").value.trim();
  if (!value) return;
  if (!window.confirm("क्या यह diary note इसी browser में सेव करना है?")) return;
  const notes = JSON.parse(localStorage.getItem("aaruDiary") || "[]");
  notes.push({ text: value, savedAt: new Date().toISOString() });
  localStorage.setItem("aaruDiary", JSON.stringify(notes));
  $("diaryInput").value = "";
  $("diaryStatus").textContent = "Diary note इस browser में सेव हो गया।";
});

document.querySelectorAll(".mode").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".mode").forEach(item => item.classList.remove("selected"));
    button.classList.add("selected");
    $("modeStatus").textContent = `${button.dataset.mode} Mode selected (demo).`;
  });
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "hi-IN";
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.onstart = () => $("voiceStatus").textContent = "AARU is listening...";
  recognition.onresult = (event) => {
    $("messageInput").value = event.results[0][0].transcript;
    $("chatForm").requestSubmit();
  };
  recognition.onerror = () => $("voiceStatus").textContent = "Voice recognition unavailable or permission denied.";
  recognition.onend = () => $("voiceStatus").textContent = "Voice is off.";
}

$("startVoice").addEventListener("click", () => {
  if (!recognition) {
    $("voiceStatus").textContent = "This browser does not support speech recognition.";
    return;
  }
  try { recognition.start(); }
  catch { $("voiceStatus").textContent = "Voice is already starting. Please wait."; }
});
$("stopVoice").addEventListener("click", () => {
  if (recognition) recognition.stop();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  $("voiceStatus").textContent = "Voice stopped.";
});

setStatus("नमस्ते Boss! AARU का local demo तैयार है।");
