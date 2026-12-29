import { requireUser, sendError } from "../../_lib/auth.js";
import { getDb, serverTimestamp } from "../../_lib/admin.js";
import { publicRoom } from "../../_lib/rooms.js";

/**
 * Room state mutations allowed for participants:
 *  - action "select": choose one of the caller's own vault characters
 *  - action "ready":  toggle the caller's readiness flag
 * Authoritative room fields (status transitions to battle_active/completed,
 * battleId) are only written by the Admin backend in battles/start.js / finalize.js.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  try {
    const user = await requireUser(req);
    const db = getDb();
    const { roomId, action } = req.body || {};
    if (!roomId || !["select", "ready"].includes(action)) {
      return res.status(400).json({ error: "Invalid room action." });
    }

    const roomRef = db.collection("rooms").doc(roomId);
    const snap = await roomRef.get();
    if (!snap.exists) return res.status(404).json({ error: "Room not found." });
    const room = snap.data();

    const isHost = room.hostId === user.uid;
    const isGuest = room.guestId === user.uid;
    if (!isHost && !isGuest) {
      return res.status(403).json({ error: "Only room participants can edit this room." });
    }
    if (room.status === "battle_active" || room.status === "completed") {
      return res.status(409).json({ error: "This battle is live or finished. The room is locked." });
    }

    let selectedName = "";
    let selectedUniverse = "";

    if (action === "select") {
      const characterId = String(req.body?.characterId || "");
      if (!characterId) return res.status(400).json({ error: "No character selected." });
      const charSnap = await db.collection("characters").doc(characterId).get();
      if (!charSnap.exists) return res.status(404).json({ error: "Character not found in your vault." });
      const character = charSnap.data();
      if (character.ownerId !== user.uid) {
        return res.status(403).json({ error: "That character does not belong to you." });
      }
      if (!character.name) return res.status(400).json({ error: "The selected character profile is incomplete." });
      selectedName = character.name || "";
      selectedUniverse = character.universe || "";
    }

    await db.runTransaction(async (t) => {
      const fresh = await t.get(roomRef);
      if (!fresh.exists) throw Object.assign(new Error("Room not found."), { status: 404 });
      const data = fresh.data();
      const update = { updatedAt: serverTimestamp() };

      let hostReady = !!data.hostReady;
      let guestReady = !!data.guestReady;
      let hostCharacterId = data.hostCharacterId || null;
      let guestCharacterId = data.guestCharacterId || null;

      if (action === "select") {
        const characterId = String(req.body.characterId);
        if (isHost) {
          hostCharacterId = characterId;
          hostReady = false;
          update.hostCharacterName = selectedName;
          update.hostCharacterUniverse = selectedUniverse;
        } else {
          guestCharacterId = characterId;
          guestReady = false;
          update.guestCharacterName = selectedName;
          update.guestCharacterUniverse = selectedUniverse;
        }
        update.hostCharacterId = hostCharacterId;
        update.guestCharacterId = guestCharacterId;
        update.hostReady = hostReady;
        update.guestReady = guestReady;
      } else {
        const ready = !!req.body?.ready;
        if (isHost) hostReady = ready;
        else guestReady = ready;
        update.hostReady = hostReady;
        update.guestReady = guestReady;
      }

      const bothReady = hostReady && guestReady;
      const hasBothCharacters = hostCharacterId && guestCharacterId;
      update.status = bothReady && hasBothCharacters ? "ready" : data.status === "ready" ? "joined" : data.status;

      t.update(roomRef, update);
    });

    const after = await roomRef.get();
    return res.status(200).json({ room: publicRoom({ id: after.id, ...after.data() }) });
  } catch (err) {
    return sendError(res, err, 500);
  }
}
