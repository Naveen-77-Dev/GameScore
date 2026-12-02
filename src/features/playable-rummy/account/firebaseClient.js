// Firebase (Google sign-in + the Firestore database that holds Google players'
// coins and stats). The settings come from the build (see .env.example); without
// them the game simply offers guest play.
//
// Firebase is loaded on demand, so guests never download it.

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export function isGoogleSignInAvailable() {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

let loading = null;

export function loadFirebase() {
  if (!isGoogleSignInAvailable()) return Promise.resolve(null);
  loading ??= Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore")]).then(
    ([appModule, authModule, firestoreModule]) => {
      const app = appModule.initializeApp(config);
      return {
        auth: authModule.getAuth(app),
        db: firestoreModule.getFirestore(app),
        authApi: authModule,
        store: firestoreModule,
      };
    }
  );
  return loading;
}
