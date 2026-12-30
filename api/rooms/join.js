import { requireUser, sendError } from "../../server/_lib/auth.js";
import { enforceRateLimit } from "../../server/_lib/ratelimit.js";
import { getDb, serverTimestamp } from "../../server/_lib/admin.js";
import { publicRoom, findRoomByCode, displayName } from "../../server/_lib/rooms.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  try {
    const user = await requireUser(req);
    await enforceRateLimit(user.uid, "roomJoin");

    const rawCode = String(req.body?.code || "").trim().toUpperCase();
    const requestRoomId = String(req.body?.roomId || "");
    if (!requestRoomId && !/^BW-[A-Z0-9]{4}$/.test(rawCode)) {
      return res.status(400).json({ error: "Enter a valid room code such as BW-4K7Q." });
    }

    const db = getDb();
    if (requestRoomId) {
      // Join from the room list: ask the host first.
      const ref = db.collection("rooms").doc(requestRoomId);
      await db.runTransaction(async (t) => {
        const snap = await t.get(ref);
        const room = snap.data();
        if (!room || room.status !== "waiting" || room.guestId) {
          throw Object.assign(new Error("That room is no longer open."), { status: 409 });
        }
        if (room.hostId === user.uid) throw Object.assign(new Error("That is your own room."), { status: 400 });
        if (Object.keys(room.requests || {}).length >= 5 && !room.requests[user.uid]) {
          throw Object.assign(new Error("Too many people are waiting for that room."), { status: 409 });
        }
        t.update(ref, { [`requests.${user.uid}`]: displayName(user, "Challenger"), updatedAt: serverTimestamp() });
      });
      return res.status(202).json({ requested: true });
    }

    const existing = await findRoomByCode(db, rawCode);
    if (!existing) {
      return res.status(404).json({ error: "No waiting room found for that code." });
    }

    const roomRef = db.collection("rooms").doc(existing.id);

    const result = await db.runTransaction(async (t) => {
      const snap = await t.get(roomRef);
      if (!snap.exists) throw Object.assign(new Error("Room no longer exists."), { status: 404 });
      const room = snap.data();

      if (room.hostId === user.uid) {
        return { rejoin: "host", room: publicRoom({ id: snap.id, ...room }) };
      }
      if (room.guestId === user.uid) {
        return { rejoin: "guest", room: publicRoom({ id: snap.id, ...room }) };
      }
      if (room.guestId) {
        throw Object.assign(new Error("This room already has two players."), { status: 409 });
      }
      if (["battle_active", "completed", "closed"].includes(room.status)) {
        throw Object.assign(new Error("This battle has already started or finished."), { status: 409 });
      }

      t.update(roomRef, {
        guestId: user.uid,
        guestName: displayName(user, "Guest"),
        requests: {},
        status: "joined",
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { rejoin: null, room: null };
    });

    if (result.rejoin) {
      return res.status(200).json({ room: result.room, rejoined: true });
    }
    const snap = await roomRef.get();
    return res.status(200).json({ room: publicRoom({ id: snap.id, ...snap.data() }), rejoined: false });
  } catch (err) {
    return sendError(res, err, 500);
  }
}
