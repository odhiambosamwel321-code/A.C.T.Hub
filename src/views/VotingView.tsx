import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Award, Check, Clock, Download, ExternalLink, Plus, Vote } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAX_LENGTHS,
  type Ballot,
  type Proposal,
  type VotingRound,
} from '../types/hub';
import { formatCountdown, formatEatDateTime, isSafeHttpUrl, safeHref, slugId, tsToMs } from '../lib/utils';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  LoadingSkeleton,
  Modal,
  SectionHeader,
  SuccessBanner,
  Textarea,
} from '../components/Ui';
import { ExportReportModal } from '../components/ExportReportModal';
import type { VotingRoundReport } from '../lib/reportExport';

export function VotingView() {
  const { firebaseUser, profile, isAdmin } = useAuth();
  const [rounds, setRounds] = useState<VotingRound[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [ballots, setBallots] = useState<Ballot[]>([]);
  const [selectedVotes, setSelectedVotes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [subLoading, setSubLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  // Modals
  const [roundModal, setRoundModal] = useState(false);
  const [roundTitle, setRoundTitle] = useState('');
  const [roundDesc, setRoundDesc] = useState('');
  const [roundMaxVotes, setRoundMaxVotes] = useState(2);
  const [roundCloses, setRoundCloses] = useState(() => {
    const dt = new Date(Date.now() + 48 * 3600 * 1000);
    return dt.toISOString().slice(0, 16);
  });

  const [propModal, setPropModal] = useState(false);
  const [propTitle, setPropTitle] = useState('');
  const [propSummary, setPropSummary] = useState('');
  const [propRepo, setPropRepo] = useState('');
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadRounds = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'voting_rounds'),
          where('status', 'in', ['open', 'closed', 'confirmed']),
          limit(50),
        ),
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<VotingRound, 'id'>) }))
        .sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
      setRounds(list);
      setSelectedId((prev) => (prev && list.some((r) => r.id === prev) ? prev : list[0]?.id || ''));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'voting_rounds');
      } catch (wrapped) {
        setError(formatUserFacingError(wrapped));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRounds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const selectedRound = useMemo(
    () => rounds.find((r) => r.id === selectedId) || null,
    [rounds, selectedId],
  );

  // Real-time sync for proposals & ballots of the selected round
  useEffect(() => {
    if (!firebaseUser || !selectedId) {
      setProposals([]);
      setBallots([]);
      setSelectedVotes([]);
      return;
    }
    setSubLoading(true);

    const pQuery = query(
      collection(db, 'voting_rounds', selectedId, 'proposals'),
      where('roundId', '==', selectedId),
      limit(100),
    );
    const bQuery = query(
      collection(db, 'voting_rounds', selectedId, 'votes'),
      where('roundId', '==', selectedId),
      limit(200),
    );

    const unsubP = onSnapshot(
      pQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Proposal, 'id'>) }));
        setProposals(list);
        setSubLoading(false);
      },
      (err) => {
        setError(formatUserFacingError(err));
        setSubLoading(false);
      },
    );

    const unsubB = onSnapshot(
      bQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Ballot);
        setBallots(list);
        const mine = list.find((b) => b.voterUid === firebaseUser.uid);
        setSelectedVotes(mine ? mine.proposalIds : []);
      },
      (err) => {
        setError(formatUserFacingError(err));
      },
    );

    return () => {
      unsubP();
      unsubB();
    };
  }, [firebaseUser, selectedId]);

  const isExpired = selectedRound ? nowMs >= tsToMs(selectedRound.closesAt) : false;
  const effectivelyOpen = selectedRound?.status === 'open' && !isExpired;

  // Lazy auto-close persisted in Firestore when closesAt has passed
  const finalizeClose = async (round: VotingRound) => {
    if (round.status !== 'open' || Date.now() < tsToMs(round.closesAt)) return;
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'voting_rounds', round.id), {
        status: 'closed',
        updatedAt: serverTimestamp(),
      });
      setNotice(`"${round.title}" has been closed. Ranked results are ready for winner confirmation.`);
      await loadRounds();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (selectedRound && selectedRound.status === 'open' && isExpired) {
      void updateDoc(doc(db, 'voting_rounds', selectedRound.id), {
        status: 'closed',
        updatedAt: serverTimestamp(),
      })
        .then(() => loadRounds())
        .catch(() => {
          // Silently handled if another member closed it concurrently
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRound?.id, isExpired]);

  const rankedProposals = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ballot of ballots) {
      for (const pid of ballot.proposalIds) {
        counts.set(pid, (counts.get(pid) || 0) + 1);
      }
    }
    return [...proposals]
      .map((p) => ({ ...p, votes: counts.get(p.id) || 0 }))
      .sort((a, b) => b.votes - a.votes || a.title.localeCompare(b.title));
  }, [proposals, ballots]);

  const totalVotesCast = useMemo(
    () => ballots.reduce((sum, b) => sum + b.proposalIds.length, 0),
    [ballots],
  );

  const preloadedRoundReport: VotingRoundReport | null = useMemo(() => {
    if (!selectedRound) return null;
    return {
      id: selectedRound.id,
      title: selectedRound.title,
      description: selectedRound.description || '',
      status: selectedRound.status,
      maxVotesPerMember: selectedRound.maxVotesPerMember,
      closesAtLabel: formatEatDateTime(selectedRound.closesAt),
      totalVoters: ballots.length,
      totalVotesCast,
      winnerTitle: selectedRound.winnerTitle || '',
      proposals: rankedProposals.map((p, idx) => ({
        rank: idx + 1,
        id: p.id,
        title: p.title,
        submittedByName: p.submittedByName,
        votes: p.votes,
        sharePct: totalVotesCast > 0 ? Math.round((p.votes / totalVotesCast) * 100) : 0,
        isWinner: Boolean(selectedRound.winnerProposalId) && selectedRound.winnerProposalId === p.id,
        repoUrl: p.repoUrl || '',
        summary: p.summary || '',
      })),
    };
  }, [selectedRound, ballots.length, totalVotesCast, rankedProposals]);

  const toggleVote = (proposalId: string) => {
    if (!selectedRound || !effectivelyOpen) return;
    setSelectedVotes((prev) => {
      if (prev.includes(proposalId)) return prev.filter((id) => id !== proposalId);
      if (prev.length >= selectedRound.maxVotesPerMember) return prev;
      return [...prev, proposalId];
    });
  };

  const submitBallot = async () => {
    if (!firebaseUser || !selectedRound || !effectivelyOpen) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await setDoc(doc(db, 'voting_rounds', selectedRound.id, 'votes', firebaseUser.uid), {
        roundId: selectedRound.id,
        voterUid: firebaseUser.uid,
        proposalIds: selectedVotes.slice(0, selectedRound.maxVotesPerMember),
        updatedAt: serverTimestamp(),
      });
      setNotice('Your ballot has been recorded.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const createRound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    const closesDate = new Date(roundCloses);
    if (Number.isNaN(closesDate.getTime()) || closesDate.getTime() <= Date.now()) {
      setError('Close time must be in the future.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = slugId('round');
      await setDoc(doc(db, 'voting_rounds', id), {
        title: roundTitle.trim().slice(0, MAX_LENGTHS.title),
        description: roundDesc.trim().slice(0, MAX_LENGTHS.summary),
        status: 'open',
        maxVotesPerMember: Math.max(1, Math.min(5, Number(roundMaxVotes))),
        closesAt: Timestamp.fromDate(closesDate),
        winnerProposalId: '',
        winnerTitle: '',
        confirmedByUid: '',
        createdByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRoundModal(false);
      setRoundTitle('');
      setRoundDesc('');
      setSelectedId(id);
      setNotice('New voting round created.');
      await loadRounds();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const submitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedRound || !effectivelyOpen) return;
    if (!isSafeHttpUrl(propRepo)) {
      setError('Repository URL must start with http:// or https://');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const pid = slugId('prop');
      await setDoc(doc(db, 'voting_rounds', selectedRound.id, 'proposals', pid), {
        roundId: selectedRound.id,
        title: propTitle.trim().slice(0, MAX_LENGTHS.title),
        summary: propSummary.trim().slice(0, MAX_LENGTHS.summary),
        repoUrl: propRepo.trim().slice(0, MAX_LENGTHS.url),
        submittedByUid: firebaseUser.uid,
        submittedByName: (profile?.displayName || 'Member').slice(0, MAX_LENGTHS.displayName),
        createdAt: serverTimestamp(),
      });
      setPropModal(false);
      setPropTitle('');
      setPropSummary('');
      setPropRepo('');
      setNotice('Proposal submitted to this round.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmWinner = async (proposal: Proposal) => {
    if (!firebaseUser || !isAdmin || !selectedRound) return;
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'voting_rounds', selectedRound.id), {
        status: 'confirmed',
        winnerProposalId: proposal.id,
        winnerTitle: proposal.title.slice(0, 160),
        confirmedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      setNotice(`Confirmed "${proposal.title}" as the winner.`);
      await loadRounds();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Voting Rounds"
        description="Submit project proposals, cast capped votes before the timer expires, and confirm ranked winners."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {rounds.length > 0 && (
              <Button variant="secondary" onClick={() => setExportOpen(true)}>
                <Download className="w-4 h-4" />
                Export standings
              </Button>
            )}
            {isAdmin && (
              <Button onClick={() => setRoundModal(true)}>
                <Plus className="w-4 h-4" />
                New round
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : rounds.length === 0 ? (
        <EmptyState
          icon={<Vote className="w-8 h-8" />}
          title="No voting rounds yet"
          description={
            isAdmin
              ? 'Create the first time-boxed Cohort 2 round so students can submit proposals and vote.'
              : 'Voting rounds will appear here once an administrator opens one.'
          }
          action={
            isAdmin ? (
              <Button onClick={() => setRoundModal(true)}>
                <Plus className="w-4 h-4" />
                Create voting round
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Rounds selector column */}
          <aside className="lg:col-span-4 space-y-2">
            {rounds.map((round) => {
              const expired = nowMs >= tsToMs(round.closesAt);
              const label =
                round.status === 'confirmed'
                  ? 'Confirmed'
                  : round.status === 'closed' || expired
                    ? 'Closed'
                    : 'Open';
              const isSelected = round.id === selectedId;
              return (
                <button
                  key={round.id}
                  type="button"
                  onClick={() => setSelectedId(round.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/25'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1">
                    <span
                      className={
                        label === 'Open'
                          ? 'text-teal-700 dark:text-teal-400 font-medium'
                          : label === 'Confirmed'
                            ? 'text-amber-700 dark:text-amber-400 font-medium'
                            : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {label === 'Open' ? formatCountdown(tsToMs(round.closesAt), nowMs) : `${round.maxVotesPerMember} max votes`}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                    {round.title}
                  </p>
                  {round.winnerTitle && (
                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-1 truncate">
                      Winner: {round.winnerTitle}
                    </p>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Active round detail */}
          <div className="lg:col-span-8 space-y-5">
            {selectedRound && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div className="space-y-1.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {selectedRound.status === 'confirmed'
                        ? 'Winner confirmed'
                        : effectivelyOpen
                          ? `Open · ${formatCountdown(tsToMs(selectedRound.closesAt), nowMs)} remaining`
                          : 'Closed for voting'}{' '}
                      · Cap {selectedRound.maxVotesPerMember} votes/member · {ballots.length} voters
                    </p>
                    <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-50">
                      {selectedRound.title}
                    </h2>
                    {selectedRound.description && (
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        {selectedRound.description}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Deadline: {formatEatDateTime(selectedRound.closesAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button variant="ghost" size="sm" onClick={() => setExportOpen(true)}>
                      <Download className="w-3.5 h-3.5" />
                      Export
                    </Button>
                    {effectivelyOpen && (
                      <Button variant="secondary" size="sm" onClick={() => setPropModal(true)}>
                        <Plus className="w-3.5 h-3.5" />
                        Add proposal
                      </Button>
                    )}
                    {selectedRound.status === 'open' && isExpired && (
                      <Button variant="amber" size="sm" disabled={busy} onClick={() => void finalizeClose(selectedRound)}>
                        Finalize close
                      </Button>
                    )}
                  </div>
                </div>

                {selectedRound.winnerTitle && (
                  <div className="flex items-center gap-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-950 dark:text-amber-100">
                    <Award className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>
                      Confirmed winner: <strong>{selectedRound.winnerTitle}</strong>
                    </span>
                  </div>
                )}

                {subLoading ? (
                  <LoadingSkeleton rows={3} />
                ) : rankedProposals.length === 0 ? (
                  <EmptyState
                    icon={<Vote className="w-7 h-7" />}
                    title="No proposals submitted"
                    description={
                      effectivelyOpen
                        ? 'Be the first to pitch a project proposal for this voting round.'
                        : 'No proposals were submitted before this round closed.'
                    }
                    action={
                      effectivelyOpen ? (
                        <Button size="sm" onClick={() => setPropModal(true)}>
                          Submit proposal
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {rankedProposals.map((prop, index) => {
                      const picked = selectedVotes.includes(prop.id);
                      const pct = totalVotesCast > 0 ? Math.round((prop.votes / totalVotesCast) * 100) : 0;
                      const repoHref = safeHref(prop.repoUrl);
                      const isWinner = selectedRound.winnerProposalId === prop.id;
                      const disableSelect =
                        !effectivelyOpen || (!picked && selectedVotes.length >= selectedRound.maxVotesPerMember);

                      return (
                        <div
                          key={prop.id}
                          className={`rounded-xl border p-4 space-y-3 transition-colors ${
                            isWinner
                              ? 'border-amber-400 dark:border-amber-600 bg-amber-50/30 dark:bg-amber-950/15'
                              : picked
                                ? 'border-teal-500 bg-teal-50/40 dark:bg-teal-950/20'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                #{index + 1} · {prop.votes} vote{prop.votes === 1 ? '' : 's'} ({pct}%) · by {prop.submittedByName}
                              </p>
                              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                                {prop.title}
                              </h3>
                              {prop.summary && (
                                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                                  {prop.summary}
                                </p>
                              )}
                              {repoHref && (
                                <a
                                  href={repoHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-400 hover:underline pt-1"
                                >
                                  Repository / brief
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {effectivelyOpen && (
                                <Button
                                  size="sm"
                                  variant={picked ? 'primary' : 'secondary'}
                                  disabled={disableSelect}
                                  onClick={() => toggleVote(prop.id)}
                                >
                                  {picked && <Check className="w-3.5 h-3.5" />}
                                  {picked ? 'Selected' : 'Vote'}
                                </Button>
                              )}
                              {isAdmin && !effectivelyOpen && !isWinner && (
                                <Button
                                  size="sm"
                                  variant="amber"
                                  disabled={busy}
                                  onClick={() => void confirmWinner(prop)}
                                >
                                  <Award className="w-3.5 h-3.5" />
                                  Confirm winner
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 ${
                                isWinner ? 'bg-amber-500' : 'bg-teal-500'
                              }`}
                              style={{ width: `${Math.max(pct, prop.votes > 0 ? 4 : 0)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {effectivelyOpen && rankedProposals.length > 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      Selected {selectedVotes.length} of {selectedRound.maxVotesPerMember} allowed votes
                    </p>
                    <Button disabled={busy} onClick={() => void submitBallot()}>
                      {busy ? 'Saving ballot…' : 'Save my ballot'}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create round modal */}
      <Modal
        open={roundModal}
        onClose={() => setRoundModal(false)}
        title="Create voting round"
        subtitle="Time-boxed round automatically closes once the deadline passes."
      >
        <form onSubmit={createRound} className="space-y-4">
          <Field label="Round title">
            <Input
              value={roundTitle}
              onChange={(e) => setRoundTitle(e.target.value)}
              maxLength={MAX_LENGTHS.title}
              placeholder="Cohort 2 Capstone Track Selection"
              required
            />
          </Field>
          <Field label="Description">
            <Textarea
              rows={3}
              value={roundDesc}
              onChange={(e) => setRoundDesc(e.target.value)}
              maxLength={MAX_LENGTHS.summary}
              placeholder="Explain voting criteria and what happens after confirmation."
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Max votes per member (1–5)">
              <Input
                type="number"
                min={1}
                max={5}
                value={roundMaxVotes}
                onChange={(e) => setRoundMaxVotes(Number(e.target.value))}
                required
              />
            </Field>
            <Field label="Closes at (your local time)">
              <Input
                type="datetime-local"
                value={roundCloses}
                onChange={(e) => setRoundCloses(e.target.value)}
                required
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRoundModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Open round'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add proposal modal */}
      <Modal
        open={propModal}
        onClose={() => setPropModal(false)}
        title="Submit proposal"
        subtitle={selectedRound ? `Adding to "${selectedRound.title}"` : undefined}
      >
        <form onSubmit={submitProposal} className="space-y-4">
          <Field label="Proposal title">
            <Input
              value={propTitle}
              onChange={(e) => setPropTitle(e.target.value)}
              maxLength={MAX_LENGTHS.title}
              placeholder="M-Pesa Reconciliation Toolkit"
              required
            />
          </Field>
          <Field label="Summary">
            <Textarea
              rows={3}
              value={propSummary}
              onChange={(e) => setPropSummary(e.target.value)}
              maxLength={MAX_LENGTHS.summary}
              placeholder="Describe the problem, target users, and MVP scope."
              required
            />
          </Field>
          <Field label="Optional repository or brief URL (https:// only)">
            <Input
              value={propRepo}
              onChange={(e) => setPropRepo(e.target.value)}
              maxLength={MAX_LENGTHS.url}
              placeholder="https://github.com/..."
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPropModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Submitting…' : 'Submit proposal'}
            </Button>
          </div>
        </form>
      </Modal>

      <ExportReportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        defaultScope="voting_only"
        focusRoundId={selectedRound?.id}
        preloadedVotingRound={preloadedRoundReport}
      />
    </div>
  );
}
