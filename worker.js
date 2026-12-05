
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const GROQ_MODEL = "whisper-large-v3-turbo";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json"
    }
  });
}

function extractReply(result) {
  if (typeof result === "string") return result;
  if (typeof result?.response === "string") return result.response;
  if (typeof result?.result?.response === "string") return result.result.response;
  if (typeof result?.text === "string") return result.text;
  if (typeof result?.output_text === "string") return result.output_text;
  if (typeof result?.choices?.[0]?.message?.content === "string") {
    return result.choices[0].message.content;
  }
  if (typeof result?.result === "string") return result.result;
  return "";
}

async function setupDatabase(DB) {
  await DB.prepare(`
    CREATE TABLE IF NOT EXISTS aaru_memories_v2 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      memory TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `).run();

  await DB.prepare(`
    CREATE TABLE IF NOT EXISTS aaru_conversations_v2 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_message TEXT NOT NULL,
      assistant_reply TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
}

async function transcribeAudio(audio, env) {
  if (!env.GROQ_API_KEY) {
    throw new Error("Groq API Key उपलब्ध नहीं है।");
  }

  if (!audio || !audio.size) {
    throw new Error("Audio file खाली है।");
  }

  if (audio.size > 24 * 1024 * 1024) {
    throw new Error("Audio file 24 MB से बड़ी है।");
  }

  const form = new FormData();
  form.append("file", audio, audio.name || "aaru-audio.webm");
  form.append("model", GROQ_MODEL);
  form.append("response_format", "json");

  const response = await fetch(
    "https://api.groq.com/openai/v1/audio/transcriptions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GROQ_API_KEY}`
      },
      body: form
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result?.error?.message || "Groq transcription failed"
    );
  }

  const transcript = String(result.text || "").trim();

  if (!transcript) {
    throw new Error("आवाज़ से कोई शब्द समझ नहीं आया।");
  }

  return transcript;
}

async function generateAaruSpeech(text, env) {
  if (!env.GEMINI_API_KEY) {
    throw new Error("Gemini API Key उपलब्ध नहीं है।");
  }

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: String(text).slice(0, 3000) }]
        }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: "Kore"
              }
            }
          }
        }
      })
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result?.error?.message || "Gemini Voice Error");
  }

  const data = result?.candidates?.[0]?.content?.parts?.find(
    p => p.inlineData?.data
  )?.inlineData?.data;

  if (!data) {
    throw new Error("Gemini Audio नहीं मिला।");
  }

  return Uint8Array.from(atob(data), c => c.charCodeAt(0));
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    if (new URL(request.url).pathname === "/speak") {
      if (request.method !== "POST") {
        return json({ success: false, error: "Method not allowed" }, 405);
      }

      try {
        const body = await request.json();
        const speechText = String(body.text || "").trim();

        if (!speechText) {
          return json({ success: false, error: "Text is required" }, 400);
        }

        const pcm = await generateAaruSpeech(speechText, env);

        // Gemini PCM audio को WAV format में बदलना
        const header = new ArrayBuffer(44);
        const view = new DataView(header);
        const encoder = new TextEncoder();

        new Uint8Array(header).set(encoder.encode("RIFF"), 0);
        view.setUint32(4, 36 + pcm.length, true);
        new Uint8Array(header).set(encoder.encode("WAVE"), 8);
        new Uint8Array(header).set(encoder.encode("fmt "), 12);
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, 24000, true);
        view.setUint32(28, 48000, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        new Uint8Array(header).set(encoder.encode("data"), 36);
        view.setUint32(40, pcm.length, true);

        const wav = new Uint8Array(44 + pcm.length);
        wav.set(new Uint8Array(header), 0);
        wav.set(pcm, 44);

        return new Response(wav, {
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "audio/wav",
            "Cache-Control": "no-store"
          }
        });

      } catch (error) {
        console.error("AARU SPEAK ERROR:", error?.message, error?.stack);
        return json({
          success: false,
          error: error?.message || "Speech generation failed"
        }, 500);
      }
    }

    if (request.method === "GET") {
      return json({
        success: true,
        message: "AARU AI Brain with Groq Voice is Online"
      });
    }

    if (request.method !== "POST") {
      return json({ success: false, error: "Method not allowed" }, 405);
    }

    try {
      if (!env.AI || !env.DB) {
        throw new Error("AI या DB binding उपलब्ध नहीं है।");
      }

      const contentType = request.headers.get("content-type") || "";
      let message = "";
      let transcript = "";

      if (contentType.includes("multipart/form-data")) {
        const form = await request.formData();
        const audio = form.get("audio");

        if (!(audio instanceof File)) {
          return json({
            success: false,
            error: "Audio file नहीं मिली।"
          }, 400);
        }

        transcript = await transcribeAudio(audio, env);
        message = transcript;
      } else {
        const body = await request.json();
        message = String(body.message || "").trim();

        if (body.image) {
          return json({
            success: false,
            error: "Camera Vision अभी अस्थायी रूप से बंद है।"
          }, 400);
        }
      }

      if (!message) {
        return json({
          success: false,
          error: "Message is required"
        }, 400);
      }

      if (message.length > 10000) {
        return json({
          success: false,
          error: "Message is too long"
        }, 400);
      }

      await setupDatabase(env.DB);

      const rememberPattern =
        /(?:yaad rakhna|yaad rakh|yaad kar lena|remember this|remember that|please remember|save this)/i;

      const rememberMatch = message.match(rememberPattern);
      let memorySaved = false;

      if (rememberMatch) {
        const memoryText = message
          .slice(rememberMatch.index + rememberMatch[0].length)
          .replace(/^[\s:,-]+/, "")
          .trim();

        if (memoryText.length >= 2) {
          await env.DB.prepare(
            "INSERT INTO aaru_memories_v2 (memory) VALUES (?)"
          ).bind(memoryText).run();

          memorySaved = true;
        }
      }

      const memoryRows = await env.DB.prepare(
        "SELECT memory FROM aaru_memories_v2 ORDER BY id DESC LIMIT 20"
      ).all();

      const memories = (memoryRows.results || [])
        .map(row => row.memory)
        .reverse();

      const historyRows = await env.DB.prepare(
        `SELECT user_message, assistant_reply
         FROM aaru_conversations_v2
         ORDER BY id DESC LIMIT 12`
      ).all();

      const history = (historyRows.results || []).reverse();

      const systemPrompt = `
You are AARU, a friendly, intelligent and respectful AI assistant.
Speak naturally in the language the user uses, including Hindi and Hinglish.
Give useful, clear and accurate answers.
Keep simple answers short.
Be honest when you do not know something.
Use saved memories when relevant.

Saved memories:
${memories.join("\n") || "No saved memories yet."}
`;

      const messages = [
        { role: "system", content: systemPrompt },
        ...history.flatMap(item => [
          { role: "user", content: item.user_message },
          { role: "assistant", content: item.assistant_reply }
        ]),
        { role: "user", content: message }
      ];

      const result = await env.AI.run(MODEL, {
        messages,
        max_tokens: 500
      });

      const reply = extractReply(result).trim();

      if (!reply) {
        throw new Error("AI ने जवाब नहीं दिया।");
      }

      await env.DB.prepare(
        `INSERT INTO aaru_conversations_v2
         (user_message, assistant_reply)
         VALUES (?, ?)`
      ).bind(message, reply).run();

      return json({
        success: true,
        transcript: transcript || null,
        reply,
        memorySaved,
        visionUsed: false
      });

    } catch (error) {
      console.error("AARU WORKER ERROR:", error);

      return json({
        success: false,
        error: error?.message || "AARU server error"
      }, 500);
    }
  }
};
