
"use strict";

/* AARU AI ULTRA
   Chat • Brain • D1 Memory • Voice
   Live Camera Vision • Diary • Chat History
*/

const $ = id => document.getElementById(id);

const AARU_BRAIN_URL =
  "https://aaru-ai-brain.radhayt075-23d.workers.dev";

const STORAGE = {
  chat: "aaruUltraChatHistory",
  memories: "aaruDemoMemories",
  diary: "aaruDiary",
  mode: "aaruSelectedMode"
};

let cameraStream = null;
let recognition = null;
let availableVoices = [];
let currentMode = localStorage.getItem(STORAGE.mode) || "Personal";
let isListening = false;
let isSpeaking = false;
let isSending = false;

/* STORAGE */

function readStorage(key, fallback = []) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(error);
    setStatus("Storage में समस्या है।");
    return false;
  }
}

/* STATUS */

function setStatus(message) {
  const element = $("assistantStatus");
  if (element) element.textContent = message;
}

function setText(id, message) {
  const element = $(id);
  if (element) element.textContent = message;
}

/* LANGUAGE */

function detectLanguage(message) {
  if (/[\u0900-\u097F]/.test(message)) return "hi-IN";

  const hindiWords =
    /\b(namaste|kaise|kya|mera|meri|naam|hai|hain|ho|aap|tum|mujhe|batao|suno|accha|theek|karna|chahiye|kyun|kaun)\b/i;

  return hindiWords.test(message) ? "hi-IN" : "en-IN";
}

/* VOICE OUTPUT */

function loadVoices() {
  if (!("speechSynthesis" in window)) return;
  availableVoices = window.speechSynthesis.getVoices() || [];
}

if ("speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function selectVoice(language) {
  const voices = availableVoices.length
    ? availableVoices
    : window.speechSynthesis.getVoices();

  const prefix = language.split("-")[0].toLowerCase();
  const matching = voices.filter(voice =>
    voice.lang.toLowerCase().startsWith(prefix)
  );

  if (!matching.length) return null;

  return matching.find(voice =>
    /female|woman|zira|samantha|heera|priya|google.*female/i.test(voice.name)
  ) || matching.find(voice =>
    /india|indian|heera|hindi/i.test(voice.name)
  ) || matching[0];
}

function speak(message) {
  if (!message || !("speechSynthesis" in window)) {
    setStatus("इस browser में Voice उपलब्ध नहीं है।");
    return;
  }

  const synth = window.speechSynthesis;
  synth.cancel();
  loadVoices();

  const utterance = new SpeechSynthesisUtterance(
    String(message).replace(/[*#_`]/g, "")
  );

  const language = detectLanguage(message);
  utterance.lang = language;
  utterance.rate = 0.92;
  utterance.pitch = 1.08;
  utterance.volume = 1;

  const voice = selectVoice(language);
  if (voice) utterance.voice = voice;

  utterance.onstart = () => {
    isSpeaking = true;
    setStatus("AARU बोल रही है...");
  };

  utterance.onend = () => {
    isSpeaking = false;
    setStatus("AARU तैयार है।");
  };

  utterance.onerror = () => {
    isSpeaking = false;
    setStatus("Voice में समस्या हुई।");
  };

  setTimeout(() => synth.speak(utterance), 150);
}

function stopSpeaking() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  isSpeaking = false;
}

/* CHAT HISTORY */

function saveChatHistory() {
  const messages = $("chatMessages");
  if (!messages) return;

  const history = [...messages.querySelectorAll(".message")]
    .map(item => ({
      text: item.textContent || "",
      className: item.classList.contains("boss-message")
        ? "boss-message"
        : "aaru-message"
    }))
    .slice(-100);

  writeStorage(STORAGE.chat, history);
}

function addMessage(sender, message, className) {
  const container = $("chatMessages");
  if (!container) return;

  const p = document.createElement("p");
  p.className = `message ${className}`;
  p.textContent = `${sender}: ${message}`;

  container.appendChild(p);
  container.scrollTop = container.scrollHeight;
  saveChatHistory();
}

function restoreChatHistory() {
  const container = $("chatMessages");
  if (!container) return;

  const history = readStorage(STORAGE.chat, []);
  if (!history.length) return;

  container.replaceChildren();

  history.forEach(item => {
    const p = document.createElement("p");
    p.className = `message ${item.className}`;
    p.textContent = item.text;
    container.appendChild(p);
  });

  container.scrollTop = container.scrollHeight;
}

function addChatTools() {
  const form = $("chatForm");
  if (!form || $("clearChatHistory")) return;

  const button = document.createElement("button");
  button.id = "clearChatHistory";
  button.type = "button";
  button.className = "btn ghost";
  button.textContent = "Clear Chat";

  button.addEventListener("click", () => {
    if (!confirm("क्या पूरी chat history हटानी है?")) return;

    const container = $("chatMessages");
    if (container) container.replaceChildren();

    localStorage.removeItem(STORAGE.chat);
    addMessage("AARU", "नमस्ते! नई बातचीत शुरू करते हैं।", "aaru-message");
  });

  form.insertAdjacentElement("afterend", button);
}

/* LIVE CAMERA FRAME */

function captureLiveFrame() {
  const preview = $("cameraPreview");

  if (
    !cameraStream ||
    !preview ||
    preview.readyState < 2 ||
    !preview.videoWidth ||
    !preview.videoHeight
  ) {
    return null;
  }

  const maxWidth = 768;
  const scale = Math.min(1, maxWidth / preview.videoWidth);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(preview.videoWidth * scale);
  canvas.height = Math.round(preview.videoHeight * scale);

  const context = canvas.getContext("2d");
  if (!context) return null;

  context.drawImage(preview, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL("image/jpeg", 0.65);
}

/* AI BRAIN CONNECTION */

async function askAaru(message, image = null) {
  const response = await fetch(AARU_BRAIN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: `[Current mode: ${currentMode}]\n${message}`,
      image
    })
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("AI Brain ने सही जवाब नहीं भेजा।");
  }

  if (!response.ok || !data.success || !data.reply) {
    throw new Error(data.error || "AI response failed");
  }

  return String(data.reply);
}

/* CHAT */

async function sendMessage(message) {
  const cleanMessage = String(message || "").trim();
  if (!cleanMessage || isSending) return;

  isSending = true;
  addMessage("Boss", cleanMessage, "boss-message");

  const input = $("messageInput");
  if (input) input.value = "";

  let liveImage = null;

  if (cameraStream) {
    liveImage = captureLiveFrame();

    if (liveImage) {
      setStatus("AARU कैमरे का दृश्य देख रही है...");
    } else {
      setStatus("कैमरा फ्रेम तैयार नहीं हुआ।");
    }
  } else {
    setStatus("AARU सोच रही है...");
  }

  const formButtons = $("chatForm")
    ? $("chatForm").querySelectorAll("button")
    : [];

  formButtons.forEach(button => button.disabled = true);

  try {
    const reply = await askAaru(cleanMessage, liveImage);

    addMessage("AARU", reply, "aaru-message");
    speak(reply);
  } catch (error) {
    console.error("AARU Brain Error:", error);

    addMessage(
      "AARU",
      "AI Brain से कनेक्शन नहीं हो पाया। थोड़ी देर बाद फिर कोशिश करें।",
      "aaru-message"
    );

    setStatus(error.message || "AI Brain Connection Error");
  } finally {
    isSending = false;
    formButtons.forEach(button => button.disabled = false);
    if (input) input.focus();
  }
}

if ($("chatForm")) {
  $("chatForm").addEventListener("submit", event => {
    event.preventDefault();
    sendMessage($("messageInput")?.value);
  });
}

/* CAMERA */

async function startCamera() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera API unavailable");
    }

    stopCamera();

    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    const preview = $("cameraPreview");

    if (preview) {
      preview.srcObject = cameraStream;
      preview.style.display = "block";
      preview.playsInline = true;
      await preview.play();
    }

    setText("cameraStatus", "Live Camera चालू है। AARU से सवाल पूछें।");
    setStatus("Live Vision तैयार है।");

  } catch (error) {
    console.error("Camera error:", error);

    cameraStream = null;
    setText(
      "cameraStatus",
      "Camera नहीं खुला। Permission और HTTPS जाँचें।"
    );
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
  }

  cameraStream = null;

  const preview = $("cameraPreview");

  if (preview) {
    preview.srcObject = null;
    preview.style.display = "none";
  }

  setText("cameraStatus", "Camera बंद है।");
  setStatus("Live Vision बंद है।");
}

if ($("startCamera")) {
  $("startCamera").addEventListener("click", startCamera);
}

if ($("stopCamera")) {
  $("stopCamera").addEventListener("click", stopCamera);
}

/* PHOTO CAPTURE */

function addCameraCapture() {
  const preview = $("cameraPreview");
  if (!preview || !$("startCamera") || $("captureCamera")) return;

  const captureButton = document.createElement("button");
  captureButton.id = "captureCamera";
  captureButton.type = "button";
  captureButton.className = "btn primary";
  captureButton.textContent = "Take Photo";

  const photoPreview = document.createElement("img");
  photoPreview.id = "capturedPhoto";
  photoPreview.alt = "Captured photo";
  photoPreview.style.display = "none";
  photoPreview.style.width = "100%";
  photoPreview.style.borderRadius = "12px";
  photoPreview.style.marginTop = "12px";

  const cameraSection = preview.closest(".panel") || preview.parentElement;
  cameraSection.appendChild(captureButton);
  cameraSection.appendChild(photoPreview);

  captureButton.addEventListener("click", () => {
    const image = captureLiveFrame();

    if (!image) {
      setText("cameraStatus", "पहले Camera चालू करें।");
      return;
    }

    photoPreview.src = image;
    photoPreview.style.display = "block";
    setText("cameraStatus", "Photo इसी device पर तैयार हुई है।");
  });
}

/* MEMORY */

function getMemories() {
  return readStorage(STORAGE.memories, []);
}

if ($("saveMemory")) {
  $("saveMemory").addEventListener("click", () => {
    const input = $("memoryInput");
    const value = input?.value.trim();

    if (!value) {
      setText("memoryList", "पहले कोई बात लिखें।");
      return;
    }

    if (!confirm("क्या AARU इस नोट को इसी browser में सेव करे?")) return;

    const memories = getMemories();

    memories.push({
      text: value,
      savedAt: new Date().toISOString()
    });

    if (writeStorage(STORAGE.memories, memories)) {
      input.value = "";
      setText("memoryList", "नोट सफलतापूर्वक सेव हो गया।");
    }
  });
}

if ($("showMemory")) {
  $("showMemory").addEventListener("click", () => {
    const memories = getMemories();

    setText(
      "memoryList",
      memories.length
        ? memories.map((item, index) =>
            `${index + 1}. ${item.text}`
          ).join("\n")
        : "अभी कोई local memory सेव नहीं है।"
    );
  });
}

/* DIARY */

if ($("saveDiary")) {
  $("saveDiary").addEventListener("click", () => {
    const input = $("diaryInput");
    const value = input?.value.trim();

    if (!value) {
      setText("diaryStatus", "पहले Diary में कुछ लिखें।");
      return;
    }

    if (!confirm("क्या यह Diary note इस device पर सेव करना है?")) return;

    const notes = readStorage(STORAGE.diary, []);

    notes.push({
      text: value,
      savedAt: new Date().toISOString()
    });

    if (writeStorage(STORAGE.diary, notes)) {
      input.value = "";
      setText("diaryStatus", "Diary note सेव हो गया।");
      showDiary();
    }
  });
}

function showDiary() {
  const notes = readStorage(STORAGE.diary, []);
  let list = $("diaryNotes");

  if (!list && $("diaryInput")) {
    list = document.createElement("div");
    list.id = "diaryNotes";
    list.className = "small muted";
    $("diaryInput").insertAdjacentElement("afterend", list);
  }

  if (!list) return;

  list.replaceChildren();

  if (!notes.length) {
    list.textContent = "अभी कोई Diary note नहीं है।";
    return;
  }

  notes.forEach((note, index) => {
    const item = document.createElement("p");
    item.textContent = `${index + 1}. ${note.text}`;
    list.appendChild(item);
  });
}

/* SMART MODES */

function activateMode(mode) {
  currentMode = mode;
  localStorage.setItem(STORAGE.mode, mode);

  document.querySelectorAll(".mode").forEach(button => {
    const selected = button.dataset.mode === mode;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });

  setText("modeStatus", `${mode} Mode Active`);
  setStatus(`AARU ${mode} Mode में तैयार है।`);
}

document.querySelectorAll(".mode").forEach(button => {
  button.addEventListener("click", () => {
    activateMode(button.dataset.mode || "Personal");
  });
});

/* VOICE INPUT */

const SpeechRecognition =
  window.SpeechRecognition ||
  window.webkitSpeechRecognition;

function setupVoiceRecognition() {
  if (!SpeechRecognition) {
    setText(
      "voiceStatus",
      "इस browser में Voice Recognition उपलब्ध नहीं है।"
    );
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = "hi-IN";
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 3;

  recognition.onstart = () => {
    isListening = true;
    setText("voiceStatus", "AARU सुन रही है...");
  };

  recognition.onresult = event => {
    const result = event.results[event.resultIndex];
    const transcript = result?.[0]?.transcript?.trim();

    if (!transcript) {
      setText("voiceStatus", "आवाज़ समझ नहीं आई। फिर कोशिश करें।");
      return;
    }

    setText("voiceStatus", `आपने कहा: ${transcript}`);

    if ($("messageInput")) {
      $("messageInput").value = transcript;
    }

    sendMessage(transcript);
  };

  recognition.onerror = event => {
    const errors = {
      "not-allowed": "Microphone permission नहीं मिली।",
      "service-not-allowed": "Voice service उपलब्ध नहीं है।",
      "no-speech": "कोई आवाज़ नहीं मिली।",
      "network": "Voice Recognition में network समस्या है।",
      "audio-capture": "Microphone उपलब्ध नहीं है।",
      "language-not-supported": "यह भाषा उपलब्ध नहीं है।",
      "aborted": "Voice बंद कर दी गई।"
    };

    setText(
      "voiceStatus",
      errors[event.error] || `Voice Error: ${event.error}`
    );
  };

  recognition.onend = () => {
    isListening = false;

    if ($("voiceStatus")?.textContent.includes("सुन रही")) {
      setText("voiceStatus", "Voice बंद है। फिर Start Voice दबाएँ।");
    }
  };
}

function startVoice() {
  if (!recognition) {
    setText("voiceStatus", "इस browser में Voice Recognition उपलब्ध नहीं है।");
    return;
  }

  if (isListening) return;

  try {
    recognition.start();
  } catch (error) {
    console.error(error);
    setText("voiceStatus", "Voice शुरू नहीं हुई। दोबारा कोशिश करें।");
  }
}

function stopVoice() {
  if (recognition && isListening) {
    recognition.stop();
  }

  stopSpeaking();
  isListening = false;
  setText("voiceStatus", "Voice बंद है।");
}

setupVoiceRecognition();

if ($("startVoice")) {
  $("startVoice").addEventListener("click", startVoice);
}

if ($("stopVoice")) {
  $("stopVoice").addEventListener("click", stopVoice);
}

/* TEST VOICE */

if ($("testVoice")) {
  $("testVoice").addEventListener("click", () => {
    speak("नमस्ते! मैं AARU हूँ। बताइए, मैं आपकी क्या मदद कर सकती हूँ?");
  });
}

/* APP STARTUP */

function initializeAaru() {
  restoreChatHistory();
  addChatTools();
  addCameraCapture();
  showDiary();
  activateMode(currentMode);
  setStatus("नमस्ते! AARU AI ULTRA तैयार है।");

  console.log("AARU AI ULTRA initialized successfully.");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeAaru);
} else {
  initializeAaru();
}

/* CLEANUP */

window.addEventListener("pagehide", () => {
  stopCamera();
  stopSpeaking();

  if (recognition && isListening) {
    recognition.stop();
  }
});
