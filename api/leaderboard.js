import { requireUser, sendError } from "../server/_lib/auth.js";
import { getDb } from "../server/_lib/admin.js";
import { INITIAL_RATING } from "../server/_lib/elo.js";

/**
 * GET /api/leaderboard?limit=25&afterRating=<n>&after=<uid>
 * Returns verified player ratings. Rows are computed only from finalized,
 * server-recorded battles; no client-submitted statistics are trusted.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  try {
    await requireUser(req);
    const db = getDb();

    const limit = Math.min(Math.max(parseInt(req.query?.limit || "25", 10) || 25, 1), 50);
    let query = db.collection("rankings").orderBy("rating", "desc").limit(limit);

    const afterRating = Number(req.query?.afterRating);
    const afterUid = req.query?.after;
    if (afterUid && Number.isFinite(afterRating)) {
      const afterSnap = await db.collection("rankings").doc(afterUid).get();
      if (afterSnap.exists) {
        query = query.startAfter(afterSnap);
      }
    }

    const snap = await query.get();
    const rows = snap.docs.map((doc, index) => {
      const d = doc.data();
      const decisive = (d.wins || 0) + (d.losses || 0) + (d.draws || 0);
      const winPct = decisive > 0 ? Math.round(((d.wins || 0) / decisive) * 1000) / 10 : 0;
      return {
        uid: doc.id,
        displayName: d.displayName || "Fighter",
        rating: d.rating ?? INITIAL_RATING,
        wins: d.wins || 0,
        losses: d.losses || 0,
        draws: d.draws || 0,
        battles: d.battles || 0,
        inconclusive: d.inconclusive || 0,
        winPct,
        rank: null,
      };
    });

    return res.status(200).json({
      rows,
      lastUid: rows.length ? rows[rows.length - 1].uid : null,
      lastRating: rows.length ? rows[rows.length - 1].rating : null,
      hasMore: snap.size === limit,
    });
  } catch (err) {
    return sendError(res, err, 500);
  }
}
