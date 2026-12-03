// Who is playing, their coins and their stats.
//
//   Google player: everything lives in Firestore at users/{uid} (coins, stats,
//                  name, avatar) with recent coin history in users/{uid}/transactions.
//                  It follows them to any device.
//   Guest:         everything lives in this browser's storage only.
//
// Every new player (guest or Google) starts with 1000 coins. A guest who later
// signs in with Google for the first time on the same device takes their guest
// coins and stats along instead (once).
//
// The store is plain JavaScript shared by every screen (useAccount() in React).

import { useSyncExternalStore } from "react";
import { isGoogleSignInAvailable, loadFirebase } from "./firebaseClient";

export const WELCOME_BONUS = 1000;
const RECENT_TRANSACTIONS = 30;

const KIND_KEY = "gamescore_rummy_account"; // "guest" | "google"
const PROFILE_KEY = "gamescore_rummy_profile"; // guest profile
const WALLET_KEY = "gamescore_rummy_wallet"; // guest wallet
const STATS_KEY = "gamescore_rummy_stats"; // guest stats
const RECORDED_KEY = "gamescore_rummy_recorded"; // matches already counted
const MOVED_KEY = "gamescore_rummy_guest_moved"; // guest data already moved to a Google account

// ----- storage ---------------------------------------------------------------

function read(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable (private mode): the game still works for this visit.
  }
}

const emptyWallet = () => ({ balance: 0, welcomeBonusClaimed: false, lastDailyClaim: null, transactions: [] });
const emptyStats = () => ({ games: 0, wins: 0 });

const newId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function readGuestWallet() {
  const saved = read(WALLET_KEY, null);
  return {
    ...emptyWallet(),
    ...(saved ?? {}),
    transactions: Array.isArray(saved?.transactions) ? saved.transactions : [],
  };
}

function readGuestStats() {
  return { ...emptyStats(), ...(read(STATS_KEY, null) ?? {}) };
}

// ----- state -----------------------------------------------------------------

let state = {
  ready: false, // false while we find out who is signed in
  kind: null, // null (nobody yet) | "guest" | "google"
  uid: null,
  email: null,
  profile: null, // { name, avatar, accountType }
  wallet: emptyWallet(),
  stats: emptyStats(),
  notice: null, // { type: "welcome" | "moved", amount } shown once on the home screen
  busy: false, // a Google sign-in is in progress
};

const listeners = new Set();

function setState(patch) {
  const walletChanged = patch.wallet && patch.wallet !== state.wallet;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
  if (walletChanged && typeof window !== "undefined") {
    window.dispatchEvent(new Event("gamescore-wallet-updated"));
  }
}

export function getAccount() {
  return state;
}

export function useAccount() {
  startAccount();
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}

export const googleSignInAvailable = isGoogleSignInAvailable;

// ----- guest -------------------------------------------------------------------

function showGuest(notice = null) {
  const profile = read(PROFILE_KEY, null);
  setState({
    ready: true,
    kind: "guest",
    uid: null,
    email: null,
    profile: profile ? { ...profile, accountType: "guest" } : null,
    wallet: readGuestWallet(),
    stats: readGuestStats(),
    notice: notice ?? state.notice,
  });
}

// Start (or continue) playing as a guest with this name and avatar.
export function continueAsGuest(profile) {
  const clean = { name: String(profile.name).trim().slice(0, 20), avatar: profile.avatar, accountType: "guest" };
  write(PROFILE_KEY, clean);
  write(KIND_KEY, "guest");

  const wallet = readGuestWallet();
  let notice = null;
  if (!wallet.welcomeBonusClaimed) {
    wallet.balance += WELCOME_BONUS;
    wallet.welcomeBonusClaimed = true;
    wallet.transactions.unshift({
      id: newId(),
      type: "welcome_bonus",
      amount: WELCOME_BONUS,
      description: "Welcome bonus",
      date: new Date().toISOString(),
    });
    write(WALLET_KEY, wallet);
    notice = { type: "welcome", amount: WELCOME_BONUS };
  }
  showGuest(notice);
}

// ----- Google ------------------------------------------------------------------

let firebase = null;
let watching = false;
let unsubscribers = [];

function stopWatchingUser() {
  unsubscribers.forEach((stop) => stop());
  unsubscribers = [];
}

// Guest coins and stats on this device that have not been moved to an account yet.
function guestDataToMove() {
  const wallet = read(WALLET_KEY, null);
  if (!wallet?.welcomeBonusClaimed || read(MOVED_KEY, null)) return null;
  return {
    balance: Math.max(0, Math.floor(Number(wallet.balance) || 0)),
    lastDailyClaim: wallet.lastDailyClaim ?? null,
    stats: readGuestStats(),
    profile: read(PROFILE_KEY, null),
  };
}

// Name typed on the sign-up form, used when the new account's record is created.
let pendingSignUpName = null;

// First sign-in creates the player's record with their starting coins.
async function ensureUserRecord(user) {
  const { db, store } = firebase;
  const ref = store.doc(db, "users", user.uid);
  let created = null;

  await store.runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists()) {
      created = null;
      return;
    }
    const guest = guestDataToMove();
    const balance = guest ? guest.balance : WELCOME_BONUS;
    const name = (
      pendingSignUpName ||
      guest?.profile?.name ||
      user.displayName ||
      user.email?.split("@")[0] ||
      "Player"
    ).trim().slice(0, 20);
    transaction.set(ref, {
      name,
      avatar: guest?.profile?.avatar || "😀",
      email: user.email ?? null,
      balance,
      welcomeBonusClaimed: true,
      lastDailyClaim: guest?.lastDailyClaim ?? null,
      stats: guest?.stats ?? emptyStats(),
      createdAt: store.serverTimestamp(),
    });
    transaction.set(store.doc(ref, "transactions", "welcome"), {
      type: guest ? "guest_transfer" : "welcome_bonus",
      amount: balance,
      description: guest ? "Coins moved from guest play" : "Welcome bonus",
      date: new Date().toISOString(),
    });
    created = guest ? { type: "moved", amount: balance } : { type: "welcome", amount: balance };
  });

  if (created?.type === "moved") write(MOVED_KEY, user.uid);
  return created;
}

async function attachGoogleUser(user) {
  const { db, store } = firebase;
  stopWatchingUser();

  let notice = null;
  try {
    notice = await ensureUserRecord(user);
  } catch (error) {
    console.error("Could not set up the player record:", error);
    setState({ ready: true, busy: false, kind: null });
    return;
  }

  write(KIND_KEY, "google");
  const ref = store.doc(db, "users", user.uid);
  setState({ kind: "google", uid: user.uid, email: user.email ?? null, notice: notice ?? state.notice });

  unsubscribers.push(
    store.onSnapshot(
      ref,
      (snapshot) => {
        const data = snapshot.data();
        if (!data) return;
        setState({
          ready: true,
          busy: false,
          profile: { name: data.name, avatar: data.avatar || "😀", accountType: "google", email: user.email ?? null },
          wallet: {
            ...state.wallet,
            balance: Number(data.balance) || 0,
            welcomeBonusClaimed: true,
            lastDailyClaim: data.lastDailyClaim ?? null,
          },
          stats: { ...emptyStats(), ...(data.stats ?? {}) },
        });
      },
      (error) => {
        console.error("Lost connection to your account:", error);
        setState({ ready: true, busy: false });
      }
    )
  );

  const recent = store.query(
    store.collection(ref, "transactions"),
    store.orderBy("date", "desc"),
    store.limit(RECENT_TRANSACTIONS)
  );
  unsubscribers.push(
    store.onSnapshot(
      recent,
      (snapshot) => {
        const transactions = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        setState({ wallet: { ...state.wallet, transactions } });
      },
      () => {}
    )
  );
}

async function watchGoogle() {
  if (watching) return;
  watching = true;
  firebase = await loadFirebase();
  if (!firebase) {
    watching = false;
    setState({ ready: true, kind: null });
    return;
  }
  firebase.authApi.onAuthStateChanged(firebase.auth, (user) => {
    if (user) {
      attachGoogleUser(user);
      return;
    }
    stopWatchingUser();
    if (state.kind === "google" || !state.ready) {
      write(KIND_KEY, null);
      setState({ ready: true, busy: false, kind: null, uid: null, email: null, profile: null, wallet: emptyWallet(), stats: emptyStats() });
    }
  });
}

const SIGN_IN_ERRORS = {
  "auth/unauthorized-domain": "This website isn't on the Firebase sign-in list yet (Authorized domains).",
  "auth/operation-not-allowed": "Google sign-in isn't switched on in Firebase yet.",
  "auth/network-request-failed": "No internet connection. Please try again.",
};

const EMAIL_ERRORS = {
  ...SIGN_IN_ERRORS,
  "auth/operation-not-allowed": "Email sign-in isn't switched on in Firebase yet (Authentication → Sign-in method).",
  "auth/email-already-in-use": "An account with this email already exists. Log in instead.",
  "auth/invalid-email": "Please enter a valid email address.",
  "auth/missing-password": "Please enter your password.",
  "auth/weak-password": "Use a password with at least 6 characters.",
  "auth/invalid-credential": "Wrong email or password.",
  "auth/invalid-login-credentials": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "There's no account with this email. Sign up first.",
  "auth/too-many-requests": "Too many attempts. Please wait a minute and try again.",
};

const ACCOUNTS_OFF = "Accounts aren't set up for this website yet. You can play as a guest.";

// New player: create an account with email and password. Their record (name,
// 1000 welcome coins, or their guest coins) is made on first sign-in as usual.
export async function signUpWithEmail({ name, email, password }) {
  if (!isGoogleSignInAvailable()) return { ok: false, message: ACCOUNTS_OFF };
  const cleanName = String(name ?? "").trim().slice(0, 20);
  if (!cleanName) return { ok: false, message: "Please enter your player name." };
  setState({ busy: true });
  await watchGoogle();
  const { auth, authApi } = firebase;
  pendingSignUpName = cleanName;
  try {
    const credential = await authApi.createUserWithEmailAndPassword(auth, String(email).trim(), password);
    authApi.updateProfile(credential.user, { displayName: cleanName }).catch(() => {});
    return { ok: true };
  } catch (error) {
    pendingSignUpName = null;
    setState({ busy: false });
    return { ok: false, message: EMAIL_ERRORS[error?.code] ?? "Sign up didn't work. Please try again." };
  }
}

// Returning player: log in with email and password.
export async function signInWithEmail({ email, password }) {
  if (!isGoogleSignInAvailable()) return { ok: false, message: ACCOUNTS_OFF };
  setState({ busy: true });
  await watchGoogle();
  const { auth, authApi } = firebase;
  try {
    await authApi.signInWithEmailAndPassword(auth, String(email).trim(), password);
    return { ok: true };
  } catch (error) {
    setState({ busy: false });
    return { ok: false, message: EMAIL_ERRORS[error?.code] ?? "Log in didn't work. Please try again." };
  }
}

// Email a link to choose a new password.
export async function resetPassword(email) {
  if (!isGoogleSignInAvailable()) return { ok: false, message: ACCOUNTS_OFF };
  if (!String(email ?? "").trim()) return { ok: false, message: "Enter your email address first." };
  await watchGoogle();
  const { auth, authApi } = firebase;
  try {
    await authApi.sendPasswordResetEmail(auth, String(email).trim());
    return { ok: true, message: "Check your inbox for a link to reset your password." };
  } catch (error) {
    return { ok: false, message: EMAIL_ERRORS[error?.code] ?? "Couldn't send the reset email. Please try again." };
  }
}

export async function signInWithGoogle() {
  if (!isGoogleSignInAvailable()) return { ok: false, message: "Google sign-in isn't set up for this website yet." };
  setState({ busy: true });
  await watchGoogle();
  const { auth, authApi } = firebase;
  const provider = new authApi.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await authApi.signInWithPopup(auth, provider);
    return { ok: true };
  } catch (error) {
    if (error?.code === "auth/popup-blocked" || error?.code === "auth/operation-not-supported-in-this-environment") {
      write(KIND_KEY, "google");
      await authApi.signInWithRedirect(auth, provider);
      return { ok: true };
    }
    setState({ busy: false });
    if (error?.code === "auth/popup-closed-by-user" || error?.code === "auth/cancelled-popup-request") {
      return { ok: false, message: "" };
    }
    return { ok: false, message: SIGN_IN_ERRORS[error?.code] ?? "Google sign-in didn't work. Please try again." };
  }
}

// Google players are signed out; guests go back to the sign-in screen (their
// coins stay saved on this device).
export async function signOut() {
  write(KIND_KEY, null);
  if (state.kind === "google" && firebase) {
    stopWatchingUser();
    await firebase.authApi.signOut(firebase.auth);
  }
  setState({ kind: null, uid: null, email: null, profile: null, wallet: emptyWallet(), stats: emptyStats(), notice: null });
}

// Firebase ID token proving who this player is to the online game server.
export async function getIdToken() {
  if (state.kind !== "google" || !firebase?.auth.currentUser) return null;
  try {
    return await firebase.auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

// ----- start-up ----------------------------------------------------------------

let started = false;

export function startAccount() {
  if (started) return;
  started = true;
  // Players from before accounts existed already have a guest profile.
  const kind = read(KIND_KEY, null) ?? (read(PROFILE_KEY, null) ? "guest" : null);
  if (kind === "guest") {
    write(KIND_KEY, "guest");
    showGuest();
  } else if (kind === "google" && isGoogleSignInAvailable()) {
    watchGoogle();
  } else {
    setState({ ready: true, kind: null });
  }
}

export function clearNotice() {
  if (state.notice) setState({ notice: null });
}

// ----- profile -----------------------------------------------------------------

export function updateProfile({ name, avatar }) {
  const clean = { name: String(name).trim().slice(0, 20), avatar };
  if (!clean.name) return;
  if (state.kind === "google" && firebase) {
    setState({ profile: { ...state.profile, ...clean } });
    const { db, store } = firebase;
    store.updateDoc(store.doc(db, "users", state.uid), clean).catch((error) => console.error(error));
    return;
  }
  write(PROFILE_KEY, { ...clean, accountType: "guest" });
  showGuest();
}

// ----- coins -------------------------------------------------------------------

// Change the balance by `delta` (negative to spend). `reference` makes a credit
// happen only once (e.g. one prize per match). `fields` are saved alongside.
// The change shows immediately; for Google players the database confirms it
// (and corrects the balance if another device changed it meanwhile).
export function applyWalletChange({ delta, type, description = "", reference = null, fields = {} }) {
  const value = Math.trunc(Number(delta) || 0);
  const wallet = state.kind === "guest" ? readGuestWallet() : state.wallet;

  if (!state.kind) return { success: false, message: "Sign in or play as a guest first.", wallet };
  if (value < 0 && wallet.balance < -value) {
    return { success: false, message: `You need ${-value} coins but only have ${wallet.balance}.`, wallet };
  }
  if (reference && wallet.transactions.some((item) => item.reference === reference || item.id === reference)) {
    return { success: false, message: "Already credited.", wallet };
  }

  const transaction = {
    id: reference ?? newId(),
    type,
    amount: value,
    description,
    reference,
    date: new Date().toISOString(),
  };
  const next = {
    ...wallet,
    ...fields,
    balance: wallet.balance + value,
    transactions: [transaction, ...wallet.transactions].slice(0, 200),
  };

  if (state.kind === "guest") {
    write(WALLET_KEY, next);
    setState({ wallet: next });
    return { success: true, wallet: next };
  }

  setState({ wallet: next });
  saveGoogleWalletChange(value, transaction, fields);
  return { success: true, wallet: next };
}

async function saveGoogleWalletChange(value, transaction, fields) {
  if (!firebase || !state.uid) return;
  const { db, store } = firebase;
  const ref = store.doc(db, "users", state.uid);
  const transactionRef = store.doc(ref, "transactions", transaction.id);
  try {
    await store.runTransaction(db, async (tx) => {
      const [user, existing] = await Promise.all([tx.get(ref), tx.get(transactionRef)]);
      if (existing.exists()) return; // already recorded (e.g. prize paid on another device)
      if (value < 0 && (Number(user.data()?.balance) || 0) < -value) throw new Error("Not enough coins.");
      tx.update(ref, { ...fields, balance: store.increment(value) });
      tx.set(transactionRef, transaction);
    });
  } catch (error) {
    console.warn("Coin change was not saved:", error.message);
  }
}

// ----- stats -------------------------------------------------------------------

// Each match counts once, even if this is called again (reloads, replays).
function markRecorded(key) {
  const storageKey = `${RECORDED_KEY}:${state.uid ?? "guest"}`;
  const done = read(storageKey, []);
  if (done.includes(key)) return false;
  write(storageKey, [...done, key].slice(-300));
  return true;
}

function bumpStat(field) {
  const stats = { ...state.stats, [field]: (state.stats[field] ?? 0) + 1 };
  if (state.kind === "guest") {
    write(STATS_KEY, stats);
    setState({ stats });
    return;
  }
  if (state.kind === "google" && firebase && state.uid) {
    setState({ stats });
    const { db, store } = firebase;
    store
      .updateDoc(store.doc(db, "users", state.uid), { [`stats.${field}`]: store.increment(1) })
      .catch((error) => console.warn("Stats were not saved:", error.message));
  }
}

// A match started (counts as a game played, even if the player leaves early).
export function recordGameStarted(matchKey) {
  if (state.kind && matchKey && markRecorded(`start:${matchKey}`)) bumpStat("games");
}

export function recordGameWon(matchKey) {
  if (state.kind && matchKey && markRecorded(`win:${matchKey}`)) bumpStat("wins");
}

export function winRate(stats) {
  return stats.games > 0 ? Math.round((stats.wins / stats.games) * 100) : 0;
}
