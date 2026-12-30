import admin from "firebase-admin";

let app = null;

/**
 * Initialise the Firebase Admin SDK once from the FIREBASE_SERVICE_ACCOUNT
 * environment variable (a JSON service-account key stored in Vercel, never
 * committed to the repository). Throws a clear error when the secret is absent.
 */
export function getAdmin() {
  if (app) return app;

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is not configured in the Vercel environment."
    );
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(raw);
  } catch (err) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT must be valid JSON.");
  }

  app = admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
  return app;
}

export function getAuth() {
  return getAdmin().auth();
}

export function getDb() {
  return getAdmin().firestore();
}

export const serverTimestamp = () => admin.firestore.FieldValue.serverTimestamp();
export const deleteField = () => admin.firestore.FieldValue.delete();
export const increment = (n = 1) => admin.firestore.FieldValue.increment(n);
