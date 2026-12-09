import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { api, setAuthTokenGetter, setUnauthorizedHandler } from "../api/client";
import {
  auth,
  checkGoogleRedirectResult,
  firebaseLogout,
  formatFirebaseAuthError,
  isFirebaseClientConfigured,
  loginEmailPassword,
  registerEmailPassword,
  sendResetPasswordEmail,
  signInWithGoogleFallback,
} from "../firebase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [backendUser, setBackendUser] = useState(null);
  const [store, setStore] = useState(null);
  const [needsStoreSetup, setNeedsStoreSetup] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authActionBusy, setAuthActionBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const registeringRef = useRef(false);

  const firebaseConfigured = isFirebaseClientConfigured();

  const clearLocalSession = useCallback(() => {
    setBackendUser(null);
    setStore(null);
    setNeedsStoreSetup(false);
  }, []);

  const logout = useCallback(async () => {
    setAuthError("");
    try {
      await api.authLogout();
    } catch {
      // Ignore network errors during logout
    }
    try {
      await firebaseLogout();
    } catch {
      // Ignore Firebase signOut errors
    }
    setFirebaseUser(null);
    clearLocalSession();
  }, [clearLocalSession]);

  const syncWithBackend = useCallback(
    async (fbUser) => {
      if (!fbUser) {
        clearLocalSession();
        return null;
      }
      const idToken = await fbUser.getIdToken();
      const session = await api.authGoogle(idToken);
      setBackendUser(session.user);
      setStore(session.store);
      setNeedsStoreSetup(Boolean(session.needs_store_setup || !session.store));
      return session;
    },
    [clearLocalSession]
  );

  // Wire token getter & 401 handler into API client
  useEffect(() => {
    setAuthTokenGetter(async (forceRefresh = false) => {
      const current = auth?.currentUser;
      if (!current) return null;
      return current.getIdToken(Boolean(forceRefresh));
    });
    setUnauthorizedHandler(() => {
      clearLocalSession();
    });
  }, [clearLocalSession]);

  // Listen for Firebase auth state and handle Google redirect fallback results
  useEffect(() => {
    if (!firebaseConfigured || !auth) {
      setAuthLoading(false);
      return;
    }

    checkGoogleRedirectResult().catch((err) => {
      setAuthError(formatFirebaseAuthError(err));
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        clearLocalSession();
        setAuthLoading(false);
        return;
      }

      if (registeringRef.current) {
        // Explicit registration handler will call /api/auth/register directly
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      setAuthError("");
      try {
        await syncWithBackend(fbUser);
      } catch (err) {
        setAuthError(err.message || "Unable to verify store session with backend.");
        clearLocalSession();
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, [firebaseConfigured, clearLocalSession, syncWithBackend]);

  const loginWithGoogle = async () => {
    setAuthError("");
    setAuthActionBusy(true);
    try {
      const cred = await signInWithGoogleFallback();
      if (cred?.user) {
        setFirebaseUser(cred.user);
        await syncWithBackend(cred.user);
      }
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      throw err;
    } finally {
      setAuthActionBusy(false);
    }
  };

  const loginWithEmail = async (email, password) => {
    setAuthError("");
    setAuthActionBusy(true);
    try {
      const cred = await loginEmailPassword(email.trim(), password);
      setFirebaseUser(cred.user);
      await syncWithBackend(cred.user);
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthActionBusy(false);
    }
  };

  const registerWithEmailAndStore = async ({
    email,
    password,
    fullName,
    storeName,
    address = "",
    contactNumber = "",
  }) => {
    setAuthError("");
    setAuthActionBusy(true);
    registeringRef.current = true;
    try {
      const cred = await registerEmailPassword(email.trim(), password, fullName);
      setFirebaseUser(cred.user);
      const token = await cred.user.getIdToken(true);
      const session = await api.authRegister(
        {
          full_name: fullName.trim(),
          store_name: storeName.trim(),
          address: address.trim(),
          contact_number: contactNumber.trim(),
        },
        token
      );
      setBackendUser(session.user);
      setStore(session.store);
      setNeedsStoreSetup(false);
      return session;
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      registeringRef.current = false;
      setAuthActionBusy(false);
    }
  };

  const completeStoreSetup = async ({
    fullName = "",
    storeName,
    address = "",
    contactNumber = "",
  }) => {
    setAuthError("");
    setAuthActionBusy(true);
    try {
      const current = auth?.currentUser;
      const token = current ? await current.getIdToken(true) : null;
      const session = await api.authRegister(
        {
          full_name: fullName.trim(),
          store_name: storeName.trim(),
          address: address.trim(),
          contact_number: contactNumber.trim(),
        },
        token
      );
      setBackendUser(session.user);
      setStore(session.store);
      setNeedsStoreSetup(false);
      return session;
    } catch (err) {
      setAuthError(err.message);
      throw err;
    } finally {
      setAuthActionBusy(false);
    }
  };

  const resetPassword = async (email) => {
    setAuthError("");
    setAuthActionBusy(true);
    try {
      await sendResetPasswordEmail(email.trim());
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthActionBusy(false);
    }
  };

  const updateStoreProfile = async (payload) => {
    const updated = await api.authUpdateStore(payload);
    setStore(updated);
    return updated;
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseConfigured,
        firebaseUser,
        user: backendUser,
        store,
        needsStoreSetup,
        authLoading,
        authActionBusy,
        authError,
        setAuthError,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmailAndStore,
        completeStoreSetup,
        resetPassword,
        updateStoreProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
