import { requireUser, sendError } from "../../_lib/auth.js";
import { enforceRateLimit } from "../../_lib/ratelimit.js";
import { getDb, serverTimestamp } from "../../_lib/admin.js";
import { generateRoomCode, publicRoom, findRoomByCode } from "../../_lib/rooms.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  try {
    const user = await requireUser(req);
    await enforceRateLimit(user.uid, "roomCreate");

    const db = getDb();
    const name = String(req.body?.name || "Untitled battle room").slice(0, 60);

    let code = generateRoomCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await findRoomByCode(db, code);
      if (!existing) break;
      code = generateRoomCode();
    }

    const ref = await db.collection("rooms").add({
      code,
      name,
      hostId: user.uid,
      hostName: user.name || user.email || "Host",
      guestId: null,
      guestName: null,
      hostCharacterId: null,
      guestCharacterId: null,
      hostReady: false,
      guestReady: false,
      status: "waiting",
      battleId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const snap = await ref.get();
    return res.status(201).json({ room: publicRoom({ id: ref.id, ...snap.data() }) });
  } catch (err) {
    return sendError(res, err, 500);
  }
}
