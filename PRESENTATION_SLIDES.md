---
marp: true
theme: default
paginate: true
backgroundColor: #0B1120
color: #F8FAFC
---

<!-- Slide 1: Title -->
# AngilsTech C.T.Hub
### Cohort 2 Digital Workspace · Africa/Nairobi (EAT / UTC+3)

One unified hub for onboarding, voting, teams, Demo Day scheduling, deployment guides, attendance, and governance.

- **Built with:** React 19 · TypeScript · Tailwind CSS v4 · Firebase Auth & Firestore
- **Security:** Hardened Cloud Firestore Rules enforced server-side

> **Speaker Note:** Welcome everyone to the AngilsTech C.T.Hub showcase. Today we'll walk through how Cohort 2 collaborates, presents, and ships safely from a single workspace.

---

<!-- Slide 2: Problem & Vision -->
## Why AngilsTech C.T.Hub?

Scattered chats, spreadsheets, and slide links slow down student cohorts.

- **Before:** Lost links, double-booked demo slots, manual attendance math, leaked env values.
- **After:** One source of truth in EAT, automated fairness rules, and zero-secret documentation.

> **Speaker Note:** Every feature solves a real friction point our cohort faces weekly—from picking project ideas to presenting on Demo Day.

---

<!-- Slide 3: Access & Security Architecture -->
## Verified Onboarding & Role-Based Security

- **Google Sign-In Only** (`email_verified == true`)
- **Two Join Paths:**
  - **7-Day One-Time Invite Token** (exact email match → instant `active`)
  - **Verified `@gmail.com` Self-Signup** (starts `pending` until admin approves)
- **Non-Gmail without invite?** Rejected cleanly at the gate.
- **PII Isolation:** Emails stay private in `/users_private/{uid}`. Public `/directory/{uid}` exposes **zero emails**.
- **Server-Enforced Rules:** Default-deny `firestore.rules` with strict `hasAll`/`hasOnly` schemas & URL validation.

> **Speaker Note:** Security isn't just hidden buttons in the UI—every write, role change, vote cap, and slot booking is validated by Firestore rules on Google's servers.

---

<!-- Slide 4: Dashboard & Cohort Identity -->
## Branded Dashboard & Highlight Reel

- **angilsTech™ Trademark Identity** woven cleanly across sidebar, sign-in portal, dashboard, Teams & Slides, and Present Mode.
- **Alternating Highlight Reel:** Smooth 6.5s video-style cross-fade between the **Cohort 2 group photo** and the **Demo Day stage**, with manual switch & Play/Pause controls.
- **Live EAT Command View:** Pinned weekly focus, open voting countdowns, team status, and personal attendance standing.
- **Accessible Dark & Light Mode** with persistent toggle.

> **Speaker Note:** The dashboard grounds every member immediately: this week's focus, our Cohort 2 builders, upcoming Demo Day, and any ballot needing action.

---

<!-- Slide 5: Voting Rounds -->
## Fair, Time-Boxed Voting Rounds

- Members submit **project proposals** with summaries and safe `http(s)` repo links.
- **Capped Ballots** (1–5 votes per member) enforced in Firestore rules.
- **Lazy Auto-Close:** Rounds automatically lock the moment `closesAt` passes.
- **Ranked Results & Winner Confirmation** by Cohort Admin.

> **Speaker Note:** Voting rounds eliminate chat-poll bias. Members see live countdowns, cast capped votes, and admins confirm winning topics transparently.

---

<!-- Slide 6: Teams, Slides & Demo Day -->
## Teams, Slide Decks & Atomic Demo Day Slots

- **Teams & Slides:** Roster management (up to 10 members), repo & live demo links, `draft` → `submitted` (locked) → admin `reopened` workflow.
- **Atomic 1-Slot-Per-Team Booking:** Firestore transactions + `team_bookings` lock docs prevent double-booking even under simultaneous clicks.
- **Full-Screen Present Mode:** Distraction-free `#070C17` stage, live countdown timer (1-min amber warning, expired alert), and shortcuts (`←`/`→`, `Space`, `Esc`).

> **Speaker Note:** Two teams racing for the last slot can never overwrite each other—Firestore guarantees atomicity. And on stage, Present Mode keeps every talk right on schedule.

---

<!-- Slide 7: Deployment Library & Secret Hygiene -->
## Deployment Library & 6 Starter Guides

Track `production`, `staging`, and `preview` deployments with **env-var NAMES only**—never real keys or values.

1. Firebase Hosting & Authorized Domains
2. Netlify & Vercel Static Deployment
3. Environment Variables & Secrets Hygiene
4. Firestore Security Rules Checklist
5. GitHub Actions CI & Preview Deploys
6. Demo Day Submission & Rollback Playbook

> **Speaker Note:** Guides render through a sanitized Markdown reader that blocks unsafe HTML and only permits `http://` or `https://` URLs.

---

<!-- Slide 8: Community, Standards & Attendance -->
## Directory, Availability, Policies & Attendance

- **PII-Free Member Directory:** Filter by track, role, skills, and bio—no exposed emails.
- **Weekly EAT Availability Grid:** 7 days × Morning / Afternoon / Evening with automatic best-overlap rankings.
- **4 Starter Team Policies:** Standups, PR & Code Review, Demo Readiness, Academic Integrity & Secret Hygiene.
- **Automated Attendance Standing** (`3 lates = 1 weighted absence`):
  - `0` Good Standing · `1` Check-In Warning · `2` Action Plan · `3+` Escalated

> **Speaker Note:** Teams find the best meeting window in seconds, policies stay transparent, and attendance standings calculate automatically and fairly.

---

<!-- Slide 9: Admin Console & Developer Workflow -->
## Admin Console & VS Code / Git Workflow

**Admin Controls:**
- Approvals queue · 7-day invite generator/revoker · Role & profile editor · One-click Starter Kit seeder

**Daily VS Code Terminal Workflow:**
```bash
npm install          # install dependencies
npm run dev          # run locally at http://localhost:3000
npm run lint         # TypeScript check
npx eslint firestore.rules
npm run build        # production bundle -> dist/
```

**Branch & Pull Request Flow:**
```bash
git checkout -b feat/your-change
git add . && git commit -m "feat: describe update"
git push -u origin feat/your-change
gh pr create --base main
```

> **Speaker Note:** Everything runs cleanly on free tiers (Firebase Spark + Hosting / Netlify / Vercel) and ships through reviewed GitHub Pull Requests.

---

<!-- Slide 10: Live Demo & Q&A -->
## Thank You — Questions & Live Demo

**AngilsTech C.T.Hub · Cohort 2**
- **Timezone:** `Africa/Nairobi` (EAT / UTC+3)
- **Hosting Cost:** $0/month on free tiers
- **Docs:** See `README.md` for full VS Code, Firebase & Git commands

*Ready to demo live!*
