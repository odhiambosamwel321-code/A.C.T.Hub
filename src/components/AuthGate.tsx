import { useState } from 'react';
import { Clock, KeyRound, LogOut, Moon, RefreshCw, ShieldAlert, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { TRACKS } from '../lib/utils';
import { Button, ErrorBanner, Field, Input, Select } from './Ui';
import { BrandLogo } from './BrandLogo';

const HERO_IMAGE = '/src/assets/images/signin_hub_hero_1797890590547.jpg';

export function AuthGate() {
  const {
    firebaseUser,
    accessState,
    pendingInviteToken,
    setPendingInviteToken,
    authError,
    clearAuthError,
    busy,
    signInWithGoogle,
    redeemInvitation,
    requestGmailAccess,
    logout,
    refreshProfile,
    theme,
    toggleTheme,
  } = useAuth();

  const [inviteInput, setInviteInput] = useState(pendingInviteToken);
  const [selectedTrack, setSelectedTrack] = useState<string>(TRACKS[0]);
  const [heroBroken, setHeroBroken] = useState(false);

  if (accessState === 'loading') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 p-6">
        <div className="w-8 h-8 rounded-full border-2 border-teal-500/30 border-t-teal-500 animate-spin mb-4" />
        <p className="text-sm text-slate-600 dark:text-slate-400">Checking cohort access…</p>
      </div>
    );
  }

  // Signed-in status gates (Pending / Suspended / Needs Onboarding / Domain Rejected / Unverified)
  if (firebaseUser && accessState !== 'signed_out') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800/80">
          <BrandLogo variant="wordmark" size="sm" />
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label="Toggle color theme">
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void logout()}>
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </Button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 space-y-6">
            {authError && <ErrorBanner message={authError} onDismiss={clearAuthError} />}

            {accessState === 'pending' && (
              <>
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400 text-sm font-medium">
                    <Clock className="w-4 h-4" />
                    Awaiting admin approval
                  </div>
                  <h1 className="text-2xl font-semibold tracking-tight">Your access request is in review</h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Signed in as <span className="font-medium text-slate-900 dark:text-slate-100">{firebaseUser.email}</span>.
                    Your Cohort 2 profile starts as pending until an administrator approves it.
                  </p>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Already approved? Refresh your status below.
                  </p>
                  <Button onClick={() => void refreshProfile()} disabled={busy}>
                    <RefreshCw className="w-4 h-4" />
                    Check approval status
                  </Button>
                </div>
              </>
            )}

            {accessState === 'suspended' && (
              <>
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-red-600 dark:text-red-400 text-sm font-medium">
                    <ShieldAlert className="w-4 h-4" />
                    Account suspended
                  </div>
                  <h1 className="text-2xl font-semibold tracking-tight">Access is currently paused</h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Your account ({firebaseUser.email}) cannot access Cohort 2 modules right now. Reach out to the Cohort Admin for reinstatement.
                  </p>
                </div>
              </>
            )}

            {accessState === 'unverified' && (
              <>
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400 text-sm font-medium">
                    <ShieldAlert className="w-4 h-4" />
                    Email verification required
                  </div>
                  <h1 className="text-2xl font-semibold tracking-tight">Verify your Google email</h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    AngilsTech C.T.Hub requires a verified Google email address before granting cohort access.
                  </p>
                </div>
              </>
            )}

            {accessState === 'needs_onboarding' && (
              <>
                <div className="space-y-1.5">
                  <h1 className="text-2xl font-semibold tracking-tight">Join AngilsTech Cohort 2</h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Signed in as <span className="font-medium text-slate-900 dark:text-slate-100">{firebaseUser.email}</span>.
                    Enter a 7-day invitation token for instant active access, or request approval as a verified @gmail.com student.
                  </p>
                </div>

                <Field label="Primary track">
                  <Select value={selectedTrack} onChange={(e) => setSelectedTrack(e.target.value)}>
                    {TRACKS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </Select>
                </Field>

                <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <Field
                    label="Option 1: Redeem 7-day invitation token"
                    hint="Exact email match required — activates immediately."
                  >
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value)}
                        placeholder="inv_..."
                        className="font-mono text-xs"
                      />
                      <Button
                        disabled={busy || !inviteInput.trim()}
                        onClick={() => void redeemInvitation(inviteInput, selectedTrack)}
                      >
                        <KeyRound className="w-4 h-4" />
                        Activate
                      </Button>
                    </div>
                  </Field>
                </div>

                <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Option 2: Self-register with @gmail.com
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Starts as pending until an administrator approves your account.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void requestGmailAccess(selectedTrack)}
                  >
                    Request cohort access
                  </Button>
                </div>
              </>
            )}

            {accessState === 'domain_rejected' && (
              <>
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400 text-sm font-medium">
                    <ShieldAlert className="w-4 h-4" />
                    Invitation required
                  </div>
                  <h1 className="text-2xl font-semibold tracking-tight">Domain not eligible for self-signup</h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Self-registration is restricted to verified <span className="font-mono text-xs">@gmail.com</span> accounts.
                    Your account (<span className="font-medium text-slate-900 dark:text-slate-100">{firebaseUser.email}</span>)
                    needs a 7-day one-time invitation token from the Cohort Admin.
                  </p>
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <Field label="Primary track">
                    <Select value={selectedTrack} onChange={(e) => setSelectedTrack(e.target.value)}>
                      {TRACKS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="7-day invitation token">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value)}
                        placeholder="inv_..."
                        className="font-mono text-xs"
                      />
                      <Button
                        disabled={busy || !inviteInput.trim()}
                        onClick={() => void redeemInvitation(inviteInput, selectedTrack)}
                      >
                        <KeyRound className="w-4 h-4" />
                        Verify & Join
                      </Button>
                    </div>
                  </Field>
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    );
  }

  // Signed-out split editorial landing screen
  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <div className="lg:col-span-7 relative hidden lg:flex flex-col justify-between p-10 overflow-hidden bg-[#0F172A]">
        {!heroBroken && (
          <img
            src={HERO_IMAGE}
            alt="AngilsTech Cohort 2 engineering studio overlooking Nairobi at dusk"
            referrerPolicy="no-referrer"
            onError={() => setHeroBroken(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/95 via-[#0B1120]/55 to-[#0B1120]/45"
          aria-hidden="true"
        />
        <div className="relative z-10 flex items-center justify-between">
          <BrandLogo variant="trademark" size="md" inverted />
        </div>
        <div className="relative z-10 max-w-xl space-y-4">
          <p className="text-xs font-medium tracking-wide text-teal-300">
            Cohort 2 · Africa/Nairobi (EAT)
          </p>
          <h1 className="text-4xl font-semibold leading-tight text-white [text-wrap:balance]">
            One focused workspace for voting, teams, demo days, and shipping together.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-lg">
            Coordinate weekly standups in East Africa Time, cast capped project votes, lock presentation slots atomically, and keep deployment documentation free of secrets.
          </p>
        </div>
      </div>

      <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 bg-white dark:bg-[#0B1120]">
        <div className="flex items-center justify-between">
          <BrandLogo variant="wordmark" size="sm" className="lg:hidden" />
          <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <BrandLogo variant="mark" size="sm" />
            <span>Cohort access portal</span>
          </div>
          <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label="Toggle color theme">
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>
        </div>

        <div className="w-full max-w-md mx-auto py-10 space-y-6">
          <div className="space-y-2">
            <h2 className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              Sign in to Cohort 2
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Use Google Sign-In. Students with a 7-day invitation token activate immediately; verified <span className="font-mono text-xs">@gmail.com</span> accounts enter the admin approval queue.
            </p>
          </div>

          {authError && <ErrorBanner message={authError} onDismiss={clearAuthError} />}

          <div className="space-y-4">
            <Field
              label="Optional 7-day invitation token"
              hint="Paste before signing in if you received an invite link or code."
            >
              <Input
                value={inviteInput}
                onChange={(e) => {
                  setInviteInput(e.target.value);
                  setPendingInviteToken(e.target.value.trim());
                }}
                placeholder="inv_..."
                className="font-mono text-xs"
              />
            </Field>

            <Button
              className="w-full py-2.5 text-sm font-semibold"
              disabled={busy}
              onClick={() => void signInWithGoogle()}
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.73h5.27c-.23 1.24-.94 2.29-2 2.99v2.48h3.23c1.89-1.74 2.98-4.3 2.98-7.35 0-.6-.06-1.18-.17-1.74l-.13-.11Z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 22c2.7 0 4.96-.9 6.61-2.43l-3.23-2.48c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.24v2.56A10 10 0 0 0 12.17 22Z"
                />
                <path
                  fill="currentColor"
                  d="M6.58 13.93a6.03 6.03 0 0 1 0-3.86V7.51H3.24a10 10 0 0 0 0 8.98l3.34-2.56Z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 5.95c1.47 0 2.79.51 3.82 1.5l2.87-2.87A9.97 9.97 0 0 0 12.17 2a10 10 0 0 0-8.93 5.51l3.34 2.56c.79-2.36 2.99-4.12 5.59-4.12Z"
                />
              </svg>
              {busy ? 'Opening Google Sign-In…' : 'Continue with Google'}
            </Button>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            <p>Access policy: verified @gmail.com or matching 7-day invitation token.</p>
            <p>Role-based permissions are enforced in Firestore security rules.</p>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-500">
          AngilsTech Cohort 2 · East Africa Time (UTC+3)
        </p>
      </div>
    </div>
  );
}
