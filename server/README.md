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
