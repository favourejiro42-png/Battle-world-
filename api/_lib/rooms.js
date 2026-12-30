import { getDb, serverTimestamp } from "./admin.js";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateRoomCode() {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `BW-${code}`;
}

export async function findRoomByCode(db, code) {
  const snap = await db
    .collection("rooms")
    .where("code", "==", code)
    .limit(1)
    .get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { id: doc.id, ...doc.data() };
}

// Never show a full email address to other players.
export function displayName(user, fallback) {
  return String(user.name || user.email?.split("@")[0] || fallback).slice(0, 40);
}

export function publicRoom(room) {
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    guestId: room.guestId || null,
    hostName: room.hostName || "",
    guestName: room.guestName || "",
    hostCharacterId: room.hostCharacterId || null,
    guestCharacterId: room.guestCharacterId || null,
    hostReady: !!room.hostReady,
    guestReady: !!room.guestReady,
    status: room.status,
    battleId: room.battleId || null,
    createdAt: room.createdAt || null,
  };
}

export const roomServerTimestamp = serverTimestamp;
export { getDb };

const FIRST = ["Crimson", "Shadow", "Cosmic", "Iron", "Neon", "Frozen", "Golden", "Phantom"];
const SECOND = ["Nebula", "Colosseum", "Citadel", "Rift", "Crater", "Temple", "Forge", "Eclipse"];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Reserves a room name (ignoring case and spacing). Returns null if it is taken.
export async function claimRoomName(db, wanted) {
  for (let attempt = 0; attempt < (wanted ? 1 : 8); attempt++) {
    const name = wanted || `${pick(FIRST)} ${pick(SECOND)} ${100 + Math.floor(Math.random() * 900)}`;
    const key = encodeURIComponent(name.toLowerCase().replace(/\s+/g, " ")).replace(/\./g, "%2E");
    try {
      await db.collection("roomNames").doc(`n_${key}`).create({ name });
      return name;
    } catch (err) {
      if (err.code !== 6) throw err; // 6 = already exists
    }
  }
  return null;
}
