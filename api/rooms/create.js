import { requireUser, sendError } from "../../server/_lib/auth.js";
import { enforceRateLimit } from "../../server/_lib/ratelimit.js";
import { getDb, serverTimestamp } from "../../server/_lib/admin.js";
import { generateRoomCode, publicRoom, findRoomByCode, displayName, claimRoomName } from "../../server/_lib/rooms.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  try {
    const user = await requireUser(req);
    await enforceRateLimit(user.uid, "roomCreate");

    const db = getDb();
    const name = await claimRoomName(db, String(req.body?.name || "").trim().slice(0, 40));
    if (!name) return res.status(409).json({ error: "That room name is taken. Try another." });

    let code = generateRoomCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await findRoomByCode(db, code);
      if (!existing) break;
      code = generateRoomCode();
    }

    // One open room per host: close any earlier one.
    const old = await db.collection("rooms").where("hostId", "==", user.uid).get();
    await Promise.all(old.docs
      .filter((d) => ["waiting", "joined", "ready"].includes(d.data().status))
      .map((d) => d.ref.update({ status: "closed", updatedAt: serverTimestamp() })));

    const ref = await db.collection("rooms").add({
      code,
      name,
      hostId: user.uid,
      hostName: displayName(user, "Host"),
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
