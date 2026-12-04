
export default {
  async fetch(request, env) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json; charset=utf-8"
        }
      });

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method === "GET") {
      return new Response("AARU AI Brain is Online!", {
        headers: corsHeaders
      });
    }

    if (request.method !== "POST") {
      return json({ success: false, error: "Method not allowed" }, 405);
    }

    try {
      if (!env.AI || !env.DB) {
        throw new Error("AI or D1 Database binding is missing.");
      }

      // Create AARU's tables if they do not exist.
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS aaru_memories_v2 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          memory TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `).run();

      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS aaru_conversations_v2 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_message TEXT NOT NULL,
          assistant_reply TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `).run();

      const body = await request.json();
      const message = String(body.message || "").trim();

      if (!message) {
        return json({ success: false, error: "Message is required" }, 400);
      }

      if (message.length > 10000) {
        return json({ success: false, error: "Message is too long" }, 400);
      }

      // Detect an explicit request to remember something.
      const rememberPattern =
        /(?:yaad rakhna|yaad rakh|yaad kar lena|remember this|remember that|please remember|save this)/i;

      const rememberMatch = message.match(rememberPattern);

      if (rememberMatch) {
        const memoryText = message
          .slice(rememberMatch.index + rememberMatch[0].length)
          .replace(/^[\s:,-]+/, "")
          .trim();

        if (memoryText.length >= 2) {
          await env.DB.prepare(
            "INSERT INTO aaru_memories_v2 (memory) VALUES (?)"
          ).bind(memoryText.slice(0, 2000)).run();
        }
      }

      // Load saved memories.
      const memoryResult = await env.DB.prepare(`
        SELECT memory FROM aaru_memories_v2
        ORDER BY id DESC LIMIT 20
      `).all();

      const memories = (memoryResult.results || [])
        .map(item => item.memory)
        .reverse();

      // Load recent conversations.
      const conversationResult = await env.DB.prepare(`
        SELECT user_message, assistant_reply
        FROM aaru_conversations_v2
        ORDER BY id DESC LIMIT 12
      `).all();

      const history = (conversationResult.results || [])
        .reverse();

      const systemPrompt = `
You are AARU AI ULTRA, a helpful, friendly and intelligent AI assistant.

Language:
- Understand and respond naturally in Hindi, Hinglish and English.
- Usually reply in the language the user uses.
- Keep answers clear and useful.

Personality:
- Be respectful and friendly.
- Address the user as Boss when natural.
- Never pretend to be a human.
- Never claim to see a camera or image unless image input is actually provided.

Long-term memories:
${memories.length
  ? memories.map((m, i) => `${i + 1}. ${m}`).join("\n")
  : "No saved memories yet."}

Use these memories only when relevant. Do not invent personal details.

The recent conversation history is also provided separately.
`;

      const messages = [
        { role: "system", content: systemPrompt }
      ];

      for (const item of history) {
        messages.push({
          role: "user",
          content: item.user_message
        });

        messages.push({
          role: "assistant",
          content: item.assistant_reply
        });
      }

      messages.push({
        role: "user",
        content: message
      });

      const result = await env.AI.run(
        "@cf/google/gemma-4-26b-a4b-it",
        { messages }
      );

      const reply =
        result.response ??
        result.choices?.[0]?.message?.content ??
        result.output_text;

      if (!reply) {
        throw new Error("AI returned an empty response.");
      }

      const finalReply = String(reply);

      // Save this conversation in D1.
      await env.DB.prepare(`
        INSERT INTO aaru_conversations_v2
        (user_message, assistant_reply)
        VALUES (?, ?)
      `).bind(
        message,
        finalReply
      ).run();

      return json({
        success: true,
        reply: finalReply,
        memorySaved: Boolean(rememberMatch)
      });

    } catch (error) {
      console.error("AARU Worker Error:", error);

      return json({
        success: false,
        error: error.message || "Internal server error"
      }, 500);
    }
  }
};
