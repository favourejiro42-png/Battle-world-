import groq from "../server/routes/groq.js";
import leaderboard from "../server/routes/leaderboard.js";
import battleStart from "../server/routes/battles-start.js";
import battleFinalize from "../server/routes/battles-finalize.js";
import roomCreate from "../server/routes/rooms-create.js";
import roomJoin from "../server/routes/rooms-join.js";
import roomPatch from "../server/routes/rooms-patch.js";
import roomRoyale from "../server/routes/rooms-royale.js";

const ROUTES = {
  groq, leaderboard,
  "battles/start": battleStart,
  "battles/finalize": battleFinalize,
  "rooms/create": roomCreate,
  "rooms/join": roomJoin,
  "rooms/patch": roomPatch,
  "rooms/royale": roomRoyale
};

export default async function handler(req, res) {
  const route = String(req.query?.route || "");
  const selected = ROUTES[route];
  if (!selected) return res.status(404).json({ error: "API route not found." });
  try { return await selected(req, res); }
  catch (error) {
    console.error("BATTLE WORLD API dispatcher error:", error);
    if (!res.headersSent) return res.status(500).json({ error: "Internal server error." });
  }
}
