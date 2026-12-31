import { STAGES, affinities } from "../../royale-arenas.js";
import { requireUser, sendError } from "../_lib/auth.js";
import { enforceRateLimit } from "../_lib/ratelimit.js";
import { getDb, serverTimestamp } from "../_lib/admin.js";
import { callGroq } from "../_lib/groq.js";

/**
 * Fixed cinematic phase skeleton. The AI supplies narration text for each
 * phase; the server owns timestamps and the authoritative timeline so both
 * players render the exact same event order.
 */
const PHASES = [
  { key: "opening", title: "Opening Encounter", delaySeconds: 0 },
  { key: "assessment", title: "Initial Assessment", delaySeconds: 12 },
  { key: "first", title: "First Exchange", delaySeconds: 28 },
  { key: "tactics", title: "Tactical Developments", delaySeconds: 48 },
  { key: "abilities", title: "Ability Demonstrations", delaySeconds: 70 },
  { key: "turning", title: "Turning Point", delaySeconds: 94 },
  { key: "final", title: "Final Confrontation", delaySeconds: 120 },
  { key: "verdict", title: "Final Verdict & Aftermath", delaySeconds: 146 },
];

const CONDITION_RULE = " Treat every supplied condition as a binding rule and show how it changes the fight. Think through each fighter's win condition and best counter before deciding, and give each move a response. ";
const SYSTEM_PROMPT =
  "You are the Battle World referee AI for a synchronized two-player cinematic battle. " +
  "You receive two fictional character dossiers and battle conditions. Use ONLY supplied evidence; never invent feats, powers or statistics. " +
  "Return strict JSON with: " +
  '"verdict": one of "host", "guest", "draw", "inconclusive"; ' +
  '"verdictReason": one paragraph explaining the decisive evidence and counterarguments; ' +
  '"report": a full Markdown battle report (strengths, exchange analysis, weaknesses exploited, result justification); ' +
  '"scenes": an array of exactly 8 strings in this order: Opening Encounter, Initial Assessment, First Exchange, Tactical Developments, ' +
  "Ability Demonstrations, Turning Point, Final Confrontation, Final Verdict & Aftermath. " +
  "Each scene is 2–4 sentences of cinematic narration grounded in the dossier. The 8th scene must state the final verdict clearly. " +
  "If evidence is insufficient for a winner, return verdict \"inconclusive\" and say so in the scenes.";

function dossier(character) {
  return {
    name: character.name,
    universe: character.universe || "Unknown universe",
    origin: character.origin || "",
    role: character.role || "",
    biography: character.description || "",
    abilities: character.abilities || [],
    demonstratedFeats: character.feats || "",
    weaknesses: character.weaknesses || "",
    source: character.source || "",
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const user = await requireUser(req);
    await enforceRateLimit(user.uid, "battleStart");
    const db = getDb();

    const { roomId } = req.body || {};
    if (!roomId) return res.status(400).json({ error: "roomId is required." });

    const roomRef = db.collection("rooms").doc(roomId);
    const roomSnap = await roomRef.get();
    if (!roomSnap.exists) return res.status(404).json({ error: "Room not found." });
    const room = roomSnap.data();

    if (room.hostId !== user.uid) {
      return res.status(403).json({ error: "Only the room host can start the battle." });
    }
    if (room.battleId) {
      const existing = await db.collection("battles").doc(room.battleId).get();
      return res.status(200).json({ battleId: room.battleId, alreadyStarted: true, battle: existing.data() });
    }
    if (room.status !== "ready" || !room.hostCharacterId || !room.guestCharacterId) {
      return res.status(409).json({ error: "Both players must select a character and mark ready before starting." });
    }

    // Validate both characters server-side: existence, ownership, required data.
    const hostCharSnap = await db.collection("characters").doc(room.hostCharacterId).get();
    const guestCharSnap = await db.collection("characters").doc(room.guestCharacterId).get();
    if (!hostCharSnap.exists || !guestCharSnap.exists) {
      return res.status(404).json({ error: "One or both selected characters no longer exist." });
    }
    const hostChar = hostCharSnap.data();
    const guestChar = guestCharSnap.data();
    if (hostChar.ownerId !== room.hostId || guestChar.ownerId !== room.guestId) {
      return res.status(403).json({ error: "Character ownership could not be verified." });
    }
    if (!hostChar.name || !guestChar.name) {
      return res.status(400).json({ error: "Both characters need a name before battle." });
    }

    const conditions = room.settings || { arena: "Cosmic Arena" };

    const spot = Math.max(0, STAGES.findIndex((x) => x.name === conditions.arena));
    const effect = (c) => ["weakened by this arena", "none", "boosted by this arena"][affinities(c)[spot] + 1];
    const arenaEffects = { host: effect(hostChar), guest: effect(guestChar), rule: "Weigh these arena effects and describe how the arena changes the fight." };

    // Authoritative generation: one AI call, one timeline.
    const ai = await callGroq(
      SYSTEM_PROMPT + CONDITION_RULE,
      {
        conditions: { ...conditions, arenaEffects },
        host: dossier(hostChar),
        guest: dossier(guestChar),
        phaseOrder: PHASES.map((p) => p.title),
      },
      { maxTokens: 4000, timeoutMs: 55000 }
    );

    const scenes = Array.isArray(ai.scenes) ? ai.scenes.filter((s) => typeof s === "string") : [];
    const verdict = ["host", "guest", "draw", "inconclusive"].includes(ai.verdict)
      ? ai.verdict
      : "inconclusive";

    const events = PHASES.map((phase, index) => ({
      index,
      phase: phase.title,
      delaySeconds: phase.delaySeconds,
      text:
        scenes[index] ||
        (index === PHASES.length - 1
          ? `Final verdict: ${verdict.replace("_", " ")}. ${ai.verdictReason || "Evidence was insufficient for a decisive outcome."}`
          : "The referee is assessing this exchange."),
    }));

    const battleRef = db.collection("battles").doc();
    await db.runTransaction(async (t) => {
      const freshRoom = await t.get(roomRef);
      if (!freshRoom.exists) throw Object.assign(new Error("Room no longer exists."), { status: 404 });
      const data = freshRoom.data();
      if (data.battleId) throw Object.assign(new Error("Battle already started for this room."), { status: 409 });

      t.set(battleRef, {
        roomId,
        status: "active",
        host: {
          uid: room.hostId,
          name: room.hostName || "Host",
          characterId: room.hostCharacterId,
          character: dossier(hostChar),
        },
        guest: {
          uid: room.guestId,
          name: room.guestName || "Guest",
          characterId: room.guestCharacterId,
          character: dossier(guestChar),
        },
        conditions,
        startedAt: serverTimestamp(),
        events,
        verdict,
        verdictReason: ai.verdictReason || "",
        report: typeof ai.report === "string" ? ai.report : "",
        finalizedAt: null,
        createdAt: serverTimestamp(),
      });

      t.update(roomRef, {
        status: "battle_active",
        battleId: battleRef.id,
        updatedAt: serverTimestamp(),
      });
    });

    const battle = await battleRef.get();
    return res.status(201).json({ battleId: battleRef.id, battle: battle.data() });
  } catch (err) {
    return sendError(res, err, 500);
  }
}
