
"use strict";

const $ = (id) => document.getElementById(id);

let cameraStream = null;
let recognition = null;
let availableVoices = [];
let gotSpeechResult = false;

function setStatus(message) {
  $("assistantStatus").textContent = message;
}

// Load voices
function loadVoices() {
  if (!("speechSynthesis" in window)) return;
  availableVoices = window.speechSynthesis.getVoices();
}

if ("speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

// Detect language
function detectLanguage(message) {
  if (/[\u0900-\u097F]/.test(message)) return "hi-IN";

  const hindiWords =
    /\b(hello|namaste|kaise|ho|hai|hain|kya|mera|meri|naam|accha|theek|dhanyavaad|shukriya|batao|suno|mujhe|aap|tum|kar|raha|rahi)\b/i;

  return hindiWords.test(message) ? "hi-IN" : "en-IN";
}

// Select voice
function selectVoice(language) {
  const voices = availableVoices.length
    ? availableVoices
    : window.speechSynthesis.getVoices();

  const prefix = language.toLowerCase().split("-")[0];

  const matching = voices.filter(voice =>
    voice.lang.toLowerCase().startsWith(prefix)
  );

  if (!matching.length) return null;

  const female = matching.find(voice =>
    /female|woman|zira|samantha|heera|google.*female/i.test(voice.name)
  );

  const indian = matching.find(voice =>
    /india|indian|heera/i.test(voice.name)
  );

  return female || indian || matching[0];
}

// AARU speaks
// AARU speaks - improved iPhone Safari support
function speak(message) {
  if (!("speechSynthesis" in window)) {
    setStatus("Speech is not supported in this browser.");
    return;
  }

  const synth = window.speechSynthesis;

  synth.cancel();

  const utterance = new SpeechSynthesisUtterance(message);
  const language = detectLanguage(message);

  utterance.lang = language;
  utterance.rate = 0.9;
  utterance.pitch = 1.05;
  utterance.volume = 1;

  const voice = selectVoice(language);
  if (voice) {
    utterance.voice = voice;
  }

  utterance.onstart = () => {
    setStatus("AARU बोल रही है, Boss!");
  };

  utterance.onend = () => {
    setStatus("AARU तैयार है, Boss!");
  };

  utterance.onerror = (event) => {
    setStatus("Voice Error: " + event.error);
  };

  setTimeout(() => {
    synth.speak(utterance);
  }, 250);
}

// Add chat message
function addMessage(sender, message, className) {
  const p = document.createElement("p");
  p.className = `message ${className}`;
  p.textContent = `${sender}: ${message}`;

  $("chatMessages").appendChild(p);
  $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
}

// Demo replies
function basicReply(message) {
  const value = message.toLowerCase();
  const hindi = detectLanguage(message) === "hi-IN";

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
// Chat - Connected to AARU AI Brain
$("chatForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const message = $("messageInput").value.trim();
  if (!message) return;

  addMessage("Boss", message, "boss-message");
  $("messageInput").value = "";
  setStatus("AARU सोच रही है, Boss...");

  try {
    const response = await fetch(AARU_BRAIN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ message })
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || "AI response failed");
    }

    const reply = data.reply;
    addMessage("AARU", reply, "aaru-message");
    speak(reply);

  } catch (error) {
    console.error("AARU AI Error:", error);
    const reply = "Boss, AI Brain से कनेक्शन नहीं हो पाया। कृपया दोबारा कोशिश करें।";
    addMessage("AARU", reply, "aaru-message");
    setStatus("AARU Brain Connection Error");
  }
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
    $("cameraStatus").textContent =
      "Camera is on. Press Stop camera when finished.";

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

// Voice Recognition
const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();

recognition.lang = "en-IN";
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
  gotSpeechResult = false;
  $("voiceStatus").textContent =
    "AARU सुन रही है... अब बोलिए Boss!";
};

recognition.onaudiostart = () => {
  $("voiceStatus").textContent = "Microphone audio started...";
};

recognition.onspeechstart = () => {
  $("voiceStatus").textContent = "AARU ने आपकी आवाज़ पकड़ ली!";
};

recognition.onspeechend = () => {
  $("voiceStatus").textContent = "आवाज़ खत्म हुई, पहचान रही है...";
};

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript.trim();

    if (!transcript) return;

    gotSpeechResult = true;
    $("voiceStatus").textContent = "आपकी आवाज़ पहचान ली गई!";

    $("messageInput").value = transcript;
    $("chatForm").requestSubmit();
  };

  recognition.onnomatch = () => {
    $("voiceStatus").textContent =
      "आवाज़ मिली, लेकिन शब्द समझ नहीं आए। दोबारा बोलिए।";
  };

  recognition.onerror = (event) => {
    const errors = {
      "not-allowed": "Microphone permission नहीं मिली।",
      "service-not-allowed": "Speech Recognition service उपलब्ध नहीं है।",
      "no-speech": "कोई आवाज़ नहीं मिली। फिर से कोशिश करें।",
      "network": "Voice Recognition के लिए नेटवर्क समस्या है।",
      "audio-capture": "Microphone से आवाज़ नहीं मिल रही।",
      "language-not-supported": "यह भाषा उपलब्ध नहीं है।",
      "aborted": "Voice Recognition रोक दिया गया।"
    };

    $("voiceStatus").textContent =
      errors[event.error] || `Voice Error: ${event.error}`;
  };

  recognition.onend = () => {
    if (!gotSpeechResult) {
      $("voiceStatus").textContent +=
        " फिर से Start Voice दबाएँ।";
    }
  };
}

// Start Voice
$("startVoice").addEventListener("click", () => {
  if (!recognition) {
    $("voiceStatus").textContent =
      "इस browser में Speech Recognition उपलब्ध नहीं है।";
    return;
  }

  try {
    recognition.start();
  } catch (error) {
    $("voiceStatus").textContent =
      "Voice शुरू नहीं हुई। थोड़ी देर बाद दोबारा कोशिश करें।";
  }
});

// Stop Voice
$("stopVoice").addEventListener("click", () => {
  if (recognition) recognition.stop();

  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }

  $("voiceStatus").textContent = "Voice stopped.";
});

setStatus("नमस्ते Boss! AARU का local demo तैयार है।");
$("testVoice").onclick = function () {
  window.speechSynthesis.cancel();

  const msg = new SpeechSynthesisUtterance(
    "नमस्ते Boss! AARU बोल रही है।"
  );

  msg.lang = "hi-IN";
  msg.rate = 0.9;
  msg.pitch = 1;
  msg.volume = 1;

  window.speechSynthesis.speak(msg);

  setStatus("AARU बोल रही है, Boss!");
};
// AARU AI BRAIN CONNECTION
const AARU_BRAIN_URL = "https://aaru-ai-brain.radhayt075-23d.workers.dev";
