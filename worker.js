
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const TEXT_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json"
    }
  });
}

function getReply(result) {
  return (
    result?.response ||
    result?.result?.response ||
    result?.description ||
    result?.result ||
    "Mujhe jawab nahi mil paya. Dobara puchho."
  );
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
      return new Response(null, {
        headers: CORS_HEADERS
      });
    }

    if (request.method === "GET") {
      return json({
        success: true,
        message: "AARU AI Brain with Memory and Vision is Online"
      });
    }

    if (request.method !== "POST") {
      return json({ success: false, error: "Method not allowed" }, 405);
    }

    try {
      if (!env.AI || !env.DB) {
        throw new Error("AI or D1 binding missing");
      }

      await setupDatabase(env.DB);

      const body = await request.json();
      const message = String(body.message || "").trim();
      const image = body.image || null;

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

      if (image && (
        typeof image !== "string" ||
        !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(image) ||
        image.length > 2000000
      )) {
        return json({
          success: false,
          error: "Invalid image or image too large"
        }, 400);
      }

      // Save a memory when the user asks AARU to remember it.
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
Be honest. Never pretend to see an image when no image was provided.
Use the saved memories when relevant.

Saved memories:
${memories.join("\n") || "No saved memories yet."}

When an image is provided, carefully inspect it and answer the user's question
based only on what is visible. If something is unclear, say so.
Do not claim certainty about a person's identity from their appearance.
`;

      let result;

      if (image) {
        // Vision request: image is supplied as a data URL.
        const messages = [
          { role: "system", content: systemPrompt },
          ...history.flatMap(item => [
            { role: "user", content: item.user_message },
            { role: "assistant", content: item.assistant_reply }
          ]),
          {
            role: "user",
            content: [
              { type: "text", text: message },
              {
                type: "image_url",
                image_url: { url: image }
              }
            ]
          }
        ];

        result = await env.AI.run(VISION_MODEL, {
          messages,
          max_tokens: 500
        });
      } else {
        const messages = [
          { role: "system", content: systemPrompt },
          ...history.flatMap(item => [
            { role: "user", content: item.user_message },
            { role: "assistant", content: item.assistant_reply }
          ]),
          { role: "user", content: message }
        ];

        result = await env.AI.run(TEXT_MODEL, {
          messages,
          max_tokens: 500
        });
      }

      const reply = String(getReply(result));

      await env.DB.prepare(
        `INSERT INTO aaru_conversations_v2
         (user_message, assistant_reply) VALUES (?, ?)`
      ).bind(
        image ? `[Live Vision] ${message}` : message,
        reply
      ).run();

      return json({
        success: true,
        reply,
        memorySaved,
        visionUsed: Boolean(image)
      });

    } catch (error) {
      return json({
        success: false,
        error: error?.message || "AARU server error"
      }, 500);
    }
  }
};
