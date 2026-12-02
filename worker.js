export default {
  async fetch(request, env) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method !== "POST") {
      return new Response("AARU AI Brain is Online!", {
        headers: corsHeaders
      });
    }

    try {
      const body = await request.json();
      const message = body.message;

      if (!message) {
        throw new Error("Message is required");
      }

      const result = await env.AI.run(
        "@cf/google/gemma-4-26b-a4b-it",
        {
          messages: [
            {
              role: "system",
              content: "You are AARU AI ULTRA, a friendly, intelligent Hindi and English AI assistant. Address the user respectfully as Boss. Give helpful, clear and thoughtful answers."
            },
            {
              role: "user",
              content: message
            }
          ]
        }
      );

      return new Response(JSON.stringify({
        success: true,
        reply:
  result.response ??
  result.choices?.[0]?.message?.content ??
  result.output_text ??
  JSON.stringify(result)
      }), {
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });

    } catch (error) {
      return new Response(JSON.stringify({
        success: false,
        error: error.message
      }), {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
  }
};
