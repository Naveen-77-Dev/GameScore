// Google players' coins for online coin rooms, kept in the same Firestore
// database the website uses (users/{uid}, users/{uid}/transactions).
//
// The server is the only one that takes entry fees and pays prizes in online
// games, so nobody can cheat by changing their browser.
//
// Turned on by the FIREBASE_SERVICE_ACCOUNT environment variable: the whole
// JSON key file from Firebase → Project settings → Service accounts →
// Generate new private key. Without it, online rooms are free to play.

let db = null;
let auth = null;
let FieldValue = null;

export async function initAccounts() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    console.log("Coin rooms off: FIREBASE_SERVICE_ACCOUNT is not set.");
    return false;
  }
  try {
    const credentials = JSON.parse(raw);
    const { initializeApp, cert } = await import("firebase-admin/app");
    const firestore = await import("firebase-admin/firestore");
    const { getAuth } = await import("firebase-admin/auth");
    const app = initializeApp({ credential: cert(credentials) });
    db = firestore.getFirestore(app);
    FieldValue = firestore.FieldValue;
    auth = getAuth(app);
    console.log(`Coin rooms on (Firebase project ${credentials.project_id}).`);
    return true;
  } catch (error) {
    console.error("Coin rooms off: FIREBASE_SERVICE_ACCOUNT could not be used:", error.message);
    return false;
  }
}

export const coinsEnabled = () => Boolean(db);

// Who is this? Returns the Google player's uid, or null for guests / bad tokens.
export async function verifyPlayer(idToken) {
  if (!auth || typeof idToken !== "string" || idToken.length < 20 || idToken.length > 4096) return null;
  try {
    const decoded = await auth.verifyIdToken(idToken);
    return decoded.uid;
  } catch {
    return null;
  }
}

export async function getBalance(uid) {
  if (!db || !uid) return 0;
  const snapshot = await db.collection("users").doc(uid).get();
  return Number(snapshot.data()?.balance) || 0;
}

const transactionDoc = (uid, id) => db.collection("users").doc(uid).collection("transactions").doc(id);

// Take the entry fee from every paying player at once: if anyone is short,
// nobody is charged. `payers` is [{ uid, name }]; `reference` identifies the match.
export async function chargeEntryFees(payers, fee, reference) {
  if (!db) throw new Error("Coin rooms aren't set up on this server.");
  const refs = payers.map((payer) => db.collection("users").doc(payer.uid));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(...refs);
    snapshots.forEach((snapshot, index) => {
      const balance = Number(snapshot.data()?.balance) || 0;
      if (!snapshot.exists || balance < fee) {
        throw new Error(`${payers[index].name} doesn't have ${fee} coins for the entry fee.`);
      }
    });
    const date = new Date().toISOString();
    refs.forEach((ref, index) => {
      transaction.update(ref, { balance: FieldValue.increment(-fee) });
      transaction.set(transactionDoc(payers[index].uid, `${reference}-entry`), {
        type: "match_entry",
        amount: -fee,
        description: "Online match entry fee",
        reference: `${reference}-entry`,
        date,
      });
    });
  });
}

// Pay the prize pool to the winner, once per match.
export async function payPrize(uid, amount, reference) {
  if (!db || !uid || amount <= 0) return false;
  const ref = db.collection("users").doc(uid);
  const prizeRef = transactionDoc(uid, `${reference}-prize`);
  let paid = false;
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(prizeRef);
    if (existing.exists) return;
    transaction.update(ref, { balance: FieldValue.increment(amount) });
    transaction.set(prizeRef, {
      type: "match_win",
      amount,
      description: "Online match prize pool",
      reference: `${reference}-prize`,
      date: new Date().toISOString(),
    });
    paid = true;
  });
  return paid;
}
