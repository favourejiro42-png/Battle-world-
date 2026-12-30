import { getAuth } from "./admin.js";

/**
 * Verify the Firebase ID token sent in the Authorization: Bearer header.
 * Returns the decoded token (uid, email, name/...). Throws a 401-style error
 * for missing, malformed, expired or invalid tokens.
 */
export async function requireUser(req) {
  const header = req.headers?.authorization || "";
  if (!header.startsWith("Bearer ")) {
    const err = new Error("Authentication required. Sign in first.");
    err.status = 401;
    throw err;
  }
  const token = header.slice(7).trim();
  if (!token) {
    const err = new Error("Authentication required. Sign in first.");
    err.status = 401;
    throw err;
  }
  try {
    const decoded = await getAuth().verifyIdToken(token, true);
    return decoded;
  } catch (err) {
    const e = new Error("Invalid or expired session. Sign in again.");
    e.status = 401;
    throw e;
  }
}

/** Normalise an error into a JSON response with an HTTP status. */
export function sendError(res, err, fallbackStatus = 500) {
  const status = err?.status || fallbackStatus;
  const message =
    err?.message || "Unexpected server error. Please try again.";
  return res.status(status).json({ error: message });
}
