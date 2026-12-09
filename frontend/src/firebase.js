import { initializeApp, getApps } from "firebase/app";
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || undefined,
};

export function isFirebaseClientConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId
  );
}

let app = null;
let auth = null;
let googleProvider = null;

if (isFirebaseClientConfigured()) {
  app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: "select_account" });
}

export { auth };

export function formatFirebaseAuthError(err) {
  const code = err?.code || "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password. Please check your credentials and try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Please sign in instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/popup-closed-by-user":
      return "Google sign-in was cancelled before completing.";
    case "auth/popup-blocked":
      return "Popup was blocked by your browser. Redirecting to Google Sign-In...";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error while contacting Google authentication. Please check your connection.";
    default:
      return err?.message || "Authentication failed. Please try again.";
  }
}

export async function signInWithGoogleFallback() {
  if (!auth || !googleProvider) {
    throw new Error("Firebase Web configuration is missing. Check VITE_FIREBASE_* environment variables.");
  }
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    if (
      err?.code === "auth/popup-blocked" ||
      err?.code === "auth/operation-not-supported-in-this-environment"
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function checkGoogleRedirectResult() {
  if (!auth) return null;
  return getRedirectResult(auth);
}

export async function loginEmailPassword(email, password) {
  if (!auth) throw new Error("Firebase Web configuration is missing.");
  return signInWithEmailAndPassword(auth, email, password);
}

export async function registerEmailPassword(email, password, fullName) {
  if (!auth) throw new Error("Firebase Web configuration is missing.");
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (fullName?.trim()) {
    await updateProfile(cred.user, { displayName: fullName.trim() });
  }
  return cred;
}

export async function sendResetPasswordEmail(email) {
  if (!auth) throw new Error("Firebase Web configuration is missing.");
  return sendPasswordResetEmail(auth, email);
}

export async function firebaseLogout() {
  if (!auth) return;
  await signOut(auth);
}
