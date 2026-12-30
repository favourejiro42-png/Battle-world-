import { requireUser, sendError } from "../../server/_lib/auth.js";
import { enforceRateLimit } from "../../server/_lib/ratelimit.js";
import { getDb, serverTimestamp, increment } from "../../server/_lib/admin.js";
import { computeElo, INITIAL_RATING, K_FACTOR } from "../../server/_lib/elo.js";

const RESULT = {
  host: "host_win",
  guest: "guest_win",
  draw: "draw",
  inconclusive: "inconclusive",
};

function universeKey(name) {
  return encodeURIComponent(
    String(name || "unknown-universe").trim().toLowerCase().slice(0, 80) || "unknown-universe"
  );
}

/**
 * Idempotent battle finalization + Elo rating settlement (server-side only).
 * A duplicate call for an already-finalized battle returns the stored result
 * and never applies a second rating change.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const user = await requireUser(req);
    await enforceRateLimit(user.uid, "finalize");
    const db = getDb();

    const { battleId } = req.body || {};
    if (!battleId) return res.status(400).json({ error: "battleId is required." });

    const battleRef = db.collection("battles").doc(battleId);
    const battleSnap = await battleRef.get();
    if (!battleSnap.exists) return res.status(404).json({ error: "Battle not found." });
    const battle = battleSnap.data();

    const isHost = battle.host?.uid === user.uid;
    const isGuest = battle.guest?.uid === user.uid;
    if (!isHost && !isGuest) {
      return res.status(403).json({ error: "Only battle participants can finalize this battle." });
    }

    const verifiedRef = db.collection("verifiedBattles").doc(battleId);
    const result = await db.runTransaction(async (t) => {
      const existing = await t.get(verifiedRef);
      if (existing.exists) {
        return { alreadyFinalized: true, verified: existing.data() };
      }

      const freshBattle = await t.get(battleRef);
      const data = freshBattle.data();
      if (data.finalizedAt) {
        const vb = await t.get(verifiedRef);
        return { alreadyFinalized: true, verified: vb.data() };
      }

      const hostRef = db.collection("rankings").doc(data.host.uid);
      const guestRef = db.collection("rankings").doc(data.guest.uid);
      const hostSnap = await t.get(hostRef);
      const guestSnap = await t.get(guestRef);

      const hostStats = hostSnap.exists
        ? hostSnap.data()
        : { rating: INITIAL_RATING, wins: 0, losses: 0, draws: 0, inconclusive: 0, battles: 0 };
      const guestStats = guestSnap.exists
        ? guestSnap.data()
        : { rating: INITIAL_RATING, wins: 0, losses: 0, draws: 0, battles: 0, inconclusive: 0 };

      const verdict = data.verdict || "inconclusive";
      let scoreHost = 0.5;
      let deltaHost = 0;
      let deltaGuest = 0;

      if (verdict === "host") scoreHost = 1;
      else if (verdict === "guest") scoreHost = 0;
      else if (verdict === "draw") scoreHost = 0.5;
      else scoreHost = null; // inconclusive -> no rating change

      const nextHost = { ...hostStats };
      const nextGuest = { ...guestStats };
      nextHost.battles += 1;
      nextGuest.battles += 1;

      if (scoreHost === null) {
        nextHost.inconclusive += 1;
        nextGuest.inconclusive += 1;
      } else {
        const elo = computeElo(hostStats.rating, guestStats.rating, scoreHost, K_FACTOR);
        deltaHost = elo.deltaA;
        deltaGuest = elo.deltaB;
        nextHost.rating = elo.nextA;
        nextGuest.rating = elo.nextB;
        if (verdict === "host") {
          nextHost.wins += 1;
          nextGuest.losses += 1;
        } else if (verdict === "guest") {
          nextGuest.wins += 1;
          nextHost.losses += 1;
        } else {
          nextHost.draws += 1;
          nextGuest.draws += 1;
        }
      }

      t.set(
        hostRef,
        {
          displayName: data.host.name || "Fighter",
          rating: nextHost.rating,
          wins: nextHost.wins,
          losses: nextHost.losses,
          draws: nextHost.draws,
          inconclusive: nextHost.inconclusive,
          battles: nextHost.battles,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      t.set(
        guestRef,
        {
          displayName: data.guest.name || "Fighter",
          rating: nextGuest.rating,
          wins: nextGuest.wins,
          losses: nextGuest.losses,
          draws: nextGuest.draws,
          inconclusive: nextGuest.inconclusive,
          battles: nextGuest.battles,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      const verified = {
        battleId,
        roomId: data.roomId,
        hostId: data.host.uid,
        guestId: data.guest.uid,
        hostCharacterId: data.host.characterId,
        guestCharacterId: data.guest.characterId,
        hostCharacterName: data.host.character?.name || "",
        guestCharacterName: data.guest.character?.name || "",
        hostUniverse: data.host.character?.universe || "",
        guestUniverse: data.guest.character?.universe || "",
        result: RESULT[verdict] || "inconclusive",
        ratingHostBefore: hostStats.rating,
        ratingGuestBefore: guestStats.rating,
        ratingHostAfter: nextHost.rating,
        ratingGuestAfter: nextGuest.rating,
        deltaHost,
        deltaGuest,
        finalizedAt: serverTimestamp(),
      };
      t.set(verifiedRef, verified);

      // Character / universe leaderboard aggregates for conclusive results only.
      if (scoreHost !== null && data.host.characterId && data.guest.characterId) {
        const hostCharRef = db.collection("characterRankings").doc(data.host.characterId);
        const guestCharRef = db.collection("characterRankings").doc(data.guest.characterId);
        t.set(
          hostCharRef,
          {
            name: data.host.character?.name || "",
            universe: data.host.character?.universe || "",
            battles: increment(1),
            ...(verdict === "host"
              ? { wins: increment(1) }
              : verdict === "guest"
              ? { losses: increment(1) }
              : { draws: increment(1) }),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        t.set(
          guestCharRef,
          {
            name: data.guest.character?.name || "",
            universe: data.guest.character?.universe || "",
            battles: increment(1),
            ...(verdict === "guest"
              ? { wins: increment(1) }
              : verdict === "host"
              ? { losses: increment(1) }
              : { draws: increment(1) }),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        for (const side of [data.host, data.guest]) {
          if (!side.character?.universe) continue;
          const uRef = db.collection("universeRankings").doc(universeKey(side.character.universe));
          t.set(
            uRef,
            {
              name: side.character.universe,
              battles: increment(1),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      }

      t.update(battleRef, {
        status: "completed",
        finalizedAt: serverTimestamp(),
        hostRatingAfter: nextHost.rating,
        guestRatingAfter: nextGuest.rating,
        hostDelta: deltaHost,
        guestDelta: deltaGuest,
      });

      if (data.roomId) {
        t.update(db.collection("rooms").doc(data.roomId), {
          status: "completed",
          updatedAt: serverTimestamp(),
        });
      }

      return { alreadyFinalized: false, verified };
    });

    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, err, 500);
  }
}
