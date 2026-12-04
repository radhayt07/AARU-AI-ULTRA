
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const MODEL = "@cf/google/gemma-4-26b-a4b-it";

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

  if (typeof result?.response === "string") {
    return result.response;
  }

  if (typeof result?.result?.response === "string") {
    return result.result.response;
  }

  if (typeof result?.text === "string") {
    return result.text;
  }

  if (typeof result?.output_text === "string") {
    return result.output_text;
  }

  if (typeof result?.choices?.[0]?.message?.content === "string") {
    return result.choices[0].message.content;
  }

  if (typeof result?.result === "string") {
    return result.result;
  }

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

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    if (request.method === "GET") {
      return json({
        success: true,
        message: "AARU AI Brain is Online"
      });
    }

    if (request.method !== "POST") {
      return json({
        success: false,
        error: "Method not allowed"
      }, 405);
    }

    try {
      if (!env.AI || !env.DB) {
        throw new Error("AI या DB binding उपलब्ध नहीं है।");
      }

      const body = await request.json();
      const message = String(body.message || "").trim();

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

      // इस टेस्ट में कैमरा इमेज अस्थायी रूप से बंद है।
      if (body.image) {
        return json({
          success: false,
          error: "पहले कैमरा बंद करके टेक्स्ट AI टेस्ट करें।"
        }, 400);
      }

      await setupDatabase(env.DB);

      // Memory save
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

      // Load saved memories
      const memoryRows = await env.DB.prepare(
        "SELECT memory FROM aaru_memories_v2 ORDER BY id DESC LIMIT 20"
      ).all();

      const memories = (memoryRows.results || [])
        .map(row => row.memory)
        .reverse();

      // Load recent conversation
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
Never pretend to see an image when none was provided.
Use saved memories when relevant.

Saved memories:
${memories.join("\n") || "No saved memories yet."}
`;

      const messages = [
        {
          role: "system",
          content: systemPrompt
        },
        ...history.flatMap(item => [
          {
            role: "user",
            content: item.user_message
          },
          {
            role: "assistant",
            content: item.assistant_reply
          }
        ]),
        {
          role: "user",
          content: message
        }
      ];

      // AI request
      const result = await env.AI.run(MODEL, {
        messages,
        max_tokens: 500
      });

      const reply = extractReply(result).trim();

      if (!reply) {
        const returnedFields =
          result && typeof result === "object"
            ? Object.keys(result).join(", ")
            : typeof result;

        throw new Error(
          "AI ने जवाब नहीं दिया। Returned fields: " +
          (returnedFields || "none")
        );
      }

      // Save conversation
      await env.DB.prepare(
        `INSERT INTO aaru_conversations_v2
         (user_message, assistant_reply)
         VALUES (?, ?)`
      ).bind(message, reply).run();

      return json({
        success: true,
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
