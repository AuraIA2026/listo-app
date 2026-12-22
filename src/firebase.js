import { initializeApp } from "firebase/app";
import { getAuth, initializeAuth, browserLocalPersistence } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
} from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { Capacitor } from "@capacitor/core";

const firebaseConfig = {
  apiKey: "AIzaSyB4z90F946H6BP6hyq8gAv--RLirXdBtYE",
  authDomain: "listoapp-52b46.firebaseapp.com",
  projectId: "listoapp-52b46",
  storageBucket: "listoapp-52b46.firebasestorage.app",
  messagingSenderId: "43690567000",
  appId: "1:43690567000:web:d7486d9eb1f4aaedf6b12d",
  measurementId: "G-PPD01JYC5P"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Authentication with local persistence for Capacitor native platforms and Web
export const auth = Capacitor.isNativePlatform()
  ? initializeAuth(app, { persistence: browserLocalPersistence })
  : getAuth(app);

// Initialize Firestore Database:
// - En iOS Capacitor (WKWebView) usar persistentSingleTabManager + experimentalForceLongPolling
//   para evitar bloqueos de WebChannel/IndexedDB que impiden recibir llamadas y chats en tiempo real.
// - En Android nativo usar persistentSingleTabManager + auto-detect long polling.
// - En Web usar persistentMultipleTabManager.
const isNative = Capacitor.isNativePlatform();
const isIOSNative = isNative && Capacitor.getPlatform() === "ios";

let dbInstance;
try {
  const firestoreSettings = isNative
    ? {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager({ forceOwnership: true }),
        }),
        ...(isIOSNative
          ? { experimentalForceLongPolling: true }
          : { experimentalAutoDetectLongPolling: true }),
      }
    : {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
      };

  dbInstance = initializeFirestore(app, firestoreSettings);
} catch (_) {
  dbInstance = getFirestore(app);
}
export const db = dbInstance;

// Initialize Cloud Storage
export const storage = getStorage(app);

// Initialize Cloud Functions
import { getFunctions } from "firebase/functions";
export const functions = getFunctions(app);

export default app;