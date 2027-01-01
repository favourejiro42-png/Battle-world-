/**
 * Shared AI client for every protected AI endpoint: Groq first, Gemini as the backup.
 * The GROQ_API_KEY and GEMINI_API_KEY live only in Vercel environment variables.
 */

export async function callGroq(systemPrompt, userPayload, options = {}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey && !process.env.GEMINI_API_KEY) {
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

  const messages = [
    { role: "system", content: systemPrompt + " Write all text in plain, simple English sentences. Never use markdown, headings, asterisks, tables or decorative symbols. Call fighters by their names in story text. In winner and verdict fields, use exactly the values requested, such as A or B." },
    { role: "user", content: serialized },
  ];
  const providers = [];
  if (apiKey) providers.push({ name: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", key: apiKey,
    body: { model, temperature, max_completion_tokens: maxTokens } });
  if (process.env.GEMINI_API_KEY) {
    // Two free-tier models, so one being full does not stop the fight.
    for (const name of [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.5-flash-lite"]) {
      providers.push({ name: `Gemini ${name}`, url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        key: process.env.GEMINI_API_KEY, body: { model: name, max_tokens: Math.max(maxTokens, 8192) } });
    }
  }

  const deadline = Date.now() + (options.timeoutMs ?? 55000);
  let failure, backup;
  for (const provider of providers) {
    const left = deadline - Date.now();
    if (left < 5000) break;
    try {
      return await ask(provider, messages, left);
    } catch (err) {
      // The provider's own text can name the account, so it goes to the logs only.
      console.error(`${provider.name} failed:`, err.status, err.detail || err.message);
      // Keep the first reason: it is the main provider's.
      failure ??= err;
      if (provider.name.startsWith("Gemini")) backup ??= err.status || err.name;
    }
  }
  const status = failure?.status || 502;
  const err = new Error(status !== 429 ? "The arena judge could not finish that. Please try again." :
    /per day|\((RPD|TPD)\)/i.test(failure.detail || "") ? "The arena judge has reached today's limit. Please try again later." :
    "The arena is busy right now. Wait a minute and try again.");
  // A short code shows whether the backup ran, without exposing account details.
  err.message += !process.env.GEMINI_API_KEY ? " (Backup: no key found)" : ` (Backup: ${backup || "no time left"})`;
  // A rejected AI key must not look like the player's own sign-in failing.
  err.status = status === 401 || status === 403 ? 502 : status;
  throw err;
}

async function ask(provider, messages, timeoutMs) {
  const upstream = await fetch(provider.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${provider.key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({ ...provider.body, reasoning_effort: "low", response_format: { type: "json_object" }, messages }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const error = Array.isArray(data) ? data[0]?.error : data?.error;
    throw Object.assign(new Error("Provider error"), { status: upstream.status, detail: String(error?.message || "") });
  }
  const content = String(data?.choices?.[0]?.message?.content || "").replace(/^\s*```(json)?|```\s*$/g, "");
  // An empty or broken answer throws here, so the next provider gets a turn.
  return JSON.parse(content);
}
