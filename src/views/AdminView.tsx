import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Ban,
  Check,
  Copy,
  Download,
  Edit3,
  KeyRound,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import { STARTER_GUIDES, STARTER_POLICIES } from '../lib/starterData';
import {
  COHORT_NAME,
  COHORT_TIMEZONE,
  MAX_LENGTHS,
  type DirectoryProfile,
  type Invitation,
  type MemberRole,
  type MemberStatus,
  type UserPrivate,
} from '../types/hub';
import { formatEatDateTime, generateInviteToken, parseCsvList, TRACKS, tsToMs } from '../lib/utils';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  LoadingSkeleton,
  Modal,
  SectionHeader,
  Select,
  SuccessBanner,
  Textarea,
} from '../components/Ui';
import { ExportReportModal } from '../components/ExportReportModal';

type AdminTab = 'approvals' | 'invitations' | 'members';

export function AdminView() {
  const { firebaseUser, isAdmin } = useAuth();
  const [tab, setTab] = useState<AdminTab>('approvals');
  const [directory, setDirectory] = useState<DirectoryProfile[]>([]);
  const [privateMap, setPrivateMap] = useState<Map<string, UserPrivate>>(new Map());
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string>('');

  // Invite form
  const [inviteModal, setInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteNote, setInviteNote] = useState('');

  // Profile editor modal
  const [editMember, setEditMember] = useState<DirectoryProfile | null>(null);
  const [eName, setEName] = useState('');
  const [eCohort, setECohort] = useState(COHORT_NAME);
  const [eTrack, setETrack] = useState<string>(TRACKS[0]);
  const [eRole, setERole] = useState<MemberRole>('member');
  const [eStatus, setEStatus] = useState<MemberStatus>('active');
  const [eSkills, setESkills] = useState('');
  const [eBio, setEBio] = useState('');
  const [exportOpen, setExportOpen] = useState(false);

  const loadAll = async () => {
    if (!firebaseUser || !isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [dirSnap, privSnap, invSnap] = await Promise.all([
        getDocs(query(collection(db, 'directory'), limit(200))).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'directory');
        }),
        getDocs(query(collection(db, 'users_private'), limit(200))).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'users_private');
        }),
        getDocs(query(collection(db, 'invitations'), limit(150))).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'invitations');
        }),
      ]);

      if (dirSnap) {
        setDirectory(
          dirSnap.docs
            .map((d) => d.data() as DirectoryProfile)
            .sort((a, b) => a.displayName.localeCompare(b.displayName)),
        );
      }
      if (privSnap) {
        const map = new Map<string, UserPrivate>();
        for (const d of privSnap.docs) {
          const data = d.data() as UserPrivate;
          map.set(data.uid, data);
        }
        setPrivateMap(map);
      }
      if (invSnap) {
        setInvitations(
          invSnap.docs
            .map((d) => d.data() as Invitation)
            .sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt)),
        );
      }
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid, isAdmin]);

  const pendingMembers = useMemo(
    () => directory.filter((m) => m.status === 'pending'),
    [directory],
  );

  if (!isAdmin) {
    return (
      <EmptyState
        icon={<ShieldCheck className="w-8 h-8" />}
        title="Admin access required"
        description="Only AngilsTech Cohort 2 administrators can manage approvals, invitations, and roles."
      />
    );
  }

  const updateMemberStatus = async (member: DirectoryProfile, nextStatus: MemberStatus) => {
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'directory', member.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setNotice(`${member.displayName} marked as ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const createInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const emailLower = inviteEmail.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailLower)) {
      setError('Enter a valid email address for the invitation.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = generateInviteToken();
      const expiresAt = Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await setDoc(doc(db, 'invitations', token), {
        token,
        emailLower,
        note: inviteNote.trim().slice(0, MAX_LENGTHS.invitationNote),
        createdByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        expiresAt,
        used: false,
        revoked: false,
      });
      setInviteModal(false);
      setInviteEmail('');
      setInviteNote('');
      setNotice(`7-day invitation created for ${emailLower}.`);
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const revokeInvitation = async (inv: Invitation) => {
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'invitations', inv.token), {
        revoked: true,
        note: inv.note,
      });
      setNotice(`Invitation for ${inv.emailLower} revoked.`);
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(''), 2000);
    } catch {
      setError('Clipboard copy failed. Please copy the token manually.');
    }
  };

  const openEditor = (member: DirectoryProfile) => {
    setEditMember(member);
    setEName(member.displayName);
    setECohort(member.cohort || COHORT_NAME);
    setETrack(member.track || TRACKS[0]);
    setERole(member.role);
    setEStatus(member.status);
    setESkills(member.skills.join(', '));
    setEBio(member.bio);
  };

  const saveMemberEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !editMember) return;
    setBusy(true);
    setError(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'directory', editMember.uid), {
        displayName: eName.trim().slice(0, MAX_LENGTHS.displayName),
        cohort: eCohort.trim().slice(0, MAX_LENGTHS.cohort),
        track: eTrack.slice(0, MAX_LENGTHS.track),
        role: eRole,
        status: eStatus,
        skills: parseCsvList(eSkills, MAX_LENGTHS.skills),
        bio: eBio.trim().slice(0, MAX_LENGTHS.bio),
        updatedAt: serverTimestamp(),
      });

      // Keep authoritative /admins/{uid} marker in sync with role
      if (eRole === 'admin' && editMember.role !== 'admin') {
        batch.set(doc(db, 'admins', editMember.uid), {
          uid: editMember.uid,
          grantedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      } else if (eRole !== 'admin' && editMember.role === 'admin' && editMember.uid !== firebaseUser.uid) {
        batch.delete(doc(db, 'admins', editMember.uid));
      }

      await batch.commit();
      setEditMember(null);
      setNotice(`Updated profile and role for ${eName}.`);
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const seedCohortStarterKit = async () => {
    if (!firebaseUser) return;
    setBusy(true);
    setError(null);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'hub_config', 'main'), {
        cohortName: COHORT_NAME,
        timezone: COHORT_TIMEZONE,
        focusWeek: 'Week 1',
        focusTitle: 'Cohort 2 Kickoff, Team Formation & Deployment Hygiene',
        focusSummary:
          'Complete your profile in the PII-free Directory, log your weekly EAT availability, review the 4 Team Policies, and explore the 6 Deployment Starter Guides.',
        focusUrl: '',
        seededStarter: true,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      for (const guide of STARTER_GUIDES) {
        batch.set(doc(db, 'guides', guide.id), {
          title: guide.title,
          category: guide.category,
          summary: guide.summary,
          markdown: guide.markdown,
          envVarNames: guide.envVarNames,
          links: guide.links,
          order: guide.order,
          isStarter: true,
          updatedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const policy of STARTER_POLICIES) {
        batch.set(doc(db, 'policies', policy.id), {
          order: policy.order,
          title: policy.title,
          category: policy.category,
          summary: policy.summary,
          standard: policy.standard,
          consequence: policy.consequence,
          isStarter: true,
          updatedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setNotice('Starter kit initialized: 6 Deployment Guides, 4 Team Policies, and Dashboard focus are live.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Admin Console"
        description="Manage pending @gmail.com approvals, 7-day one-time invitations, roles, member profiles, and starter content."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setExportOpen(true)}>
              <Download className="w-3.5 h-3.5" />
              Export report
            </Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void seedCohortStarterKit()}>
              <Sparkles className="w-3.5 h-3.5" />
              Seed starter kit
            </Button>
            <Button size="sm" onClick={() => setInviteModal(true)}>
              <KeyRound className="w-3.5 h-3.5" />
              Create invitation
            </Button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('approvals')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'approvals'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Approvals queue ({pendingMembers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('invitations')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'invitations'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          7-day invitations ({invitations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('members')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'members'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Members & roles ({directory.length})
        </button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : tab === 'approvals' ? (
        pendingMembers.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-8 h-8" />}
            title="Approvals queue is clear"
            description="Verified @gmail.com self-registrations will appear here for review and activation."
          />
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            {pendingMembers.map((m) => {
              const priv = privateMap.get(m.uid);
              return (
                <div key={m.uid} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {m.displayName}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 font-mono truncate">
                      {priv?.email || 'Email unavailable'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Track: {m.track} · Requested {formatEatDateTime(m.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void updateMemberStatus(m, 'active')}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onClick={() => void updateMemberStatus(m, 'suspended')}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Decline
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'invitations' ? (
        invitations.length === 0 ? (
          <EmptyState
            icon={<KeyRound className="w-8 h-8" />}
            title="No invitations created"
            description="Generate a 7-day one-time token for any email address—non-@gmail.com students activate immediately with an exact email match."
            action={
              <Button onClick={() => setInviteModal(true)}>
                <KeyRound className="w-4 h-4" />
                Create first invitation
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            {invitations.map((inv) => {
              const expired = tsToMs(inv.expiresAt) <= Date.now();
              const status = inv.revoked ? 'Revoked' : inv.used ? 'Used' : expired ? 'Expired' : 'Active';
              const inviteUrl = `${window.location.origin}/?invite=${inv.token}`;
              const statusTone =
                status === 'Active'
                  ? 'text-teal-700 dark:text-teal-400'
                  : status === 'Used'
                    ? 'text-slate-500 dark:text-slate-400'
                    : 'text-amber-700 dark:text-amber-400';

              return (
                <div key={inv.token} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span className={`font-sans font-medium ${statusTone}`}>{status}</span> · Expires{' '}
                      {formatEatDateTime(inv.expiresAt)}
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {inv.emailLower}
                    </h3>
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                      {inv.token}
                    </p>
                    {inv.note && <p className="text-xs text-slate-500 dark:text-slate-400">{inv.note}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {status === 'Active' && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void copyText(`tok-${inv.token}`, inv.token)}
                        >
                          {copiedId === `tok-${inv.token}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          Copy token
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void copyText(`url-${inv.token}`, inviteUrl)}
                        >
                          {copiedId === `url-${inv.token}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          Copy link
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={busy}
                          onClick={() => void revokeInvitation(inv)}
                        >
                          Revoke
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5 font-medium">Member</th>
                <th className="py-3 px-4 font-medium">Private email (admin only)</th>
                <th className="py-3 px-4 font-medium">Track</th>
                <th className="py-3 px-4 font-medium">Role / Status</th>
                <th className="py-3 px-5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {directory.map((m) => {
                const priv = privateMap.get(m.uid);
                return (
                  <tr key={m.uid}>
                    <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                      {m.displayName}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {priv?.email || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{m.track}</td>
                    <td className="py-3 px-4 text-xs capitalize">
                      <span className="text-slate-900 dark:text-slate-100 font-medium">{m.role}</span> ·{' '}
                      <span
                        className={
                          m.status === 'active'
                            ? 'text-teal-700 dark:text-teal-400'
                            : m.status === 'pending'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <Button variant="ghost" size="sm" onClick={() => openEditor(m)}>
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {directory.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              <Users className="w-6 h-6 mx-auto mb-2 opacity-60" />
              No member profiles yet.
            </div>
          )}
        </div>
      )}

      {/* Create invitation modal */}
      <Modal
        open={inviteModal}
        onClose={() => setInviteModal(false)}
        title="Create 7-day invitation"
        subtitle="Generates a single-use token locked to the exact email address."
      >
        <form onSubmit={createInvitation} className="space-y-4">
          <Field label="Recipient email address">
            <Input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="student@university.ac.ke"
              required
            />
          </Field>
          <Field label="Optional internal note">
            <Input
              value={inviteNote}
              onChange={(e) => setInviteNote(e.target.value)}
              maxLength={MAX_LENGTHS.invitationNote}
              placeholder="Cohort 2 late onboarding"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setInviteModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Generate token'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Member profile & role editor modal */}
      <Modal
        open={Boolean(editMember)}
        onClose={() => setEditMember(null)}
        title={`Edit member: ${editMember?.displayName || ''}`}
        subtitle="Role changes sync atomically with Firestore security rule permissions."
      >
        <form onSubmit={saveMemberEdit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Display name">
              <Input value={eName} onChange={(e) => setEName(e.target.value)} maxLength={MAX_LENGTHS.displayName} required />
            </Field>
            <Field label="Cohort">
              <Input value={eCohort} onChange={(e) => setECohort(e.target.value)} maxLength={MAX_LENGTHS.cohort} required />
            </Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Track">
              <Select value={eTrack} onChange={(e) => setETrack(e.target.value)}>
                {TRACKS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Role">
              <Select
                value={eRole}
                onChange={(e) => setERole(e.target.value as MemberRole)}
                disabled={editMember?.uid === firebaseUser?.uid}
              >
                <option value="member">Member</option>
                <option value="lead">Lead</option>
                <option value="admin">Admin</option>
              </Select>
            </Field>
            <Field label="Status">
              <Select
                value={eStatus}
                onChange={(e) => setEStatus(e.target.value as MemberStatus)}
                disabled={editMember?.uid === firebaseUser?.uid}
              >
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="suspended">Suspended</option>
              </Select>
            </Field>
          </div>
          <Field label="Skills (comma-separated, up to 10)">
            <Input value={eSkills} onChange={(e) => setESkills(e.target.value)} />
          </Field>
          <Field label="Bio">
            <Textarea rows={3} value={eBio} onChange={(e) => setEBio(e.target.value)} maxLength={MAX_LENGTHS.bio} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditMember(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </form>
      </Modal>

      <ExportReportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        defaultScope="combined"
      />
    </div>
  );
}
