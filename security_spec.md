# AngilsTech C.T.Hub — Security Specification (Phase 0)

## 1. Data Invariants
1. **Bootstrapped Admin**: Only `onyangosamwel219@gmail.com` with `email_verified == true` OR a UID present in `/admins/{uid}` is recognized as an admin.
2. **Domain & Invitation Gate**:
   - Self-registration requires `request.auth.token.email_verified == true` and an `@gmail.com` email suffix; status MUST start as `pending` and role MUST be `member`.
   - Any other email domain MUST possess an unexpired, unrevoked, unused `/invitations/{token}` whose `emailLower` matches their verified email, and MUST atomically mark that invitation used (`used == true`, `usedByUid == uid`) via `writeBatch` / `runTransaction`.
   - No user may self-assign `role: 'admin'`, `role: 'lead'`, or `status: 'active'` without a valid invitation or admin authority.
3. **PII Isolation**: `/directory/{uid}` NEVER stores `email`, `phone`, or other PII. Email lives solely in `/users_private/{uid}`, readable only by `uid == request.auth.uid` or `isAdmin()`.
4. **Master Gate & Active Membership**: Non-admin reads/writes on cohort modules (`voting_rounds`, `teams`, `slide_submissions`, `events`, `guides`, `deployments`, `availability`, `policies`, `attendance_sessions`, `attendance_records`, `hub_config`) require an active `/directory/{request.auth.uid}` document (`status == 'active'`).
5. **Voting Integrity**: One ballot per member per round at `/voting_rounds/{roundId}/votes/{uid}`, only while round is `open` and `request.time < closesAt`, with `proposalIds.size() <= maxVotesPerMember`. Winner confirmation is admin-only.
6. **Atomic 1-Slot-Per-Team-Per-Event**: Booking `/events/{eventId}/slots/{slotId}` MUST atomically create `/events/{eventId}/team_bookings/{teamId}` pointing to the same `slotId` (`getAfter` verified). Releasing must clear both atomically.
7. **Slide Submission Workflow**: Only `draft` or `reopened` submissions may be edited/submitted by team members; `submitted` decks are locked until an admin reopens them.
8. **Safe Links & Env Var Names Only**: URLs stored in client/rules must match `^https?://` (or empty string). Deployment guides and entries accept env-var names only, never values.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Spoof**: `auth.email = "onyangosamwel219@gmail.com", email_verified = false` attempts write to `/hub_config/main` → `PERMISSION_DENIED`.
2. **Self-Admin Escalation**: New user writes `/directory/{uid}` with `role: "admin", status: "active"` → `PERMISSION_DENIED`.
3. **Non-Gmail Self-Registration**: Verified `@example.com` user without invitation creates `/directory/{uid}` → `PERMISSION_DENIED`.
4. **Expired/Revoked Token Redemption**: User tries to join `active` referencing an expired or revoked `/invitations/{token}` → `PERMISSION_DENIED`.
5. **Shadow Field Injection (Ghost Key)**: Active member updates `/directory/{uid}` adding `{ "isVerified": true }` → `PERMISSION_DENIED`.
6. **PII Snooping**: Active student attempts `get` or `list` on another user's `/users_private/{otherUid}` → `PERMISSION_DENIED`.
7. **Pending Member Scraping**: Pending `@gmail.com` user tries to `list` `/directory`, `/teams`, or `/voting_rounds` → `PERMISSION_DENIED`.
8. **Ballot Stuffing / Late Vote**: Member writes `/voting_rounds/{roundId}/votes/{uid}` after `closesAt` or with `proposalIds.size() > maxVotesPerMember` → `PERMISSION_DENIED`.
9. **Double Booking Slot**: Team already holding a lock at `/events/{eventId}/team_bookings/{teamId}` tries to book a second slot in the same event → `PERMISSION_DENIED`.
10. **Non-Atomic Slot Hijack**: Member updates `/events/{eventId}/slots/{slotId}` with `teamId` without creating `/team_bookings/{teamId}` in the same transaction → `PERMISSION_DENIED`.
11. **Editing Submitted Slide Deck**: Team member edits `/slide_submissions/{id}` while `status == "submitted"` → `PERMISSION_DENIED`.
12. **Path/Value Poisoning**: User creates document with 1KB junk ID or `javascript:alert(1)` URL or fake client timestamp `createdAt != request.time` → `PERMISSION_DENIED`.
