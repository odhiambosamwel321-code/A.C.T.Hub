import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatUserFacingError,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  COHORT_NAME,
  type DirectoryProfile,
  type Invitation,
} from '../types/hub';
import { safeHref, tsToMs } from '../lib/utils';

type AccessState =
  | 'loading'
  | 'signed_out'
  | 'unverified'
  | 'needs_onboarding'
  | 'pending'
  | 'suspended'
  | 'domain_rejected'
  | 'active';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: DirectoryProfile | null;
  accessState: AccessState;
  isAdmin: boolean;
  isLeadOrAdmin: boolean;
  pendingInviteToken: string;
  setPendingInviteToken: (token: string) => void;
  authError: string | null;
  clearAuthError: () => void;
  busy: boolean;
  signInWithGoogle: () => Promise<void>;
  redeemInvitation: (token: string, track?: string) => Promise<boolean>;
  requestGmailAccess: (track?: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

function getInitialTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem('cthub_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

function getInitialInvite(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('invite') || '').trim();
  } catch {
    return '';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<DirectoryProfile | null>(null);
  const [hasAdminMarker, setHasAdminMarker] = useState(false);
  const [accessState, setAccessState] = useState<AccessState>('loading');
  const [pendingInviteToken, setPendingInviteTokenState] = useState<string>(getInitialInvite);
  const pendingInviteRef = useRef<string>(pendingInviteToken);
  const setPendingInviteToken = useCallback((token: string) => {
    pendingInviteRef.current = token;
    setPendingInviteTokenState(token);
  }, []);
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('cthub_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loadUserState = useCallback(
    async (user: User, inviteHint?: string) => {
      if (!user.email || !user.emailVerified) {
        setProfile(null);
        setHasAdminMarker(false);
        setAccessState('unverified');
        return;
      }

      const emailLower = user.email.toLowerCase();
      const isBootstrapAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL;
      const isGmail = emailLower.endsWith('@gmail.com');

      try {
        const dirRef = doc(db, 'directory', user.uid);
        const dirSnap = await getDoc(dirRef);

        if (dirSnap.exists()) {
          const data = dirSnap.data() as DirectoryProfile;
          setProfile(data);

          let adminDocExists = false;
          try {
            const adminSnap = await getDoc(doc(db, 'admins', user.uid));
            adminDocExists = adminSnap.exists();
          } catch {
            adminDocExists = false;
          }

          if (isBootstrapAdmin && !adminDocExists) {
            const batch = writeBatch(db);
            batch.set(doc(db, 'admins', user.uid), {
              uid: user.uid,
              grantedByUid: user.uid,
              createdAt: serverTimestamp(),
            });
            await batch.commit();
            adminDocExists = true;
          }

          setHasAdminMarker(adminDocExists || isBootstrapAdmin);

          if (isBootstrapAdmin || adminDocExists || data.status === 'active') {
            setAccessState('active');
          } else if (data.status === 'pending') {
            setAccessState('pending');
          } else {
            setAccessState('suspended');
          }
          return;
        }

        // First-time sign-in: Bootstrapped admin auto-provisions immediately
        if (isBootstrapAdmin) {
          const batch = writeBatch(db);
          const photo = safeHref(user.photoURL || '') || '';
          const displayName = (user.displayName || 'Cohort Admin').slice(0, 120);
          batch.set(doc(db, 'admins', user.uid), {
            uid: user.uid,
            grantedByUid: user.uid,
            createdAt: serverTimestamp(),
          });
          batch.set(doc(db, 'directory', user.uid), {
            uid: user.uid,
            displayName,
            photoUrl: photo,
            cohort: COHORT_NAME,
            track: 'Cloud & DevOps',
            role: 'admin',
            status: 'active',
            teamId: '',
            skills: ['Leadership', 'Architecture'],
            bio: 'AngilsTech Cohort 2 Administrator.',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'users_private', user.uid), {
            uid: user.uid,
            email: user.email,
            joinedVia: 'bootstrap_admin',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();

          const freshDir = await getDoc(dirRef);
          setProfile(freshDir.data() as DirectoryProfile);
          setHasAdminMarker(true);
          setAccessState('active');
          return;
        }

        // If user arrived with an invitation token, attempt to redeem automatically
        const token = (inviteHint ?? pendingInviteRef.current).trim();
        if (token) {
          const redeemed = await performInviteRedemption(user, token, 'Full-Stack Web');
          if (redeemed) return;
        }

        // No directory profile yet
        setProfile(null);
        setHasAdminMarker(false);
        if (isGmail) {
          setAccessState('needs_onboarding');
        } else {
          setAccessState('domain_rejected');
        }
      } catch (err) {
        setAuthError(formatUserFacingError(err));
        setAccessState('signed_out');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pendingInviteToken],
  );

  const performInviteRedemption = useCallback(
    async (user: User, rawToken: string, track: string): Promise<boolean> => {
      const token = rawToken.trim();
      if (!token || !/^[a-zA-Z0-9_-]{16,128}$/.test(token)) {
        setAuthError('Invitation token format is invalid. Check the code and try again.');
        return false;
      }
      const userEmailLower = (user.email || '').toLowerCase();
      if (!user.email || !user.emailVerified) {
        setAuthError('A verified Google email is required to redeem an invitation.');
        return false;
      }

      try {
        const invRef = doc(db, 'invitations', token);
        const invSnap = await getDoc(invRef);
        if (!invSnap.exists()) {
          setAuthError('This invitation token was not found or does not match your signed-in email.');
          return false;
        }
        const inv = invSnap.data() as Invitation;
        if (inv.emailLower !== userEmailLower) {
          setAuthError('This invitation is assigned to a different email address.');
          return false;
        }
        if (inv.used) {
          setAuthError('This invitation token has already been used.');
          return false;
        }
        if (inv.revoked) {
          setAuthError('This invitation token was revoked by an administrator.');
          return false;
        }
        if (tsToMs(inv.expiresAt) <= Date.now()) {
          setAuthError('This 7-day invitation token has expired. Ask an admin for a fresh invite.');
          return false;
        }

        const photo = safeHref(user.photoURL || '') || '';
        const displayName = (user.displayName || userEmailLower.split('@')[0]).slice(0, 120);

        const batch = writeBatch(db);
        batch.set(doc(db, 'directory', user.uid), {
          uid: user.uid,
          displayName,
          photoUrl: photo,
          cohort: COHORT_NAME,
          track: track.slice(0, 80) || 'Full-Stack Web',
          role: 'member',
          status: 'active',
          teamId: '',
          skills: [],
          bio: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users_private', user.uid), {
          uid: user.uid,
          email: user.email,
          joinedVia: 'invitation',
          invitationToken: token,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(invRef, {
          used: true,
          usedByUid: user.uid,
          usedAt: serverTimestamp(),
        });
        await batch.commit();

        // Clear ?invite= query param once redeemed
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('invite');
          window.history.replaceState({}, '', url.toString());
        } catch {
          // ignore
        }

        const freshDir = await getDoc(doc(db, 'directory', user.uid));
        setProfile(freshDir.data() as DirectoryProfile);
        setHasAdminMarker(false);
        setAuthError(null);
        setPendingInviteToken('');
        setAccessState('active');
        return true;
      } catch (err) {
        const msg = formatUserFacingError(err);
        setAuthError(msg);
        return false;
      }
    },
    [],
  );

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setHasAdminMarker(false);
        setAccessState('signed_out');
        return;
      }
      setAccessState('loading');
      void loadUserState(user);
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  }, []);

  const redeemInvitation = useCallback(
    async (token: string, track = 'Full-Stack Web') => {
      if (!firebaseUser) {
        setPendingInviteToken(token.trim());
        await signInWithGoogle();
        return false;
      }
      setAuthError(null);
      setBusy(true);
      try {
        return await performInviteRedemption(firebaseUser, token, track);
      } finally {
        setBusy(false);
      }
    },
    [firebaseUser, performInviteRedemption, signInWithGoogle],
  );

  const requestGmailAccess = useCallback(
    async (track = 'Full-Stack Web') => {
      if (!firebaseUser || !firebaseUser.email || !firebaseUser.emailVerified) {
        setAuthError('Please sign in with a verified @gmail.com Google account.');
        return false;
      }
      const emailLower = firebaseUser.email.toLowerCase();
      if (!emailLower.endsWith('@gmail.com')) {
        setAuthError('Self-registration is limited to verified @gmail.com accounts. Use a 7-day invitation token instead.');
        setAccessState('domain_rejected');
        return false;
      }
      setAuthError(null);
      setBusy(true);
      try {
        const photo = safeHref(firebaseUser.photoURL || '') || '';
        const displayName = (firebaseUser.displayName || emailLower.split('@')[0]).slice(0, 120);
        const batch = writeBatch(db);
        batch.set(doc(db, 'directory', firebaseUser.uid), {
          uid: firebaseUser.uid,
          displayName,
          photoUrl: photo,
          cohort: COHORT_NAME,
          track: track.slice(0, 80) || 'Full-Stack Web',
          role: 'member',
          status: 'pending',
          teamId: '',
          skills: [],
          bio: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users_private', firebaseUser.uid), {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          joinedVia: 'self_gmail',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        const freshDir = await getDoc(doc(db, 'directory', firebaseUser.uid));
        setProfile(freshDir.data() as DirectoryProfile);
        setAccessState('pending');
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `directory/${firebaseUser.uid}`);
        } catch (wrapped) {
          setAuthError(formatUserFacingError(wrapped));
        }
        return false;
      } finally {
        setBusy(false);
      }
    },
    [firebaseUser],
  );

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!firebaseUser) return;
    await loadUserState(firebaseUser);
  }, [firebaseUser, loadUserState]);

  const isAdmin =
    Boolean(firebaseUser?.emailVerified && firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) ||
    hasAdminMarker ||
    profile?.role === 'admin';
  const isLeadOrAdmin = isAdmin || profile?.role === 'lead';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        accessState,
        isAdmin,
        isLeadOrAdmin,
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
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
