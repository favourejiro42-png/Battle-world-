import { requireUser, sendError } from "../_lib/auth.js";
import { enforceRateLimit } from "../_lib/ratelimit.js";
import { callGroq } from "../_lib/groq.js";

/**
 * Protected Groq AI endpoint.
 * Body: { task: "character" | "battle" | "extract", payload: object }
 * Requires a valid Firebase ID token and enforces the per-user AI rate limit.
 */

const INSTRUCTIONS = {
  character:
    "Analyze this fictional character dossier using ONLY the supplied information. Return strict JSON: " +
    '{ "verdict": "", "report": "Markdown report", "strengths": [], "weaknesses": [], "confirmedFacts": [], ' +
    '"interpretations": [], "unsupportedClaims": [], "unknowns": [] }. ' +
    "Separate confirmed facts, explicit claims, reasonable interpretations, unsupported claims and genuine unknowns. " +
    "Never invent abilities, feats, or statistics. Explicitly state what cannot be concluded.",
  battle:
    "Compare the two fictional characters fairly under the supplied conditions using ONLY supplied dossiers. " +
    "Return strict JSON: { \"verdict\": \"Character A wins\" | \"Character B wins\" | \"Draw\" | \"Inconclusive\", " +
    "\"report\": \"Markdown report\", \"reasoning\": [], \"uncertainties\": [] }. " +
    "Evaluate demonstrated feats, abilities, limitations, speed, durability, strategy, experience and adaptability. " +
    "Do not assume missing data; popularity and reputation statements are not evidence. Identify assumptions and uncertainty.",
  extract:
    "Read the supplied source text and extract character intelligence. Return strict JSON: " +
    '{ "summary": "", "universes": [], "characters": [ { "name": "", "universe": "", "origin": "", "role": "", ' +
    '"description": "", "abilities": [], "feats": "", "weaknesses": "", "limitations": "", ' +
    '"transformations": [], "combatExperience": "", "storyNotes": "", "confidence": "confirmed" | "interpreted" | "unknown" } ], ' +
    '"unknowns": [] }. ' +
    "Only record facts present in the text. If an attribute is absent, leave it empty rather than guessing. " +
    "Mark anything inferred rather than explicitly stated as confidence 'interpreted'. Mark clearly missing areas in unknowns. " +
    "This output is a DRAFT for human review before anything is saved as an established fact."
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const user = await requireUser(req);
    await enforceRateLimit(user.uid, "ai");

    const { task, payload } = req.body || {};
    if (!INSTRUCTIONS[task]) {
      return res.status(400).json({ error: "Unknown AI task." });
    }

    const result = await callGroq(INSTRUCTIONS[task], payload, { maxTokens: task === "extract" ? 2600 : 2200 });
    if (typeof result.report !== "string") {
      result.report = JSON.stringify(result, null, 2);
    }
    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, err, 500);
  }
}
