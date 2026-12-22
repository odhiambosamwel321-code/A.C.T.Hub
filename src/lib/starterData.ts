import type { GuideCategory, GuideLink } from '../types/hub';

export interface StarterGuideSeed {
  id: string;
  order: number;
  title: string;
  category: GuideCategory;
  summary: string;
  envVarNames: string[];
  links: GuideLink[];
  markdown: string;
}

export interface StarterPolicySeed {
  id: string;
  order: number;
  title: string;
  category: string;
  summary: string;
  standard: string;
  consequence: string;
}

export const STARTER_GUIDES: StarterGuideSeed[] = [
  {
    id: 'starter_guide_firebase_hosting',
    order: 1,
    title: 'Firebase Hosting & Authorized Domains',
    category: 'Firebase',
    summary: 'Deploy static Vite builds to Firebase Hosting on the free Spark tier and allow Google Sign-In on live URLs.',
    envVarNames: ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID'],
    links: [
      { label: 'Firebase Hosting Docs', url: 'https://firebase.google.com/docs/hosting' },
      { label: 'Authorized Domains Guide', url: 'https://firebase.google.com/docs/auth/web/redirect-best-practices' },
    ],
    markdown: `## Overview
Static React and Vite applications deploy cleanly to **Firebase Hosting** with free HTTPS and global CDN caching.

### Checklist
1. Run \`npm run build\` locally to generate \`dist/\` with zero TypeScript errors.
2. Confirm your \`firebase.json\` points \`public\` to \`dist\` and rewrites all routes to \`/index.html\`.
3. Deploy via CLI:

\`\`\`bash
npm install -g firebase-tools
firebase login
firebase deploy --only hosting
\`\`\`

### Allow Google Sign-In
- Open **Firebase Console → Authentication → Settings → Authorized domains**.
- Add your production hostname (without \`https://\`).
- Test sign-in using an incognito window before sharing the link with Cohort 2.

> **Security Note:** Only list environment variable **names** inside cohort docs—never commit secret keys or paste values in chat.`,
  },
  {
    id: 'starter_guide_netlify_vercel',
    order: 2,
    title: 'Netlify & Vercel Static Deployment',
    category: 'Frontend',
    summary: 'Zero-server deployment workflows with SPA fallback rewrites, preview URLs, and build verification.',
    envVarNames: ['VITE_APP_URL', 'VITE_API_BASE_URL', 'NODE_VERSION'],
    links: [
      { label: 'Netlify Docs', url: 'https://docs.netlify.com/' },
      { label: 'Vercel Vite Guide', url: 'https://vercel.com/docs/frameworks/vite' },
    ],
    markdown: `## Choosing a Static Host
Both **Netlify** and **Vercel** provide free HTTPS previews for every pull request in your team repository.

### Build Settings
- **Build command:** \`npm run build\`
- **Output directory:** \`dist\`
- **SPA Rewrite:** Configure \`/* -> /index.html (200)\` so deep links never return 404.

### Environment Variables
1. Add only the required keys in the provider dashboard under **Project Settings → Environment Variables**.
2. Remember: variables prefixed with \`VITE_\` are bundled into the public browser app. **Never** put private server secrets under \`VITE_\`.
3. Trigger a clean redeploy after changing any variable name or target environment.`,
  },
  {
    id: 'starter_guide_env_hygiene',
    order: 3,
    title: 'Environment Variables & Secrets Hygiene',
    category: 'Security',
    summary: 'Rules for keeping .env files out of Git, documenting NAMES only, and rotating leaked credentials fast.',
    envVarNames: ['GEMINI_API_KEY', 'DATABASE_URL', 'SESSION_SECRET', 'VITE_PUBLIC_API_URL'],
    links: [
      { label: 'OWASP Secrets Management', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html' },
      { label: 'GitHub Secret Scanning', url: 'https://docs.github.com/en/code-security/secret-scanning' },
    ],
    markdown: `## The Golden Rule
**Commit variable NAMES in \`.env.example\`. Never commit real VALUES.**

### What Goes Where
- **\`.env.example\`**: Safe placeholder list committed to Git so teammates know what to configure.
- **\`.env.local\`**: Real local credentials, strictly listed inside \`.gitignore\`.
- **Hosting Secrets Panel**: Production runtime secrets injected securely on the server.

### If You Accidentally Commit a Secret
1. **Rotate or revoke the key immediately** in the provider console—deleting the commit alone is not enough.
2. Check repository access logs for unexpected usage.
3. Add a pre-commit check or GitHub push protection before continuing work.

> Do **not** paste API keys, service account JSON, or bearer tokens into slide decks, issues, or Deployment Library entries.`,
  },
  {
    id: 'starter_guide_firestore_rules',
    order: 4,
    title: 'Firestore Security Rules Checklist',
    category: 'Security',
    summary: 'Verify identity, email verification, strict field allowlists, PII isolation, and atomic batch writes before Demo Day.',
    envVarNames: ['FIRESTORE_DATABASE_ID', 'FIREBASE_PROJECT_ID'],
    links: [
      { label: 'Firestore Security Rules Docs', url: 'https://firebase.google.com/docs/firestore/security/get-started' },
      { label: 'Rules Testing Guide', url: 'https://firebase.google.com/docs/rules/unit-tests' },
    ],
    markdown: `## Defense in Depth
UI guards improve user experience, but **Firestore Security Rules** enforce real access control.

### Pre-Launch Audit
1. Start with a global default-deny block: \`allow read, write: if false;\`.
2. Require \`request.auth.token.email_verified == true\` before trusting email identity.
3. Enforce strict schemas using \`hasAll\` + \`hasOnly\` and check \`.size()\` on every string and array.
4. Keep PII (emails, phone numbers) out of public directory documents.
5. Guard list queries with explicit \`resource.data\` conditions rather than trusting client filters.
6. Test updates with \`affectedKeys().hasOnly([...])\` so members cannot escalate roles.`,
  },
  {
    id: 'starter_guide_ci_cd',
    order: 5,
    title: 'GitHub Actions CI & Preview Deploys',
    category: 'CI/CD',
    summary: 'Automate lint, typecheck, and production builds on every pull request targeting main.',
    envVarNames: ['GITHUB_TOKEN', 'FIREBASE_SERVICE_ACCOUNT', 'VITE_APP_ENV'],
    links: [
      { label: 'GitHub Actions Docs', url: 'https://docs.github.com/en/actions' },
      { label: 'Firebase Action', url: 'https://github.com/FirebaseExtended/action-hosting-deploy' },
    ],
    markdown: `## Automated Quality Gate
Protect your \`main\` branch by verifying every pull request automatically before merging.

### Recommended Pipeline
1. **Install** dependencies with \`npm ci\`.
2. **Typecheck** with \`npm run lint\` (\`tsc --noEmit\`).
3. **Build** the production bundle with \`npm run build\`.
4. **Preview** the built app on a temporary URL so reviewers test real UI flows.

### Team Discipline
- Require at least one teammate review before merging to \`main\`.
- Keep PRs small and focused on a single feature or bug fix.
- Tag Demo Day releases so rolling back takes seconds if needed.`,
  },
  {
    id: 'starter_guide_demo_day',
    order: 6,
    title: 'Demo Day Submission & Rollback Playbook',
    category: 'Cohort',
    summary: 'End-to-end preparation checklist for AngilsTech Cohort 2 slide decks, slot booking, live demos, and safe fallbacks.',
    envVarNames: ['VITE_DEMO_MODE_URL', 'VITE_STATUS_PAGE_URL'],
    links: [
      { label: 'Google Slides', url: 'https://slides.google.com/' },
      { label: 'Cohort Git Guidelines', url: 'https://docs.github.com/en/get-started/using-git' },
    ],
    markdown: `## Before Your Slot
1. **Book exactly one slot** per team in **Presentation Events** at least 24 hours ahead.
2. **Submit your slide deck** in **Teams & Slides** and verify the link opens without requiring login.
3. Freeze feature changes **2 hours before Demo Day**—test only on production URL.

### Live Demo Backup Plan
- Open all needed tabs 10 minutes before your slot in EAT.
- Record a 90-second backup screen capture in case Wi-Fi drops.
- Keep your browser zoomed to \`110%\` so code and charts remain crisp from the back row.

### During Present Mode
- Watch the timer warning at **1 minute remaining**.
- Lead with the user problem, show the live working flow, then cover architecture and next milestone.`,
  },
];

export const STARTER_POLICIES: StarterPolicySeed[] = [
  {
    id: 'starter_policy_standups',
    order: 1,
    title: 'Weekly Standups & Async Updates',
    category: 'Attendance & Cadence',
    summary: 'Consistent presence and proactive async updates keep every team aligned across Cohort 2.',
    standard:
      'Members attend scheduled standups, workshops, and reviews on time (EAT). When an unavoidable conflict arises, notify your team lead and admin at least 2 hours in advance so your record can be reviewed for Excused status. Note: 3 late arrivals automatically count as 1 weighted absence.',
    consequence:
      '1 weighted absence triggers a Check-In Warning; 2 weighted absences trigger a formal Action Plan with your lead; 3 or more weighted absences escalate to Cohort Admin review.',
  },
  {
    id: 'starter_policy_code_review',
    order: 2,
    title: 'Pull Request & Code Review Standards',
    category: 'Engineering Quality',
    summary: 'No unreviewed direct pushes to main; every PR must build cleanly and explain what changed.',
    standard:
      'Work on feature branches and open pull requests with a clear summary, screenshot or test notes, and passing lint/build checks. Teammates respond to review requests within 24 hours with respectful, actionable feedback.',
    consequence:
      'Direct pushes that break main must be reverted immediately. Repeated missed reviews or skipped checks result in a team process retrospective during the weekly review.',
  },
  {
    id: 'starter_policy_demo_readiness',
    order: 3,
    title: 'Presentation & Demo Day Readiness',
    category: 'Presentations',
    summary: 'Teams lock one slot per event and submit tested slide decks before presentations begin.',
    standard:
      'Each team books at most one slot per Presentation Event, submits their slide deck via C.T.Hub before the deadline, and tests all links from an external/incognito session. Once submitted, decks stay locked unless reopened by an admin.',
    consequence:
      'Teams without a confirmed slot or working deck link move to the end of the waitlist or present during the follow-up review session.',
  },
  {
    id: 'starter_policy_integrity_security',
    order: 4,
    title: 'Academic Integrity & Secret Hygiene',
    category: 'Security & Ethics',
    summary: 'Zero tolerance for stolen code, leaked credentials, or unauthorized access attempts.',
    standard:
      'Attribute external libraries, tutorials, and starter templates clearly. Store environment variable NAMES only in C.T.Hub guides, never expose member emails outside admin workflows, and never commit API keys or passwords to Git.',
    consequence:
      'Leaked keys must be rotated immediately with written confirmation. Deliberate security bypasses, data scraping, or plagiarism trigger immediate account suspension pending admin review.',
  },
];
