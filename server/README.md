# GameScore Rummy — Online Server

The website stays on GitHub Pages. This small Node.js server, hosted on Render, runs the online
games: it holds each room, enforces every rule with the same engine as the web
app, keeps each player's cards private and runs computer players.

```
Phones / browsers  ──HTTPS + WebSocket──▶  Render free web service (Singapore)
   (GitHub Pages)                          https://gamescore-rummy.onrender.com
```

---

## Try it on your computer first

```bash
# terminal 1 — the game server
cd server
npm install
npm start                                   # http://localhost:3001

# terminal 2 — the website, pointed at the local server
VITE_GAME_SERVER_URL=http://localhost:3001 npm run dev
```

In PowerShell, set the variable with `$env:VITE_GAME_SERVER_URL="http://localhost:3001"; npm run dev`.

Open the site in two different browsers (or one normal and one private window), create a
room in one and join it from the other.

---

## Deploy on Render (free, no card)

Total time: about 10 minutes, once. Render reads [`render.yaml`](../render.yaml) and sets
everything up.

### 1. Put the code on `main`

Render builds from GitHub, so push this work to `main` first.

### 2. Create the Render service

1. Go to <https://render.com> and click **Get Started**. Sign up with **GitHub**.
2. In the dashboard: **New → Blueprint**.
3. Connect your GitHub account if asked, and pick the **GameScore** repository.
4. Render shows the `gamescore-rummy` web service (plan **Free**). Click **Apply** / **Deploy Blueprint**.
5. Wait for the deploy to say **Live** (2–4 minutes). Copy the service address,
   e.g. `https://gamescore-rummy.onrender.com`. The name can differ if it was taken.

Check it: open `https://gamescore-rummy.onrender.com/health`. You should see `{"ok":true,...}`.

### 3. Point the website at the server

1. On GitHub: **repository → Settings → Secrets and variables → Actions → Variables → New repository variable**.
2. Name: `VITE_GAME_SERVER_URL`, value: your Render address (`https://…onrender.com`, no trailing slash).
3. Go to **Actions → Deploy GameScore to GitHub Pages → Run workflow** (or push to `main`).

### 4. Play

Open your GameScore site → **Play Rummy → Online Multiplayer → Create Room**, then tap
**Share Invitation** and send the link on WhatsApp.

---

## Google sign-in, coins and stats (Firebase)

Players sign in with Google or play as a guest. Every new player gets 1000 coins.
Google players' coins and stats are stored in Firebase (free Spark plan, no card);
guests' are stored on their device. Without the Firebase settings the game still
works, with guest play only.

### 1. Create the Firebase project

1. Go to <https://console.firebase.google.com> → **Create a project** (e.g. `gamescore-rummy`).
   Google Analytics can be turned off.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**, pick a
   support email, **Save**.
3. **Authentication → Settings → Authorized domains → Add domain**: `naveen-77-dev.github.io`.
4. **Build → Firestore Database → Create database** → location `asia-south1 (Mumbai)` →
   **Start in production mode**. Then open the **Rules** tab, paste the contents of
   [`firestore.rules`](../firestore.rules) and **Publish**.

### 2. Connect the website

1. Firebase **Project settings** (gear icon) → **Your apps** → web icon `</>` → give it a name →
   **Register app**. Copy `apiKey`, `authDomain`, `projectId` and `appId`.
2. GitHub → **Settings → Secrets and variables → Actions → Variables**, add four variables:
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_APP_ID`. These values are meant to be public; the rules protect the data.
3. Push to `main` (or run the deploy workflow). "Continue with Google" now appears.

For local testing put the same four values in a `.env.local` file next to `package.json`.

### 3. Turn on online coin rooms (optional)

Online rooms can have an entry fee; the server takes every player's fee when the match
starts and pays the whole pool to the winner, so nobody can cheat from their browser.

1. Firebase **Project settings → Service accounts → Generate new private key**. A `.json`
   file downloads. **Keep it secret and never commit it.**
2. Render → your service → **Environment** → add `FIREBASE_SERVICE_ACCOUNT` and paste the
   **whole contents** of that file as the value → **Save**. The server restarts and its log says
   `Coin rooms on`.

Without this key, online rooms are free (anyone can join, guests included).

### How coins work

| | Guest | Google player |
|---|---|---|
| Starting coins | 1000 | 1000 (or a guest's coins, moved once on first sign-in) |
| Saved | this device only | Firebase, on every device |
| vs Computer / Pass & Play | entry fee → winner takes players × fee | same |
| Online rooms | free rooms only | free rooms and coin rooms |
| Stats (games, wins, win %) | this device | Firebase |

A game counts as played when the match starts, and as a win when you win the match.

## How the free plan behaves

- **It sleeps after 15 minutes with nobody connected.** The next visitor wakes it, which takes
  about a minute; the lobby shows "Waking up the game server…" meanwhile. It never sleeps
  during a game, because players are connected.
- **Rooms live in memory.** Sleeping, redeploying or restarting clears them. Render only
  redeploys when `server/`, the rules engine or `render.yaml` changes on `main`, so website-only
  changes don't interrupt games.
- **750 free hours per month**, which covers one service running all month.

Optional: to skip the wake-up wait, create a free job at <https://cron-job.org> that opens
`https://…onrender.com/health` every 10 minutes. The server then stays awake all the time.

## Settings

Change these in Render → your service → **Environment** (the service restarts afterwards).

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | set by Render | Port the server listens on |
| `ALLOWED_ORIGINS` | `https://naveen-77-dev.github.io` | Websites allowed to connect (comma-separated) |
| `TURN_SECONDS` | `60` | Time per turn before the server plays automatically |
| `OFFLINE_TURN_SECONDS` | `20` | Time per turn for a player who has lost connection |

Logs: Render → your service → **Logs**.

## Troubleshooting

| Problem | Fix |
|---|---|
| Deploy fails | Open the deploy's log in Render. It must use the repo root with `npm ci --prefix server` and `node server/index.js`. |
| `/health` takes about a minute | Normal: the server was asleep. |
| Site says "Can't reach the game server" | Check `VITE_GAME_SERVER_URL` is exactly `https://….onrender.com` with no trailing slash, then re-run the deploy workflow. |
| Site connects from localhost but not GitHub Pages | Check `ALLOWED_ORIGINS` matches your GitHub Pages address. |

## How the game is protected

- The server decides every move with the shared rules engine. A modified browser can't cheat.
- Each player only receives their own cards. Other hands and the closed deck are sent as blank cards.
- The Wild Joker is only sent to players who have seen it under the rules.
- Players who disconnect keep their seat; if they don't return in time, the server plays for them.
  Players who leave are replaced by a computer player so the game can continue.
