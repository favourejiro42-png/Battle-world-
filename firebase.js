import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDYasjuH-3Dhps-97-i9hM13xey5oKXTco",
  authDomain: "battle-world-61edc.firebaseapp.com",
  projectId: "battle-world-61edc",
  storageBucket: "battle-world-61edc.firebasestorage.app",
  messagingSenderId: "962643123906",
  appId: "1:962643123906:web:b800f141e88d3dc435e55b"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
// Keeps a copy of data on the phone so saved characters show offline.
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
export const storage = getStorage(app);
export default app;
