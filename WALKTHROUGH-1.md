# 🔥 Borealis Backend — Complete Setup Walkthrough
## "Explain it like I've never done this before"

---

## First: What Are We Even Building?

Right now your setup looks like this:

```
YOUR CURRENT SETUP (everything on Netlify):

  [Your Browser]
       │
       ▼
  [Netlify] ──── serves your HTML files
       │           (pyro-intelligence.html, etc.)
       │
       └──── Browser talks DIRECTLY to NASA, NOAA, ECCC
             (API keys visible in your HTML source code)
             (half the feeds get CORS blocked)
```

What we're building:

```
THE NEW SETUP (Netlify + Railway):

  [Your Browser]
       │
       ▼
  [Netlify] ──── still serves your HTML files (nothing changes here)
       │
       ▼
  [Railway] ──── NEW: a small Node.js server that:
       │           • hides your API keys
       │           • caches NASA FIRMS data
       │           • makes the AI copilot smarter
       │           • no CORS problems ever again
       │
       ▼
  [NASA, NOAA, ECCC, Anthropic] ──── Railway talks to them FOR you
```

**Three services, three jobs:**
- **GitHub** = where your code lives (like a filing cabinet)
- **Railway** = runs your backend server 24/7 (like a computer that never sleeps)
- **Netlify** = serves your website (you already have this)

---

## Step 1: Get a GitHub Account (if you don't have one)

**What is GitHub?** It's where developers store code. Railway will READ your code
from GitHub and run it. Think of it as Dropbox but for code.

1. Go to **https://github.com**
2. Click **Sign Up**
3. Use your email: `PaleBishop@proton.me`
4. Pick a username (e.g., `PaleBishop` or whatever you want)
5. Verify your email

**You now have a GitHub account.** ✅

---

## Step 2: Create a New Repository on GitHub

A "repository" (repo) is just a folder on GitHub that holds your project.

1. Once logged into GitHub, click the **+** icon in the top-right corner
2. Click **"New repository"**
3. Fill in:
   - **Repository name:** `borealis-ai-backend`
   - **Description:** `Backend server for Borealis Intelligence Platform`
   - **Visibility:** Select **Private** (this has API keys in the example file)
   - **DO NOT** check "Add a README" (we already have one)
   - **DO NOT** check "Add .gitignore" (we already have one)
4. Click **"Create repository"**

GitHub will show you an empty repo page with instructions. **Leave this tab open.**
You'll need the URL it shows you, which looks like:
```
https://github.com/YOUR_USERNAME/borealis-ai-backend.git
```

---

## Step 3: Upload the Backend Files to GitHub

You have two options here. Pick whichever is easier for you:

### Option A: Upload via GitHub's Website (Easiest — No Terminal Needed)

1. On your empty repo page, you'll see a link that says **"uploading an existing file"** — click it
2. **Drag and drop ALL the files** I gave you into the upload area:
   ```
   server.js
   package.json
   package-lock.json
   .env.example
   .gitignore
   Dockerfile
   Procfile
   railway.json
   README.md
   borealis-backend-connector.js
   ```
3. **IMPORTANT:** You also need the `routes/` folder with 3 files inside:
   ```
   routes/data-proxy.js
   routes/chat.js
   routes/alerts.js
   ```
   ⚠️ GitHub's web uploader doesn't handle folders well. You may need to:
   - First upload the root files and commit
   - Then click **"Add file"** → **"Create new file"**
   - Type `routes/data-proxy.js` as the filename (the slash creates the folder)
   - Paste the contents of data-proxy.js
   - Repeat for `routes/chat.js` and `routes/alerts.js`

4. At the bottom, type a commit message like: `Initial upload`
5. Click **"Commit changes"**

### Option B: Upload via Terminal (Faster If You're Comfortable)

If you have Git installed on your computer:

```bash
# 1. Create a folder and put all the downloaded files in it
mkdir borealis-ai-backend
cd borealis-ai-backend

# (copy/move all the downloaded files into this folder)
# Make sure routes/ subfolder exists with the 3 .js files

# 2. Initialize git
git init
git add -A
git commit -m "Borealis AI Backend v2.0"

# 3. Connect to your GitHub repo (replace YOUR_USERNAME)
git remote add origin https://github.com/YOUR_USERNAME/borealis-ai-backend.git
git branch -M main
git push -u origin main
```

It'll ask for your GitHub username and password.
(If GitHub asks for a "token" instead of password, see the note at the bottom.)

---

## Step 4: Verify Your GitHub Repo

Go to `https://github.com/YOUR_USERNAME/borealis-ai-backend`

You should see ALL these files:

```
borealis-ai-backend/
├── routes/
│   ├── alerts.js          ✅
│   ├── chat.js            ✅
│   └── data-proxy.js      ✅
├── .env.example            ✅
├── .gitignore              ✅
├── Dockerfile              ✅
├── Procfile                ✅
├── README.md               ✅
├── borealis-backend-connector.js  ✅
├── package-lock.json       ✅
├── package.json            ✅
├── railway.json            ✅
└── server.js               ✅
```

**If you see all of those, your GitHub repo is ready.** ✅

---

## Step 5: Connect Railway to GitHub

Now we tell Railway to grab the code from GitHub and run it.

1. Go to **https://railway.com** and log in
2. Click **"New Project"** (big button, top-right area)
3. Click **"Deploy from GitHub Repo"**
4. Railway will ask to connect to your GitHub account:
   - Click **"Configure GitHub App"**
   - Select your GitHub account
   - Choose **"Only select repositories"**
   - Pick **borealis-ai-backend**
   - Click **"Install & Authorize"**
5. Back in Railway, you'll now see your repo listed
6. Click on **borealis-ai-backend**

Railway will immediately try to build and deploy. **It will FAIL** — that's expected!
It fails because it doesn't have your API keys yet. That's Step 6.

---

## Step 6: Add Your API Keys to Railway

This is where you tell Railway your secret keys. These are stored securely —
they never appear in your code or on GitHub.

1. In your Railway project, click on the **service** (the purple box that appeared)
2. Click the **"Variables"** tab (top of the panel)
3. Click **"+ New Variable"** and add EACH of these one at a time:

```
┌─────────────────────────────────────────────────────────────────────┐
│  Variable Name          │  Value                                    │
├─────────────────────────┼─────────────────────────────────────────── │
│  ANTHROPIC_API_KEY      │  sk-ant-YOUR-KEY-FROM-ANTHROPIC           │
│  NASA_FIRMS_MAP_KEY     │  e2a17a0d2eb318010aec6d90b24e840d         │
│  ALLOWED_ORIGINS        │  https://pyro-borealis-firewatch.com,     │
│                         │  https://pyro-boeralis-firewatch.com      │
│  CLAUDE_MODEL           │  claude-sonnet-4-5-20250514               │
│  NODE_ENV               │  production                               │
└─────────────────────────────────────────────────────────────────────┘
```

**Where do I get the ANTHROPIC_API_KEY?**
→ Go to https://console.anthropic.com
→ Sign up or log in
→ Go to "API Keys" in the left sidebar
→ Click "Create Key"
→ Copy it — it starts with `sk-ant-api03-...`
→ You'll need to add billing (minimum $5 credit to start)

> ⚠️ For ALLOWED_ORIGINS: type both domains in ONE value, separated by a comma,
> NO spaces around the comma:
> `https://pyro-borealis-firewatch.com,https://pyro-boeralis-firewatch.com`

4. After adding all variables, Railway will **automatically redeploy**
5. Wait 30-60 seconds for the build to finish

---

## Step 7: Verify Railway Is Running

1. In your Railway project, look at the **"Deployments"** tab
2. You should see a green checkmark ✅ with "Deployed"
3. Now click **"Settings"** tab → scroll to **"Networking"** section
4. Click **"Generate Domain"**
   - Railway gives you a URL like: `borealis-ai-backend-production.up.railway.app`
   - **COPY THIS URL** — you need it for the next step

5. **Test it!** Open a new browser tab and go to:
   ```
   https://YOUR-RAILWAY-URL.up.railway.app/api/health
   ```

   You should see:
   ```json
   {
     "status": "operational",
     "platform": "Borealis AI Backend",
     "version": "2.0.0"
   }
   ```

**If you see that JSON, your backend is LIVE.** ✅ 🎉

---

## Step 8: Connect Your Netlify Site to Railway

This is the final wiring step. You're telling Netlify:
"When the browser asks for `/api/anything`, forward it to Railway."

1. Go to your **Netlify dashboard** (https://app.netlify.com)
2. Click on your site (`pyro-borealis-firewatch.com`)
3. You need to edit your `netlify.toml` file

### Where is netlify.toml?

It's in your **Netlify site's GitHub repo** (the one with your HTML files,
NOT the backend repo we just created). You already have one — I can see it
in your project files.

### What to add:

Open `netlify.toml` and add these lines. Put them AFTER the `[build]` section
but you can put them anywhere among the other `[[redirects]]` blocks:

**⚠️ Replace `YOUR-RAILWAY-URL` with your actual Railway URL from Step 7!**

```toml
# ─── Borealis Backend (Railway) ──────────────────────
[[redirects]]
  from = "/api/chat"
  to = "https://YOUR-RAILWAY-URL.up.railway.app/api/chat"
  status = 200
  force = true

[[redirects]]
  from = "/api/data/*"
  to = "https://YOUR-RAILWAY-URL.up.railway.app/api/data/:splat"
  status = 200
  force = true

[[redirects]]
  from = "/api/alerts/*"
  to = "https://YOUR-RAILWAY-URL.up.railway.app/api/alerts/:splat"
  status = 200
  force = true

[[redirects]]
  from = "/api/health"
  to = "https://YOUR-RAILWAY-URL.up.railway.app/api/health"
  status = 200
  force = true
```

### How to edit netlify.toml:

**If your Netlify site deploys from GitHub:**
1. Go to the GitHub repo that has your Borealis HTML files
2. Find `netlify.toml`, click on it
3. Click the pencil icon (✏️) to edit
4. Add the redirect lines above
5. Commit the changes
6. Netlify auto-redeploys

**If you deploy to Netlify manually (drag-and-drop):**
1. Edit `netlify.toml` on your computer
2. Add the redirect lines
3. Re-deploy to Netlify (drag the folder again, or use Netlify CLI)

### ⚠️ IMPORTANT: Remove the OLD /api/chat redirect

Your current `netlify.toml` has this old redirect that points to a
Netlify Function:

```toml
[[redirects]]
  from = "/api/chat"
  to = "/.netlify/functions/chat"
  status = 200
```

**DELETE that old one** and replace it with the new Railway one above.
You can't have two redirects for the same path.

---

## Step 9: Test the Full Pipeline

Open your browser and test these URLs on YOUR domain:

```
https://pyro-borealis-firewatch.com/api/health
```
→ Should show `"status": "operational"` (this proves Netlify→Railway works)

```
https://pyro-borealis-firewatch.com/api/data/firms/status
```
→ Should show FIRMS key status + data availability

```
https://pyro-borealis-firewatch.com/api/data/aqhi
```
→ Should show AQHI station data from ECCC

```
https://pyro-borealis-firewatch.com/api/alerts/communities
```
→ Should list the 23 monitored communities

**If all of those work, the full pipeline is operational!** ✅ ✅ ✅

The chat widget on your Borealis pages should now be working through Railway
instead of the old Netlify Function — and it now has LIVE data awareness.

---

## The Big Picture (What Lives Where)

```
╔═══════════════════════════════════════════════════════════════╗
║                     YOUR SETUP                                ║
╠═══════════════════════════════════════════════════════════════╣
║                                                               ║
║  GITHUB (code storage)                                        ║
║  ├── Repo 1: your-borealis-site/                             ║
║  │   ├── index.html                                          ║
║  │   ├── pyro-intelligence.html                              ║
║  │   ├── thor-intelligence.html                              ║
║  │   ├── ... all your module HTML files                      ║
║  │   ├── borealis-chat.js                                    ║
║  │   ├── netlify.toml  ← has redirects pointing to Railway   ║
║  │   └── (deploys to NETLIFY)                                ║
║  │                                                            ║
║  └── Repo 2: borealis-ai-backend/     ← NEW                 ║
║      ├── server.js                                           ║
║      ├── routes/data-proxy.js                                ║
║      ├── routes/chat.js                                      ║
║      ├── routes/alerts.js                                    ║
║      └── (deploys to RAILWAY)                                ║
║                                                               ║
║  NETLIFY (serves website)                                     ║
║  └── pyro-borealis-firewatch.com                             ║
║      ├── Serves HTML/JS/CSS to browsers                      ║
║      └── Forwards /api/* requests to Railway                 ║
║                                                               ║
║  RAILWAY (runs backend)                                       ║
║  └── borealis-ai-backend-production.up.railway.app           ║
║      ├── Holds all API keys (never visible to browsers)      ║
║      ├── Caches FIRMS/AQHI/EIA data                          ║
║      ├── Runs AI copilot with live data context              ║
║      └── Monitors fire proximity to 23 communities           ║
║                                                               ║
╚═══════════════════════════════════════════════════════════════╝

When a user visits your site:

  1. Browser loads HTML from Netlify       (your-site.com)
  2. Chat widget POSTs to /api/chat        (your-site.com/api/chat)
  3. Netlify forwards it to Railway        (railway-app/api/chat)
  4. Railway calls Anthropic API           (api.anthropic.com)
  5. Response flows back: Railway→Netlify→Browser
```

---

## Troubleshooting

### "Railway deploy failed"
→ Check the **Deploy Logs** tab in Railway. Common causes:
  - Missing environment variables (Step 6)
  - Files not uploaded correctly (check the routes/ folder exists)
  - Typo in a filename

### "Netlify shows 404 for /api/health"
→ The redirect in netlify.toml isn't working. Check:
  - Did you replace `YOUR-RAILWAY-URL` with your actual Railway domain?
  - Did you add `force = true` on each redirect?
  - Did you delete the old `/api/chat` redirect that pointed to `/.netlify/functions/chat`?
  - Redeploy Netlify after editing netlify.toml

### "CORS error in browser console"
→ Your Railway ALLOWED_ORIGINS doesn't include your domain. In Railway Variables, make sure it's:
  `https://pyro-borealis-firewatch.com,https://pyro-boeralis-firewatch.com`
  (no spaces, no trailing slash)

### "Chat widget says 'AI service configuration error'"
→ Your ANTHROPIC_API_KEY is wrong or expired. Check it at console.anthropic.com.
  Make sure you copied the full key starting with `sk-ant-`

### "FIRMS data returns errors"
→ The NASA_FIRMS_MAP_KEY may have expired. Test it directly:
  `https://firms.modaps.eosdis.nasa.gov/mapkey/status/e2a17a0d2eb318010aec6d90b24e840d`
  If it's dead, get a new one at https://firms.modaps.eosdis.nasa.gov/api/area/

---

## GitHub Personal Access Token (if git push asks for one)

GitHub stopped accepting passwords for git push in 2021. If it asks for a
"token" instead of your password:

1. Go to https://github.com/settings/tokens
2. Click **"Generate new token (classic)"**
3. Name it: `borealis`
4. Check the **"repo"** scope
5. Click **"Generate token"**
6. **Copy the token** (starts with `ghp_...`)
7. Use this token instead of your password when git push asks

---

## What You Just Built

You now have a production backend that:

✅ **Hides all API keys** — your FIRMS MAP_KEY, Anthropic key, EIA key are
   NEVER visible to anyone visiting your site

✅ **Caches satellite data** — instead of 15-20 NASA API calls every time
   someone loads Pyro, the server caches it for 5 minutes. One fetch
   serves ALL visitors.

✅ **Makes the AI actually smart** — the chat copilot now SEES live fire
   hotspot counts, AQHI readings, and sensor status when answering questions.
   "What fires should I worry about?" gets a real answer with real numbers.

✅ **Monitors 23 communities** — the alert engine watches for fire detections
   near Fort McMurray, Kamloops, Paradise, Lahaina, and 19 other fire-prone
   locations including First Nations communities.

✅ **Kills CORS forever** — the built-in proxy handles every gov feed that
   blocks direct browser access. No more blank WMS tiles because of CORS.

Estimated cost: **~$17-40/month** with the cheaper AI model (Haiku),
or **$65-160/month** with the premium model (Sonnet).
