import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDYasjuH-3Dhps-97-i9h9m13xey5oKXTco",
  authDomain: "battle-world-61edc.firebaseapp.com",
  projectId: "battle-world-61edc",
  storageBucket: "battle-world-61edc.firebasestorage.app",
  messagingSenderId: "962643123906",
  appId: "1:962643123906:web:b800f141e88d3dc435e55b"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export default app;
