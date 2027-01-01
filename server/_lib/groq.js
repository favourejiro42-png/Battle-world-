/**
 * Shared Groq client used by every protected AI endpoint.
 * The GROQ_API_KEY lives only in Vercel environment variables.
 */

export async function callGroq(systemPrompt, userPayload, options = {}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    const err = new Error("GROQ_API_KEY is not configured on the server.");
    err.status = 500;
    throw err;
  }

  const maxTokens = options.maxTokens ?? 3500;
  const temperature = options.temperature ?? 0.2;
  const model = options.model ?? process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";

  let serialized;
  try {
    serialized = typeof userPayload === "string" ? userPayload : JSON.stringify(userPayload);
  } catch (err) {
    const e = new Error("Request payload could not be serialised.");
    e.status = 400;
    throw e;
  }

  if (serialized.length > 30000) {
    const err = new Error("Submitted material is too large (30,000 character limit). Shorten it and retry.");
    err.status = 413;
    throw err;
  }

  let upstream;
  try {
    upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? 55000),
      body: JSON.stringify({
        model,
        temperature,
        max_completion_tokens: maxTokens,
        reasoning_effort: "low",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt + " Write all text in plain, simple English sentences. Never use markdown, headings, asterisks, tables or decorative symbols. Call fighters by their names." },
          { role: "user", content: serialized },
        ],
      }),
    });
  } catch (err) {
    const e = new Error("The AI provider timed out. Please try again.");
    e.status = 504;
    throw e;
  }

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    // The provider's own text names the account, so it goes to the logs only.
    console.error("Groq error:", upstream.status, data?.error?.message);
    const detail = String(data?.error?.message || "");
    const err = new Error(upstream.status !== 429 ? "The arena judge could not finish that. Please try again." :
      /per day|\((RPD|TPD)\)/i.test(detail) ? "The arena judge has reached today's limit. Please try again later." :
      "The arena is busy right now. Wait a minute and try again.");
    err.status = upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502;
    throw err;
  }

  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    const err = new Error("The AI provider returned an empty response. Please try again.");
    err.status = 502;
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    const e = new Error("The AI response could not be parsed. Please try again.");
    e.status = 502;
    throw e;
  }
  return parsed;
}
