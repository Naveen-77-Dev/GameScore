# GameScore Rummy — Online Server

The website stays on GitHub Pages. This small Node.js server runs the online
games: it holds each room, enforces every rule with the same engine as the web
app, keeps each player's cards private and runs computer players.

```
Phones / browsers  ──HTTPS + WebSocket──▶  Caddy (HTTPS)  ──▶  Node server (port 3001)
   (GitHub Pages)                          on your Oracle VM in Hyderabad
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

## Deploy on Oracle Cloud Always Free (Hyderabad)

Total time: about 30 minutes, once.

### 0. Put the code on `main`

The server downloads the code from GitHub, so merge this work into `main` first.

### 1. Create the Oracle account

1. Go to <https://www.oracle.com/cloud/free/> and sign up.
2. Choose **India South (Hyderabad)** as the **home region**. This can't be changed later.
3. A card is needed for identity verification. Always Free resources are not charged.

### 2. Create the virtual machine

1. In the Oracle console: **Compute → Instances → Create instance**.
2. Name: `gamescore-rummy`.
3. **Image:** Canonical Ubuntu 24.04 (or 22.04).
4. **Shape:** click *Change shape* and pick one marked **Always Free-eligible**:
   - **Ampere VM.Standard.A1.Flex** with 1 OCPU and 6 GB memory (recommended), or
   - **VM.Standard.E2.1.Micro** (smaller, but plenty for friends' games).
5. **Networking:** keep "Create new virtual cloud network" and make sure
   **Assign a public IPv4 address** is on.
6. **SSH keys:** choose *Generate a key pair* and **download the private key**. Keep it safe.
7. Click **Create** and wait until it says *Running*. Copy the **Public IP address**.

If you see **"Out of capacity"**, try another availability domain, the other free shape,
or try again later. Free capacity in a region fills up from time to time.

### 3. Open the web ports in Oracle's network

1. On the instance page, click the **Subnet** link, then the **Default Security List**.
2. **Add Ingress Rules** twice:

   | Source CIDR | IP Protocol | Destination Port |
   |---|---|---|
   | `0.0.0.0/0` | TCP | `80` |
   | `0.0.0.0/0` | TCP | `443` |

### 4. Get a free web address (needed for HTTPS)

GitHub Pages uses HTTPS, and browsers only allow secure connections from it, so the server needs
a name with a certificate.

1. Go to <https://www.duckdns.org> and sign in.
2. Create a sub-domain, e.g. `gamescore-rummy` → `gamescore-rummy.duckdns.org`.
3. Paste your VM's **public IP** into the *current ip* box and click **update ip**.

### 5. Connect to the VM

From PowerShell on Windows (replace the key path and IP):

```powershell
ssh -i C:\Users\you\Downloads\ssh-key.key ubuntu@YOUR_PUBLIC_IP
```

If Windows complains the key file is too open, run this once and try again:

```powershell
icacls C:\Users\you\Downloads\ssh-key.key /inheritance:r /grant:r "$($env:USERNAME):(R)"
```

### 6. Install everything with one script

On the VM (replace the domain with yours):

```bash
curl -fsSL https://raw.githubusercontent.com/Naveen-77-Dev/GameScore/main/server/deploy/setup-oracle.sh -o setup.sh
sudo DOMAIN=gamescore-rummy.duckdns.org bash setup.sh
```

The script installs Node.js 22, the game server (as a service that restarts by itself),
and Caddy, which gets a free HTTPS certificate automatically. It also opens ports 80/443
in the VM's own firewall.

Check it: open `https://gamescore-rummy.duckdns.org/health` in your browser.
You should see `{"ok":true,...}`. The first visit can take a minute while the certificate is issued.

### 7. Point the website at the server

1. On GitHub: **repository → Settings → Secrets and variables → Actions → Variables → New repository variable**.
2. Name: `VITE_GAME_SERVER_URL`, value: `https://gamescore-rummy.duckdns.org`.
3. Go to **Actions → Deploy GameScore to GitHub Pages → Run workflow** (or push to `main`).

### 8. Play

Open your GameScore site → **Play Rummy → Online Multiplayer → Create Room**, then tap
**Share Invitation** and send the link on WhatsApp. Friends who open the link land
straight on the join screen with the code filled in.

---

## Everyday commands (on the VM)

```bash
sudo systemctl status rummy-server               # is it running?
sudo journalctl -u rummy-server -f               # live logs
sudo bash /opt/gamescore/server/deploy/update.sh # deploy the latest code from main
```

Updating restarts the server, which ends games in progress, so update when nobody is playing.

## Settings

Set these in `/etc/systemd/system/rummy-server.service`, then run
`sudo systemctl daemon-reload && sudo systemctl restart rummy-server`.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3001` | Port the server listens on (Caddy forwards HTTPS to it) |
| `ALLOWED_ORIGINS` | `https://naveen-77-dev.github.io` | Websites allowed to connect (comma-separated) |
| `TURN_SECONDS` | `60` | Time per turn before the server plays automatically |
| `OFFLINE_TURN_SECONDS` | `20` | Time per turn for a player who has lost connection |

## Troubleshooting

| Problem | Fix |
|---|---|
| `/health` doesn't load | Check the ingress rules (step 3) and that DuckDNS has the right IP. Check `sudo systemctl status caddy`. |
| Site says "Can't reach the game server" | Check `VITE_GAME_SERVER_URL` is exactly `https://…` with no trailing slash, then re-run the deploy workflow. |
| Works on PC, not on a friend's phone | The phone must open the GitHub Pages site (https), not a local address. |
| Server stopped | `sudo journalctl -u rummy-server -n 100` shows why. It restarts automatically. |
| VM disappeared after weeks of no use | Oracle can reclaim idle Always Free VMs. Upgrading the account to *Pay As You Go* keeps Always Free resources free and stops idle reclamation. |

## How the game is protected

- The server decides every move with the shared rules engine. A modified browser can't cheat.
- Each player only receives their own cards. Other hands and the closed deck are sent as blank cards.
- The Wild Joker is only sent to players who have seen it under the rules.
- Players who disconnect keep their seat; if they don't return in time, the server plays for them.
  Players who leave are replaced by a computer player so the game can continue.
