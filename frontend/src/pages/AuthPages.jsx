import React, { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Mail,
  Moon,
  ShieldCheck,
  Store,
  Sun,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.87-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.18 7.18 0 0 1 4.89 12c0-.8.14-1.57.38-2.29v-3.1H1.27a12 12 0 0 0 0 10.78l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4 3.1C6.22 6.86 8.87 4.75 12 4.75Z"
      />
    </svg>
  );
}

export function StoreSetupPage() {
  const {
    user,
    firebaseUser,
    completeStoreSetup,
    logout,
    authActionBusy,
    authError,
    setAuthError,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const [fullName, setFullName] = useState(
    user?.full_name || firebaseUser?.displayName || ""
  );
  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [localError, setLocalError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError("");
    setAuthError("");
    if (storeName.trim().length < 2) {
      setLocalError("Store name must be at least 2 characters.");
      return;
    }
    try {
      await completeStoreSetup({
        fullName,
        storeName,
        address,
        contactNumber,
      });
    } catch (err) {
      setLocalError(err.message);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-xs font-extrabold text-white">
              SS
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">SmartShelf AI</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Store Onboarding
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-3 rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
            <Store className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Signed in as {user?.email || firebaseUser?.email}
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                Create your dedicated store workspace to isolate your inventory & analytics.
              </p>
            </div>
          </div>

          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Set Up Your Store Account
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Each store maintains its own private products, batches, alerts, and reports.
          </p>

          {displayError && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{displayError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Store Name *
              </label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g. ABC Supermarket"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Store Address (Optional)
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Benz Circle, Vijayawada"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Contact Number (Optional)
              </label>
              <input
                type="text"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="e.g. +91 98480 12345"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700"
              />
            </div>

            <button
              type="submit"
              disabled={authActionBusy}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {authActionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              {authActionBusy ? "Creating Store..." : "Create Store & Open Dashboard"}
            </button>
          </form>

          <div className="mt-4 border-t border-slate-100 pt-4 text-center dark:border-slate-800">
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AuthPages() {
  const {
    firebaseConfigured,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmailAndStore,
    resetPassword,
    authActionBusy,
    authError,
    setAuthError,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const [mode, setMode] = useState("login"); // "login" | "register" | "forgot"
  const [showPassword, setShowPassword] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [contactNumber, setContactNumber] = useState("");

  const [localError, setLocalError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setLocalError("");
    setInfoMessage("");
    setAuthError("");
  };

  const handleGoogle = async () => {
    setLocalError("");
    setInfoMessage("");
    try {
      await loginWithGoogle();
    } catch {
      // authError already populated in context
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLocalError("");
    setInfoMessage("");
    if (!email.trim()) return setLocalError("Please enter your email address.");
    if (!password) return setLocalError("Please enter your password.");
    try {
      await loginWithEmail(email, password);
    } catch {
      // handled by context
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setLocalError("");
    setInfoMessage("");
    if (fullName.trim().length < 2) {
      return setLocalError("Full name must be at least 2 characters.");
    }
    if (storeName.trim().length < 2) {
      return setLocalError("Store name must be at least 2 characters.");
    }
    if (!email.trim()) return setLocalError("Email address is required.");
    if (password.length < 6) {
      return setLocalError("Password must be at least 6 characters.");
    }

    try {
      await registerWithEmailAndStore({
        email,
        password,
        fullName,
        storeName,
        address,
        contactNumber,
      });
    } catch {
      // handled by context
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setLocalError("");
    setInfoMessage("");
    if (!email.trim()) return setLocalError("Enter your registered email address.");
    try {
      await resetPassword(email);
      setInfoMessage("Password reset link sent! Please check your email inbox.");
    } catch {
      // handled by context
    }
  };

  const displayError = localError || authError;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Left Brand Panel (Desktop) */}
      <div className="hidden w-[44%] flex-col justify-between border-r border-slate-800 bg-slate-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-sm font-extrabold text-slate-950">
            SS
          </div>
          <div>
            <p className="text-base font-bold tracking-tight">SmartShelf AI</p>
            <p className="text-xs text-slate-400">Retail Expiry & Inventory Intelligence</p>
          </div>
        </div>

        <div className="space-y-6">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            Built for modern supermarkets & grocery stores.
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Track FEFO batch expiry dates, prevent wastage with AI recipe combos, analyze customer
            baskets, and keep every store&apos;s data securely isolated in its own account.
          </p>
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Private multi-store workspaces verified with Google &amp; Firebase Auth</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Real-time expiry alerts, FP-Growth basket rules, and profit optimization</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          SmartShelf AI · Secure Store Accounts · ₹ INR · Asia/Kolkata
        </p>
      </div>

      {/* Right Auth Card */}
      <div className="flex flex-1 flex-col justify-center px-4 py-8 sm:px-8">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2.5 lg:hidden">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-xs font-extrabold text-white">
                SS
              </div>
              <span className="text-base font-bold">SmartShelf AI</span>
            </div>
            <div className="ml-auto">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                {isDark ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-amber-400" /> Light
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" /> Dark
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            {!firebaseConfigured && (
              <div className="mb-4 rounded-lg border border-orange-200 bg-orange-50 p-3 text-xs text-orange-800 dark:border-orange-900 dark:bg-orange-950/50 dark:text-orange-200">
                <strong>Firebase Configuration Required:</strong> Set{" "}
                <code className="font-mono">VITE_FIREBASE_API_KEY</code>,{" "}
                <code className="font-mono">VITE_FIREBASE_AUTH_DOMAIN</code>,{" "}
                <code className="font-mono">VITE_FIREBASE_PROJECT_ID</code>, and{" "}
                <code className="font-mono">VITE_FIREBASE_APP_ID</code> in your frontend
                environment.
              </div>
            )}

            {mode === "login" && (
              <>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Welcome Back
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Manage your store inventory intelligently.
                </p>
              </>
            )}

            {mode === "register" && (
              <>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Create Your SmartShelf Account
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Set up your separate store workspace in seconds.
                </p>
              </>
            )}

            {mode === "forgot" && (
              <>
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="mb-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </button>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Reset Your Password
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Enter your email to receive a Firebase password reset link.
                </p>
              </>
            )}

            {displayError && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{displayError}</span>
              </div>
            )}

            {infoMessage && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoMessage}</span>
              </div>
            )}

            {mode !== "forgot" && (
              <>
                <button
                  type="button"
                  disabled={authActionBusy || !firebaseConfigured}
                  onClick={handleGoogle}
                  className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 shadow-2xs transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  {authActionBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <GoogleIcon />
                  )}
                  Continue with Google
                </button>

                <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span>or continue with email</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>
              </>
            )}

            {mode === "login" && (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email Address
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@store.com"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-10 w-full rounded-lg border border-slate-200 pl-3 pr-10 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authActionBusy || !firebaseConfigured}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {authActionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {authActionBusy ? "Signing In..." : "Sign In"}
                </button>

                <p className="pt-2 text-center text-xs text-slate-500 dark:text-slate-400">
                  New to SmartShelf AI?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("register")}
                    className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Create a new account
                  </button>
                </p>
              </form>
            )}

            {mode === "register" && (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ramesh Kumar"
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Store Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="ABC Supermarket"
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@abcsupermarket.com"
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="h-9 w-full rounded-lg border border-slate-200 pl-3 pr-10 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Store Address (Optional)
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="MG Road, Vijayawada"
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Contact Number (Optional)
                    </label>
                    <input
                      type="text"
                      value={contactNumber}
                      onChange={(e) => setContactNumber(e.target.value)}
                      placeholder="+91 98480 00000"
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authActionBusy || !firebaseConfigured}
                  className="mt-1 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {authActionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {authActionBusy ? "Creating Store Account..." : "Create Account & Store"}
                </button>

                <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Sign in
                  </button>
                </p>
              </form>
            )}

            {mode === "forgot" && (
              <form onSubmit={handleForgotSubmit} className="mt-4 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Registered Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@store.com"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authActionBusy || !firebaseConfigured}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Mail className="h-4 w-4" />
                  {authActionBusy ? "Sending Link..." : "Send Password Reset Email"}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
