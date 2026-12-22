import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { ExternalLink, FileCheck2, Lock, Plus, RotateCcw, Send, UsersRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAX_LENGTHS,
  type DirectoryProfile,
  type SlideSubmission,
  type Team,
} from '../types/hub';
import { formatEatDateTime, isSafeHttpUrl, safeHref, slugId, tsToMs } from '../lib/utils';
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
import { BrandLogo, COHORT_GROUP_PHOTO_SRC } from '../components/BrandLogo';

export function TeamsView() {
  const { firebaseUser, isAdmin } = useAuth();
  const [tab, setTab] = useState<'teams' | 'slides'>('teams');
  const [teams, setTeams] = useState<Team[]>([]);
  const [submissions, setSubmissions] = useState<SlideSubmission[]>([]);
  const [members, setMembers] = useState<DirectoryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [groupBroken, setGroupBroken] = useState(false);

  // Team modal
  const [teamModal, setTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [teamName, setTeamName] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [memberUids, setMemberUids] = useState<string[]>([]);

  // Slide modal
  const [slideModal, setSlideModal] = useState(false);
  const [editingSlide, setEditingSlide] = useState<SlideSubmission | null>(null);
  const [slideTeamId, setSlideTeamId] = useState('');
  const [slideTitle, setSlideTitle] = useState('');
  const [slidesUrl, setSlidesUrl] = useState('');
  const [slideNotes, setSlideNotes] = useState('');

  // Reopen modal (admin)
  const [reopenTarget, setReopenTarget] = useState<SlideSubmission | null>(null);
  const [reopenReason, setReopenReason] = useState('');

  const loadAll = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [teamsSnap, slidesSnap, dirSnap] = await Promise.all([
        getDocs(query(collection(db, 'teams'), where('leadUid', '!=', ''), limit(60))).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'teams');
        }),
        getDocs(
          query(
            collection(db, 'slide_submissions'),
            where('status', 'in', ['draft', 'submitted', 'reopened']),
            limit(100),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'slide_submissions');
        }),
        getDocs(
          query(
            collection(db, 'directory'),
            where('status', '==', 'active'),
            limit(120),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'directory');
        }),
      ]);

      if (teamsSnap) {
        setTeams(
          teamsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Team, 'id'>) }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      }
      if (slidesSnap) {
        setSubmissions(
          slidesSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<SlideSubmission, 'id'>) }))
            .sort((a, b) => tsToMs(b.updatedAt) - tsToMs(a.updatedAt)),
        );
      }
      if (dirSnap) {
        setMembers(
          dirSnap.docs
            .map((d) => d.data() as DirectoryProfile)
            .sort((a, b) => a.displayName.localeCompare(b.displayName)),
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
  }, [firebaseUser?.uid]);

  const memberMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) map.set(m.uid, m.displayName);
    return map;
  }, [members]);

  const myEditableTeams = useMemo(() => {
    if (!firebaseUser) return [];
    if (isAdmin) return teams;
    return teams.filter((t) => t.leadUid === firebaseUser.uid || t.memberUids.includes(firebaseUser.uid));
  }, [teams, firebaseUser, isAdmin]);

  const openCreateTeam = () => {
    setEditingTeam(null);
    setTeamName('');
    setProjectTitle('');
    setTeamDesc('');
    setRepoUrl('');
    setDemoUrl('');
    setMemberUids(firebaseUser ? [firebaseUser.uid] : []);
    setTeamModal(true);
  };

  const openEditTeam = (team: Team) => {
    setEditingTeam(team);
    setTeamName(team.name);
    setProjectTitle(team.projectTitle);
    setTeamDesc(team.description);
    setRepoUrl(team.repoUrl);
    setDemoUrl(team.demoUrl);
    setMemberUids(team.memberUids);
    setTeamModal(true);
  };

  const toggleMember = (uid: string) => {
    setMemberUids((prev) => {
      if (prev.includes(uid)) {
        if (editingTeam ? uid === editingTeam.leadUid : uid === firebaseUser?.uid) return prev;
        return prev.filter((id) => id !== uid);
      }
      if (prev.length >= MAX_LENGTHS.teamMembers) return prev;
      return [...prev, uid];
    });
  };

  const saveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!isSafeHttpUrl(repoUrl) || !isSafeHttpUrl(demoUrl)) {
      setError('Repository and demo URLs must start with http:// or https://');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editingTeam) {
        const canManageRoster = isAdmin || editingTeam.leadUid === firebaseUser.uid;
        if (canManageRoster) {
          await updateDoc(doc(db, 'teams', editingTeam.id), {
            name: teamName.trim().slice(0, 100),
            projectTitle: projectTitle.trim().slice(0, MAX_LENGTHS.projectTitle),
            description: teamDesc.trim().slice(0, MAX_LENGTHS.summary),
            repoUrl: repoUrl.trim().slice(0, MAX_LENGTHS.url),
            demoUrl: demoUrl.trim().slice(0, MAX_LENGTHS.url),
            memberUids: memberUids.slice(0, MAX_LENGTHS.teamMembers),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(doc(db, 'teams', editingTeam.id), {
            projectTitle: projectTitle.trim().slice(0, MAX_LENGTHS.projectTitle),
            description: teamDesc.trim().slice(0, MAX_LENGTHS.summary),
            repoUrl: repoUrl.trim().slice(0, MAX_LENGTHS.url),
            demoUrl: demoUrl.trim().slice(0, MAX_LENGTHS.url),
            updatedAt: serverTimestamp(),
          });
        }
        setNotice(`Team "${teamName}" updated.`);
      } else {
        const id = slugId('team');
        const roster = memberUids.includes(firebaseUser.uid)
          ? memberUids
          : [firebaseUser.uid, ...memberUids];
        await setDoc(doc(db, 'teams', id), {
          name: teamName.trim().slice(0, 100),
          projectTitle: projectTitle.trim().slice(0, MAX_LENGTHS.projectTitle),
          description: teamDesc.trim().slice(0, MAX_LENGTHS.summary),
          repoUrl: repoUrl.trim().slice(0, MAX_LENGTHS.url),
          demoUrl: demoUrl.trim().slice(0, MAX_LENGTHS.url),
          leadUid: firebaseUser.uid,
          memberUids: roster.slice(0, MAX_LENGTHS.teamMembers),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setNotice(`Team "${teamName}" created.`);
      }
      setTeamModal(false);
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const openCreateSlide = () => {
    setEditingSlide(null);
    setSlideTeamId(myEditableTeams[0]?.id || '');
    setSlideTitle('');
    setSlidesUrl('');
    setSlideNotes('');
    setSlideModal(true);
  };

  const openEditSlide = (slide: SlideSubmission) => {
    setEditingSlide(slide);
    setSlideTeamId(slide.teamId);
    setSlideTitle(slide.title);
    setSlidesUrl(slide.slidesUrl);
    setSlideNotes(slide.notes);
    setSlideModal(true);
  };

  const saveSlide = async (targetStatus: 'draft' | 'submitted') => {
    if (!firebaseUser) return;
    if (!slideTeamId) {
      setError('Select a team for this slide deck.');
      return;
    }
    if (!slideTitle.trim()) {
      setError('Enter a slide deck title.');
      return;
    }
    if (!isSafeHttpUrl(slidesUrl)) {
      setError('Slides URL must start with http:// or https://');
      return;
    }
    const team = teams.find((t) => t.id === slideTeamId);
    setBusy(true);
    setError(null);
    try {
      if (editingSlide) {
        await updateDoc(doc(db, 'slide_submissions', editingSlide.id), {
          eventId: editingSlide.eventId || '',
          title: slideTitle.trim().slice(0, MAX_LENGTHS.title),
          slidesUrl: slidesUrl.trim().slice(0, MAX_LENGTHS.url),
          notes: slideNotes.trim().slice(0, MAX_LENGTHS.notes),
          status: targetStatus,
          updatedAt: serverTimestamp(),
        });
        setNotice(targetStatus === 'submitted' ? 'Slide deck submitted and locked.' : 'Draft updated.');
      } else {
        const id = slugId('slides');
        await setDoc(doc(db, 'slide_submissions', id), {
          teamId: slideTeamId,
          teamName: (team?.name || 'Team').slice(0, 100),
          eventId: '',
          title: slideTitle.trim().slice(0, MAX_LENGTHS.title),
          slidesUrl: slidesUrl.trim().slice(0, MAX_LENGTHS.url),
          notes: slideNotes.trim().slice(0, MAX_LENGTHS.notes),
          status: targetStatus,
          reopenedReason: '',
          submittedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setNotice(targetStatus === 'submitted' ? 'Slide deck submitted.' : 'Slide deck saved as draft.');
      }
      setSlideModal(false);
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !reopenTarget) return;
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'slide_submissions', reopenTarget.id), {
        status: 'reopened',
        reopenedReason: reopenReason.trim().slice(0, MAX_LENGTHS.reason) || 'Reopened by admin for updates.',
        updatedAt: serverTimestamp(),
      });
      setReopenTarget(null);
      setReopenReason('');
      setNotice('Submission reopened for team edits.');
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Teams & Slide Submissions"
        description="Manage cohort project teams and coordinate draft, submitted, and reopened Demo Day slide decks."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={openCreateTeam}>
              <Plus className="w-4 h-4" />
              New team
            </Button>
            {myEditableTeams.length > 0 && (
              <Button onClick={openCreateSlide}>
                <FileCheck2 className="w-4 h-4" />
                Submit slides
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {/* Cohort 2 group photo editorial banner */}
      <section className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0F172A] overflow-hidden min-h-[210px] sm:min-h-[250px] flex flex-col justify-end p-6">
        {!groupBroken && (
          <img
            src={COHORT_GROUP_PHOTO_SRC}
            alt="AngilsTech Cohort 2 builders group photo"
            referrerPolicy="no-referrer"
            onError={() => setGroupBroken(true)}
            className="absolute inset-0 w-full h-full object-cover object-[center_58%]"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/90 via-[#0B1120]/35 to-[#0B1120]/15"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-white">
          <div className="flex items-center gap-3.5 min-w-0">
            <BrandLogo variant="mark" size="md" />
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-semibold leading-tight tracking-tight truncate">
                AngilsTech Cohort 2 Builders
              </h2>
              <p className="text-xs sm:text-sm text-slate-200/90 mt-0.5 font-mono tabular-nums">
                {teams.length} team{teams.length === 1 ? '' : 's'} · {submissions.length} slide deck{submissions.length === 1 ? '' : 's'} · EAT
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Segmented filter tabs */}
      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('teams')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'teams'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Cohort teams ({teams.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('slides')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'slides'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Slide submissions ({submissions.length})
        </button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : tab === 'teams' ? (
        teams.length === 0 ? (
          <EmptyState
            icon={<UsersRound className="w-8 h-8" />}
            title="No teams created yet"
            description="Create a Cohort 2 project team to collaborate on slide decks and reserve Demo Day slots."
            action={
              <Button onClick={openCreateTeam}>
                <Plus className="w-4 h-4" />
                Create first team
              </Button>
            }
          />
        ) : (
          <div className="grid md:grid-cols-2 gap-5">
            {teams.map((team) => {
              const canEdit =
                isAdmin ||
                (firebaseUser ? team.leadUid === firebaseUser.uid || team.memberUids.includes(firebaseUser.uid) : false);
              const repoHref = safeHref(team.repoUrl);
              const demoHref = safeHref(team.demoUrl);
              return (
                <article
                  key={team.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {team.memberUids.length} member{team.memberUids.length === 1 ? '' : 's'} · Lead:{' '}
                          {memberMap.get(team.leadUid) || 'Member'}
                        </p>
                        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {team.name}
                        </h3>
                      </div>
                      {canEdit && (
                        <Button variant="ghost" size="sm" onClick={() => openEditTeam(team)}>
                          Edit
                        </Button>
                      )}
                    </div>
                    {team.projectTitle && (
                      <p className="text-sm font-medium text-teal-700 dark:text-teal-400">{team.projectTitle}</p>
                    )}
                    {team.description && (
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{team.description}</p>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Roster: {team.memberUids.map((uid) => memberMap.get(uid) || 'Member').join(', ')}
                    </p>
                  </div>

                  {(repoHref || demoHref) && (
                    <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                      {repoHref && (
                        <a
                          href={repoHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
                        >
                          Repository <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {demoHref && (
                        <a
                          href={demoHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline"
                        >
                          Live demo <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : submissions.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="w-8 h-8" />}
          title="No slide decks submitted yet"
          description="Save drafts privately as your team iterates, then submit to lock your presentation deck for review."
          action={
            myEditableTeams.length > 0 ? (
              <Button onClick={openCreateSlide}>Create slide draft</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          {submissions.map((sub) => {
            const team = teams.find((t) => t.id === sub.teamId);
            const isMember =
              firebaseUser && team ? team.leadUid === firebaseUser.uid || team.memberUids.includes(firebaseUser.uid) : false;
            const canTeamEdit = isMember && (sub.status === 'draft' || sub.status === 'reopened');
            const deckHref = safeHref(sub.slidesUrl);
            const statusColor =
              sub.status === 'submitted'
                ? 'text-teal-700 dark:text-teal-400'
                : sub.status === 'reopened'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-400';

            return (
              <div key={sub.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span className={`font-sans font-medium capitalize ${statusColor}`}>{sub.status}</span> ·{' '}
                    {sub.teamName} · Updated {formatEatDateTime(sub.updatedAt)}
                  </p>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{sub.title}</h3>
                  {sub.notes && (
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                      {sub.notes}
                    </p>
                  )}
                  {sub.status === 'reopened' && sub.reopenedReason && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      Reopened note: {sub.reopenedReason}
                    </p>
                  )}
                  {deckHref && (
                    <a
                      href={deckHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline pt-1"
                    >
                      Open slide deck <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(canTeamEdit || isAdmin) && (
                    <Button variant="secondary" size="sm" onClick={() => openEditSlide(sub)}>
                      Edit deck
                    </Button>
                  )}
                  {sub.status === 'submitted' && !isAdmin && (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                      <Lock className="w-3.5 h-3.5" />
                      Locked
                    </span>
                  )}
                  {isAdmin && sub.status === 'submitted' && (
                    <Button
                      variant="amber"
                      size="sm"
                      onClick={() => {
                        setReopenTarget(sub);
                        setReopenReason('');
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reopen
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Team create/edit modal */}
      <Modal
        open={teamModal}
        onClose={() => setTeamModal(false)}
        title={editingTeam ? 'Edit team' : 'Create cohort team'}
        subtitle="Up to 10 active Cohort 2 members per team."
      >
        <form onSubmit={saveTeam} className="space-y-4">
          <Field label="Team name">
            <Input
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              maxLength={100}
              placeholder="Team Savanna"
              required
            />
          </Field>
          <Field label="Project title">
            <Input
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              maxLength={MAX_LENGTHS.projectTitle}
              placeholder="Kilimo Track — Crop Yield Companion"
            />
          </Field>
          <Field label="Description">
            <Textarea
              rows={3}
              value={teamDesc}
              onChange={(e) => setTeamDesc(e.target.value)}
              maxLength={MAX_LENGTHS.summary}
              placeholder="Short overview of what your team is building."
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Repository URL (https://)">
              <Input
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                maxLength={MAX_LENGTHS.url}
                placeholder="https://github.com/..."
              />
            </Field>
            <Field label="Live demo URL (https://)">
              <Input
                value={demoUrl}
                onChange={(e) => setDemoUrl(e.target.value)}
                maxLength={MAX_LENGTHS.url}
                placeholder="https://..."
              />
            </Field>
          </div>

          {(!editingTeam || isAdmin || editingTeam.leadUid === firebaseUser?.uid) && (
            <Field label={`Team members (${memberUids.length}/${MAX_LENGTHS.teamMembers})`}>
              <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                {members.map((m) => {
                  const checked = memberUids.includes(m.uid);
                  const lockedLead = editingTeam ? m.uid === editingTeam.leadUid : m.uid === firebaseUser?.uid;
                  return (
                    <label
                      key={m.uid}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <span className="truncate">
                        {m.displayName} <span className="text-xs text-slate-500">· {m.track}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockedLead}
                        onChange={() => toggleMember(m.uid)}
                        className="accent-teal-600"
                      />
                    </label>
                  );
                })}
              </div>
            </Field>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setTeamModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : editingTeam ? 'Save changes' : 'Create team'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Slide submission modal */}
      <Modal
        open={slideModal}
        onClose={() => setSlideModal(false)}
        title={editingSlide ? 'Edit slide deck submission' : 'New slide deck submission'}
        subtitle="Save as draft while polishing, or submit to lock for Demo Day."
      >
        <div className="space-y-4">
          {!editingSlide && (
            <Field label="Team">
              <Select value={slideTeamId} onChange={(e) => setSlideTeamId(e.target.value)}>
                {myEditableTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Deck title">
            <Input
              value={slideTitle}
              onChange={(e) => setSlideTitle(e.target.value)}
              maxLength={MAX_LENGTHS.title}
              placeholder="Sprint 4 Architecture & Demo Slides"
              required
            />
          </Field>
          <Field label="Slides URL (https:// only)">
            <Input
              value={slidesUrl}
              onChange={(e) => setSlidesUrl(e.target.value)}
              maxLength={MAX_LENGTHS.url}
              placeholder="https://docs.google.com/presentation/..."
            />
          </Field>
          <Field label="Presenter notes">
            <Textarea
              rows={4}
              value={slideNotes}
              onChange={(e) => setSlideNotes(e.target.value)}
              maxLength={MAX_LENGTHS.notes}
              placeholder="Key talking points, demo link notes, or backup instructions."
            />
          </Field>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setSlideModal(false)}>
              Cancel
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => void saveSlide('draft')}>
              Save draft
            </Button>
            <Button disabled={busy} onClick={() => void saveSlide('submitted')}>
              <Send className="w-3.5 h-3.5" />
              Submit & lock
            </Button>
          </div>
        </div>
      </Modal>

      {/* Admin reopen modal */}
      <Modal
        open={Boolean(reopenTarget)}
        onClose={() => setReopenTarget(null)}
        title="Reopen slide submission"
        subtitle={reopenTarget ? `${reopenTarget.teamName} · ${reopenTarget.title}` : undefined}
      >
        <form onSubmit={confirmReopen} className="space-y-4">
          <Field label="Reason for reopening">
            <Textarea
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              maxLength={MAX_LENGTHS.reason}
              placeholder="e.g. Please update link permissions so reviewers can open without sign-in."
              required
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setReopenTarget(null)}>
              Cancel
            </Button>
            <Button variant="amber" type="submit" disabled={busy}>
              {busy ? 'Reopening…' : 'Confirm reopen'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
