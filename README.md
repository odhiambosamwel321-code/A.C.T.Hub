# AngilsTech C.T.Hub — Cohort 2 Workspace

**AngilsTech C.T.Hub** is a responsive, mobile-first collaboration hub for **AngilsTech Cohort 2** operating in **East Africa Time (`Africa/Nairobi` / EAT, UTC+3)**. It combines Google Sign-In authentication, invite-token onboarding, time-boxed voting rounds, team and slide management, atomic Demo Day slot booking with a full-screen Present Mode, a secret-free Deployment Library with 6 starter guides, a PII-free Member Directory, weekly EAT availability scheduling, team policies, attendance standing tracking, and an Admin Console — all secured by hardened Cloud Firestore Security Rules.

---

## Highlights & Features

### Branding & Visual Experience
- **angilsTech™ Trademark Identity** featured across the sidebar, mobile drawer, sign-in portal, Dashboard Pinned Focus card, Teams & Slides banner, Present Mode header, and favicon.
- **Alternating Highlight Reel (Dashboard):** Smooth Ken Burns video-style reel alternating every 6.5 seconds between the Cohort 2 team group photo and the Demo Day banner, with manual slide switcher and Play/Pause controls.
- **Dark & Light Mode:** Deep midnight/slate dark theme (`#0B1120` / `#0F172A`) and crisp light theme with persistent toggle and high contrast.
- **Live EAT Clock & Countdowns:** `tabular-nums` monospace timestamps synced to `Africa/Nairobi`.

### Core Workspace Modules
1. **Dashboard** — Pinned weekly focus (admin editable), alternating Cohort 2 / Demo Day highlight reel, open voting round countdowns, personal team summary, and attendance standing.
2. **Voting Rounds** — Time-boxed proposals, capped ballots (1–5 votes per member), lazy auto-close when `closesAt` passes, ranked results, and admin winner confirmation.
3. **Teams & Slide Submissions** — Editorial Cohort 2 group banner, team rosters (up to 10 members), repo/demo links, and `draft` / `submitted` (locked) / `reopened` slide workflows.
4. **Presentation Events & Slots** — Sequential EAT slot generation, **atomic 1-slot-per-team-per-event booking** enforced via Firestore transactions and lock docs (`team_bookings`), plus a **Full-Screen Present Mode** with countdown timer, 1-minute warning, and keyboard shortcuts (`ArrowLeft`/`ArrowRight`, `Space`, `Esc`).
5. **Deployment Library & 6 Starter Guides** — Track team deployments (`production`, `staging`, `preview`) with **env-var NAMES only** warning and a sanitized Markdown guide reader:
   - Firebase Hosting & Authorized Domains
   - Netlify & Vercel Static Deployment
   - Environment Variables & Secrets Hygiene
   - Firestore Security Rules Checklist
   - GitHub Actions CI & Preview Deploys
   - Demo Day Submission & Rollback Playbook

### Community & Standards
6. **PII-Free Member Directory** — Search/filter active members by track, role, skills, and bio with **no member emails exposed**.
7. **Weekly EAT Availability Scheduler** — Interactive 7 days × 3 periods (Morning / Afternoon / Evening EAT) grid with best-overlap rankings.
8. **Team Policies** — Ordered cohort standards and consequences with 4 starter policies (Standups, PR & Code Review, Demo Day Readiness, Academic Integrity & Secret Hygiene).
9. **Attendance Tracking** — Session roll call (`present`, `late`, `excused`, `absent`) with automatic standing calculation (**3 lates = 1 weighted absence**):
   - `0` → **Good Standing**
   - `1` → **Check-In Warning**
   - `2` → **Action Plan**
   - `3+` → **Escalated**

### Access Control & Admin Console
- **Google Sign-In Only** (verified email required).
- **Bootstrapped Admin:** Configured admin email initializes automatically as active `admin`.
- **Two Join Paths:**
  - **7-day one-time invitation token** (exact email match, immediately active).
  - **Self-registration with `@gmail.com`** (starts as `pending` until admin approves).
- **Admin Console:** Approvals queue, 7-day invitation creation/copy/revocation, role management (`member` / `lead` / `admin`), profile editor, and one-click starter kit seeding.
- **Defense in Depth:** Default-deny `firestore.rules` with strict `hasAll`/`hasOnly` schemas, length bounds, safe `http(s)` URL checks, PII isolation (`/users_private`), and query-matched list predicates.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| UI Framework | React 19, TypeScript, Vite |
| Styling | Tailwind CSS v4 |
| Icons | Lucide React |
| Auth & Database | Firebase Authentication (Google Sign-In) & Cloud Firestore |
| Rules Linting | ESLint + `@firebase/eslint-plugin-security-rules` |

---

## Project Structure

```text
├── public/
│   ├── assets/aistudio/                # Uploaded angilsTech logo & Cohort 2 group photo
│   └── AngilsTech_CTHub_Presentation.html  # Printable/browser slide deck
├── src/
│   ├── assets/images/                  # Sign-in & Demo Day visuals
│   ├── components/                     # AppShell, AuthGate, BrandLogo, Ui, SafeMarkdown, ErrorBoundary
│   ├── contexts/                       # AuthContext (Google Sign-In, invite tokens, theme)
│   ├── lib/                            # firebase.ts, starterData.ts, utils.ts
│   ├── types/                          # Shared TypeScript interfaces & limits (hub.ts)
│   └── views/                          # All 10 app modules (Dashboard, Voting, Teams, Events, etc.)
├── .env.example                        # Environment variable NAMES only (never commit secrets)
├── eslint.config.js                    # Firestore security rules ESLint config
├── firebase-applet-config.json         # Firebase project & database configuration
├── firebase-blueprint.json             # Firestore schema blueprint
├── firestore.rules                     # Hardened Cloud Firestore security rules
├── PRESENTATION_SLIDES.md              # Markdown slide deck (Marp / Slides / Notion ready)
├── package.json                        # Scripts & dependencies
└── README.md                           # This guide
```

---

## Prerequisites

- **Node.js** `v20+` (includes `npm`)
- **Git** (`git --version`)
- **VS Code** (recommended)
- A Google account for Firebase Sign-In

> **Important for local testing:** Add `localhost` to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works at `http://localhost:3000`.

---

## VS Code Terminal Commands

Open the integrated terminal in VS Code with `` Ctrl + ` `` (Windows/Linux) or `` Cmd + ` `` (macOS).

### 1. First-Time Setup & Run Locally
```bash
# Check installed tools
node -v
npm -v
git --version

# Install all project dependencies
npm install

# Start the development server (runs at http://localhost:3000)
npm run dev
```

### 2. Verify Code, Rules & Production Build
```bash
# TypeScript type-check (catches syntax, missing imports, type errors)
npm run lint

# Lint Firestore security rules
npx eslint firestore.rules

# Build production bundle into dist/
npm run build

# Preview the production build locally
npm run preview

# Clean build output directory
npm run clean
```

### 3. Updating Packages & Project Code
```bash
# Check which dependencies have newer versions
npm outdated

# Update a specific package safely (example)
npm install firebase@latest

# Reinstall cleanly if node_modules feels broken
rm -rf node_modules package-lock.json
npm install

# Rebuild & verify after updating
npm run lint && npm run build
```

### 4. Deploying with Firebase CLI (Optional Free Hosting)
```bash
# Install Firebase CLI globally (one-time)
npm install -g firebase-tools

# Sign in to Firebase
firebase login

# Initialize hosting if no firebase.json exists (public dir: dist, SPA rewrite: Yes)
firebase init hosting

# Build and deploy website only
npm run build
firebase deploy --only hosting

# Deploy Firestore security rules only (after editing firestore.rules)
npx eslint firestore.rules
firebase deploy --only firestore:rules

# Deploy both hosting and rules together
npm run build && firebase deploy --only hosting,firestore:rules
```

---

## Git Commands: Tracking Changes, Pushes & Pull Requests

### 1. Initial Setup (One-Time per Machine)
```bash
git config --global user.name "Your Full Name"
git config --global user.email "your-email@gmail.com"
git config --list
```

### 2. Clone or Connect a Repository
```bash
# Option A: Clone an existing GitHub repo
git clone https://github.com/YOUR_USERNAME/YOUR_REPO.git
cd YOUR_REPO

# Option B: Initialize Git in a downloaded/exported folder
git init
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git remote -v
```

### 3. Daily Workflow: Track, Stage & Commit Changes
```bash
# Check modified, staged, and untracked files
git status

# Review exact line-by-line changes before staging
git diff

# Stage specific files
git add README.md src/views/DashboardView.tsx

# Or stage all safe tracked/untracked changes (respects .gitignore)
git add .

# Double-check what is staged (confirm no .env or secret files!)
git diff --cached --name-only

# Commit with a clear, descriptive message
git commit -m "feat: update Dashboard reel and add README documentation"

# View recent commit history
git log --oneline -n 10
```

### 4. Sync with Remote (`fetch`, `pull`, `push`)
```bash
# Download latest remote info without changing local files
git fetch origin

# Pull latest changes from main
git checkout main
git pull origin main

# Push your current branch to GitHub (first time sets upstream)
git push -u origin your-branch-name

# Subsequent pushes on the same branch
git push
```

### 5. Feature Branch & Pull Request Workflow (Recommended for Cohort 2)
Never push unreviewed changes directly to `main`.

```bash
# 1. Start from an up-to-date main branch
git checkout main
git pull origin main

# 2. Create and switch to a new feature branch
git checkout -b feat/update-brand-reel

# 3. Make edits, then verify locally
npm run lint
npm run build

# 4. Stage and commit
git status
git add .
git commit -m "feat: refine Cohort 2 alternating highlight reel"

# 5. Push your feature branch
git push -u origin feat/update-brand-reel
```

#### Creating & Merging a Pull Request (PR)
- **Via GitHub Website:** Open your repository on GitHub → click **Compare & pull request** → write a summary & verification checklist → request a teammate review → click **Create pull request**.
- **Via GitHub CLI (`gh`) in VS Code Terminal:**
  ```bash
  # Check GitHub CLI login (one-time: gh auth login)
  gh auth status

  # Create a Pull Request from your branch
  gh pr create --base main --head feat/update-brand-reel \
    --title "Refine Cohort 2 highlight reel" \
    --body "Summary of changes, screenshots, and verified npm run lint + npm run build."

  # View open PRs and check status
  gh pr list
  gh pr status

  # Checkout a teammate's PR locally to test/review
  gh pr checkout 12

  # Merge PR after approval and delete the merged branch
  gh pr merge 12 --squash --delete-branch
  ```

### 6. Keeping a Branch Up to Date & Resolving Conflicts
```bash
# Bring latest main changes into your feature branch
git fetch origin
git merge origin/main

# If conflicts occur:
# 1. Open conflicted files in VS Code and choose Accept Current / Incoming / Both
# 2. Verify app compiles: npm run lint && npm run build
# 3. Stage resolved files and finish the merge commit:
git add .
git commit -m "chore: resolve merge conflicts with main"
git push
```

### 7. Helpful Safety Commands (Stash, Undo & Cleanup)
```bash
# Temporarily save unfinished work so you can switch branches
git stash
git stash list
git stash pop

# Unstage a file without losing edits
git restore --staged path/to/file

# Discard local unsaved changes in a specific file (careful!)
git restore path/to/file

# Safely undo a pushed commit by creating a new revert commit
git revert <commit-hash>

# List all local and remote branches
git branch -a

# Delete a local branch that has already been merged
git branch -d feat/update-brand-reel
```

---

## Security & Secret Hygiene Checklist

- Commit **only** variable **NAMES** in `.env.example` — never real API keys, tokens, or passwords.
- `.env*` files (except `.env.example`) are ignored by `.gitignore`.
- Never put private server secrets inside `VITE_*` variables (Vite bundles `VITE_*` into public client code).
- Keep member email addresses strictly in `users_private/{uid}` (never inside `directory/{uid}`).
- If a secret is ever committed by mistake, **rotate/revoke it immediately** in the provider console before rewriting history.

---

## Presentation Slide Decks Included

- **`PRESENTATION_SLIDES.md`** — Copy-ready Markdown deck for Marp, Slidev, Notion, Google Slides, or PowerPoint.
- **`public/AngilsTech_CTHub_Presentation.html`** — Interactive browser-ready slide deck with keyboard navigation (`←`/`→`), speaker notes toggle, and **Print / Save as PDF** button. When running locally, open:
  `http://localhost:3000/AngilsTech_CTHub_Presentation.html`
