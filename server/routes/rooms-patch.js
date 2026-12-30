import { MATCH_OPTIONS } from "../../match-options.js";
import { requireUser, sendError } from "../_lib/auth.js";
import { getDb, serverTimestamp, deleteField } from "../_lib/admin.js";
import { publicRoom, claimRoomName } from "../_lib/rooms.js";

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
    if (!roomId || !["select", "ready", "accept", "decline", "cancel", "leave", "rename", "settings"].includes(action)) {
      return res.status(400).json({ error: "Invalid room action." });
    }

    const roomRef = db.collection("rooms").doc(roomId);
    const snap = await roomRef.get();
    if (!snap.exists) return res.status(404).json({ error: "Room not found." });
    const room = snap.data();

    if (action === "settings") {
      if (room.hostId !== user.uid) return res.status(403).json({ error: "Only the owner can change match options." });
      if (room.battleId) return res.status(409).json({ error: "The battle has already started." });
      const settings = Object.fromEntries(Object.entries(MATCH_OPTIONS)
        .map(([key, [, list]]) => [key, list.includes(req.body.settings?.[key]) ? req.body.settings[key] : list[0]]));
      // Changed rules mean both players must ready up again.
      await roomRef.update({ settings, hostReady: false, guestReady: false,
        status: room.status === "ready" ? "joined" : room.status, updatedAt: serverTimestamp() });
      return res.status(200).json({ ok: true });
    }

    if (action === "rename") {
      if (room.hostId !== user.uid) return res.status(403).json({ error: "Only the owner can rename this room." });
      const wanted = String(req.body?.name || "").trim().slice(0, 40);
      if (!wanted) return res.status(400).json({ error: "Enter a room name." });
      if (wanted === room.name) return res.status(200).json({ ok: true });
      const name = await claimRoomName(db, wanted);
      if (!name) return res.status(409).json({ error: "That room name is taken. Try another." });
      await roomRef.update({ name, updatedAt: serverTimestamp() });
      return res.status(200).json({ ok: true });
    }

    if (["accept", "decline", "cancel", "leave"].includes(action)) {
      await db.runTransaction(async (t) => {
        const data = (await t.get(roomRef)).data();
        const fail = (message, status) => { throw Object.assign(new Error(message), { status }); };
        const host = data.hostId === user.uid;
        const open = ["waiting", "joined", "ready"].includes(data.status);
        const update = { updatedAt: serverTimestamp() };

        if (action === "cancel") {
          update[`requests.${user.uid}`] = deleteField();
        } else if (action === "leave") {
          if (!host && data.guestId !== user.uid) fail("You are not in this room.", 403);
          if (!open) return; // A started battle stays as it is.
          if (host) update.status = "closed";
          else Object.assign(update, {
            guestId: null, guestName: null, guestCharacterId: null, guestCharacterName: "",
            guestCharacterUniverse: "", guestCard: null, guestReady: false, hostReady: false, status: "waiting",
          });
        } else {
          if (!host) fail("Only the host can answer requests.", 403);
          const guestId = String(req.body?.guestId || "");
          const name = data.requests?.[guestId];
          if (!name) fail("That request was cancelled.", 409);
          if (action === "decline") update[`requests.${guestId}`] = deleteField();
          else {
            if (data.guestId || data.status !== "waiting") fail("This room is not open.", 409);
            Object.assign(update, { guestId, guestName: name, status: "joined", requests: {} });
          }
        }
        t.update(roomRef, update);
      });
      return res.status(200).json({ ok: true });
    }
    if (room.status === "closed") return res.status(409).json({ error: "This room is closed." });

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
    let selectedCard = null;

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
      // Public card details only, so the opponent can see the Cameo Card.
      selectedCard = Object.fromEntries(["name", "universe", "role", "rarity", "description", "imageUrl", "stats"]
        .map((k) => [k, character[k] ?? null]));
      selectedCard.description = String(selectedCard.description || "").slice(0, 220);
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
          update.hostCard = selectedCard;
          update.hostCharacterUniverse = selectedUniverse;
        } else {
          guestCharacterId = characterId;
          guestReady = false;
          update.guestCharacterName = selectedName;
          update.guestCard = selectedCard;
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
