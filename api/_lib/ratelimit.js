import { getDb, serverTimestamp } from "./admin.js";

/**
 * Server-side per-user, per-bucket sliding-window rate limiter backed by the
 * private _rateLimits collection (never writable from the client).
 *
 * Limits are per rolling hour. Exceeding a bucket throws a 429 error.
 */
const WINDOW_MS = 60 * 60 * 1000;

export const RATE_LIMITS = {
  ai: 30, // Groq-backed analysis / extraction / versus calls
  roomCreate: 8, // battle room creation
  roomJoin: 20, // room joining attempts
  battleStart: 8, // authoritative battle generation
  finalize: 40, // battle finalization attempts (idempotent)
};

export async function enforceRateLimit(uid, bucket) {
  const max = RATE_LIMITS[bucket] ?? 10;
  const db = getDb();
  const ref = db
    .collection("_rateLimits")
    .doc(uid)
    .collection("buckets")
    .doc(bucket);

  await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const now = Date.now();
    let data = snap.exists ? snap.data() : null;

    if (!data || typeof data.windowStart !== "number" || now - data.windowStart > WINDOW_MS) {
      data = { count: 0, windowStart: now };
    }

    if (data.count >= max) {
      const err = new Error(
        `Too many requests (${bucket}). Limit is ${max} per hour. Please wait and try again.`
      );
      err.status = 429;
      throw err;
    }

    t.set(
      ref,
      {
        count: data.count + 1,
        windowStart: data.windowStart,
        bucket,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  });

  return { remaining: max - 1 };
}
