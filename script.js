
"use strict";

/* AARU AI ULTRA
   Groq Whisper Voice Input
   AI Brain • D1 Memory • Voice Output
   Chat History • Camera UI • Diary • Modes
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
let availableVoices = [];
let currentMode = localStorage.getItem(STORAGE.mode) || "Personal";

let isListening = false;
let isSpeaking = false;
let isSending = false;
let autoConversation = false;

let micStream = null;
let mediaRecorder = null;
let audioChunks = [];
let audioContext = null;
let silenceTimer = null;
let recordingStartedAt = 0;
let lastSoundAt = 0;
let discardRecording = false;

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



async function speak(message) {
  const text = String(message || "").trim();
  if (!text) return;

  try {
    if (window.__aaruAudioPlayer) {
      window.__aaruAudioPlayer.pause();
      window.__aaruAudioPlayer.currentTime = 0;
    }

    isSpeaking = true;
    setStatus("AARU की नई आवाज़ तैयार हो रही है...");

    const response = await fetch(`${AARU_BRAIN_URL}/speak`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ text })
    });

    if (!response.ok) {
      let errorMessage = "Gemini Voice में समस्या हुई।";
      try {
        const errorData = await response.json();
        errorMessage = errorData.error || errorMessage;
      } catch (_) {}
      throw new Error(errorMessage);
    }

    const audioBlob = await response.blob();

    if (!audioBlob.size) {
      throw new Error("Audio खाली मिला।");
    }

    const audioUrl = URL.createObjectURL(audioBlob);
     window.__aaruAudioUrl = audioUrl;
    const player = new Audio(audioUrl);

    window.__aaruAudioPlayer = player;

    player.onended = () => {
      URL.revokeObjectURL(audioUrl);
      isSpeaking = false;
      setStatus("AARU तैयार है।");

      if (autoConversation) {
        setTimeout(startVoice, 1000);
      }
    };

    player.onerror = () => {
      URL.revokeObjectURL(audioUrl);
      isSpeaking = false;
      setStatus("AARU की आवाज़ चलाने में समस्या हुई।");
    };

    await player.play();

    setStatus("AARU बोल रही है...");
  } catch (error) {
    isSpeaking = false;
    console.error("Gemini Voice Error:", error);
    setStatus("Voice समस्या: " + error.message);
  }
}



function stopSpeaking() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }

  const player = window.__aaruAudioPlayer;

  if (player) {
    player.pause();
    player.currentTime = 0;
    player.src = "";
    player.load();
    window.__aaruAudioPlayer = null;
  }

  if (window.__aaruAudioUrl) {
    URL.revokeObjectURL(window.__aaruAudioUrl);
    window.__aaruAudioUrl = null;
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

/* AI BRAIN */

async function askAaru(message) {
  const response = await fetch(AARU_BRAIN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: `[Current mode: ${currentMode}]\n${message}`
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

async function processUserMessage(message) {
  const reply = await askAaru(message);

  addMessage("AARU", reply, "aaru-message");
  speak(reply);

  return reply;
}

/* TEXT CHAT */

async function sendMessage(message) {
  const cleanMessage = String(message || "").trim();

  if (!cleanMessage || isSending) return;

  isSending = true;

  addMessage("Boss", cleanMessage, "boss-message");

  const input = $("messageInput");
  if (input) input.value = "";

  setStatus("AARU सोच रही है...");

  const buttons = $("chatForm")
    ? $("chatForm").querySelectorAll("button")
    : [];

  buttons.forEach(button => button.disabled = true);

  try {
    await processUserMessage(cleanMessage);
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
    buttons.forEach(button => button.disabled = false);
  }
}

if ($("chatForm")) {
  $("chatForm").addEventListener("submit", event => {
    event.preventDefault();
    sendMessage($("messageInput")?.value);
  });
}

/* GROQ AUDIO RECORDING */

function getAudioMimeType() {
  if (!window.MediaRecorder) return "";

  const types = [
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm"
  ];

  return types.find(type =>
    MediaRecorder.isTypeSupported(type)
  ) || "";
}

function stopSilenceMonitor() {
  if (silenceTimer) {
    clearInterval(silenceTimer);
    silenceTimer = null;
  }

  if (audioContext) {
    audioContext.close().catch(() => {});
    audioContext = null;
  }
}

function startSilenceMonitor(stream) {
  try {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return;

    audioContext = new AudioContextClass();

    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();

    analyser.fftSize = 512;
    source.connect(analyser);

    const data = new Uint8Array(analyser.fftSize);

    silenceTimer = setInterval(() => {
      if (!mediaRecorder || mediaRecorder.state !== "recording") {
        return;
      }

      analyser.getByteTimeDomainData(data);

      let sum = 0;

      for (let i = 0; i < data.length; i++) {
        const value = (data[i] - 128) / 128;
        sum += value * value;
      }

      const volume = Math.sqrt(sum / data.length);

      if (volume > 0.018) {
        lastSoundAt = Date.now();
      }

      const recordingTime = Date.now() - recordingStartedAt;
      const silenceTime = Date.now() - lastSoundAt;

      // बोलना बंद होने पर रिकॉर्डिंग रोकें
      if (
        recordingTime > 1800 &&
        silenceTime > 1400
      ) {
        stopRecording();
      }

      // एक recording अधिकतम 30 सेकंड
      if (recordingTime > 30000) {
        stopRecording();
      }

    }, 150);

  } catch (error) {
    console.warn("Silence detection unavailable:", error);
  }
}

async function startVoice() {
  if (!autoConversation && isListening) return;
  if (isSending || isSpeaking || mediaRecorder) return;

  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    setText(
      "voiceStatus",
      "इस browser में Audio Recording उपलब्ध नहीं है।"
    );
    return;
  }

  try {
    const mimeType = getAudioMimeType();

    if (!mimeType) {
      throw new Error("Audio format उपलब्ध नहीं है।");
    }

    setText("voiceStatus", "Microphone शुरू हो रहा है...");

    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    });

    audioChunks = [];
    discardRecording = false;

    mediaRecorder = new MediaRecorder(micStream, {
      mimeType
    });

    mediaRecorder.ondataavailable = event => {
      if (event.data && event.data.size > 0) {
        audioChunks.push(event.data);
      }
    };

    mediaRecorder.onstart = () => {
      isListening = true;
      recordingStartedAt = Date.now();
      lastSoundAt = Date.now();

      setText("voiceStatus", "AARU सुन रही है... बोलिए।");
      setStatus("AARU सुन रही है...");

      startSilenceMonitor(micStream);
    };

    mediaRecorder.onerror = event => {
      console.error("Recorder error:", event);
      setText("voiceStatus", "Recording में समस्या हुई।");
    };

    mediaRecorder.onstop = async () => {
      isListening = false;

      stopSilenceMonitor();

      const blob = new Blob(audioChunks, {
        type: mimeType
      });

      audioChunks = [];

      if (micStream) {
        micStream.getTracks().forEach(track => track.stop());
        micStream = null;
      }

      mediaRecorder = null;

      if (discardRecording) {
        discardRecording = false;
        return;
      }

      if (blob.size < 1500) {
        setText("voiceStatus", "आवाज़ नहीं मिली। फिर बोलिए।");

        if (autoConversation) {
          setTimeout(startVoice, 900);
        }
        return;
      }

      await sendAudioToGroq(blob, mimeType);
    };

    mediaRecorder.start(250);

  } catch (error) {
    console.error("Microphone error:", error);

    setText(
      "voiceStatus",
      error.message || "Microphone permission नहीं मिली।"
    );

    setStatus("Microphone शुरू नहीं हुआ।");
    isListening = false;
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
  }
}

async function sendAudioToGroq(blob, mimeType) {
  if (isSending) return;

  isSending = true;

  setText("voiceStatus", "AARU आपकी आवाज़ समझ रही है...");
  setStatus("Groq Whisper आवाज़ को टेक्स्ट में बदल रहा है...");

  try {
    const form = new FormData();

    const extension = mimeType.includes("mp4")
      ? "mp4"
      : "webm";

    form.append(
      "audio",
      blob,
      `aaru-recording.${extension}`
    );

    const response = await fetch(AARU_BRAIN_URL, {
      method: "POST",
      body: form
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("AARU Brain से सही जवाब नहीं मिला।");
    }

    if (!response.ok || !data.success) {
      throw new Error(data.error || "Groq Voice Error");
    }

    const transcript = String(data.transcript || "").trim();

    if (!transcript) {
      throw new Error("आवाज़ समझ नहीं आई।");
    }

    addMessage("Boss", transcript, "boss-message");
    setText("voiceStatus", `आपने कहा: ${transcript}`);

    const reply = String(data.reply || "").trim();

    if (!reply) {
      throw new Error("AARU का जवाब खाली है।");
    }

    addMessage("AARU", reply, "aaru-message");
    speak(reply);

    setStatus("AARU ने जवाब दे दिया।");

  } catch (error) {
    console.error("Groq Voice Error:", error);

    addMessage(
      "AARU",
      `Voice में समस्या: ${error.message}`,
      "aaru-message"
    );

    setText("voiceStatus", error.message || "Voice Error");

    if (autoConversation) {
      setTimeout(startVoice, 1800);
    }

  } finally {
    isSending = false;
  }
}

/* START / STOP VOICE */

function enableVoiceConversation() {
  autoConversation = true;

  if ("speechSynthesis" in window) {
    const synth = window.speechSynthesis;
    synth.cancel();

    const unlock = new SpeechSynthesisUtterance(" ");
    unlock.volume = 0;

    synth.speak(unlock);
    synth.resume();
  }

  startVoice();
}

function stopVoice() {
  autoConversation = false;

  stopSpeaking();

  if (mediaRecorder && mediaRecorder.state === "recording") {
    stopRecording();
  } else {
    isListening = false;

    if (micStream) {
      micStream.getTracks().forEach(track => track.stop());
      micStream = null;
    }

    stopSilenceMonitor();
  }

  setText("voiceStatus", "Voice बंद है।");
  setStatus("AARU Voice बंद है।");
}

if ($("startVoice")) {
  $("startVoice").addEventListener("click", enableVoiceConversation);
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

    setText("cameraStatus", "Live Camera चालू है।");
    setStatus("Camera चालू है। Vision अभी उपलब्ध नहीं है।");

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
}

if ($("startCamera")) {
  $("startCamera").addEventListener("click", startCamera);
}

if ($("stopCamera")) {
  $("stopCamera").addEventListener("click", stopCamera);
}

/* PHOTO CAPTURE */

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

  const cameraSection =
    preview.closest(".panel") || preview.parentElement;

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
  autoConversation = false;

  stopCamera();
  stopSpeaking();
  stopSilenceMonitor();

  if (mediaRecorder && mediaRecorder.state === "recording") {
    discardRecording = true;
    mediaRecorder.stop();
  }

  if (micStream) {
    micStream.getTracks().forEach(track => track.stop());
    micStream = null;
  }
});
