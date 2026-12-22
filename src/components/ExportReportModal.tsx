import { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { FileSpreadsheet, FileText, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError } from '../lib/firebase';
import {
  buildCohortAnalyticsReport,
  exportReportCsv,
  exportReportPdf,
  type CohortAnalyticsReport,
  type ReportScope,
  type ReportSections,
  type VotingRoundReport,
} from '../lib/reportExport';
import type {
  AttendanceRecord,
  Ballot,
  DeploymentEntry,
  DirectoryProfile,
  PresentationEvent,
  Proposal,
  SlideSubmission,
  Team,
  VotingRound,
} from '../types/hub';
import { formatEatDateTime, tsToMs } from '../lib/utils';
import { Button, ErrorBanner, Modal, SuccessBanner } from './Ui';

interface ExportReportModalProps {
  open: boolean;
  onClose: () => void;
  defaultScope?: ReportScope;
  focusRoundId?: string;
  preloadedVotingRound?: VotingRoundReport | null;
}

export function ExportReportModal({
  open,
  onClose,
  defaultScope = 'combined',
  focusRoundId,
  preloadedVotingRound,
}: ExportReportModalProps) {
  const { firebaseUser, profile, isAdmin } = useAuth();
  const [scope, setScope] = useState<ReportScope>(defaultScope);
  const [onlyFocusRound, setOnlyFocusRound] = useState<boolean>(Boolean(focusRoundId));
  const [sections, setSections] = useState<ReportSections>({
    tracks: true,
    teams: true,
    voting: true,
    attendance: true,
    deployments: true,
  });

  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [report, setReport] = useState<CohortAnalyticsReport | null>(null);

  useEffect(() => {
    if (open) {
      setScope(defaultScope);
      setOnlyFocusRound(Boolean(focusRoundId));
      setError(null);
      setSuccess(null);
    }
  }, [open, defaultScope, focusRoundId]);

  useEffect(() => {
    if (!open || !firebaseUser) return;

    let cancelled = false;
    const loadSnapshot = async () => {
      setLoading(true);
      setError(null);
      try {
        // Every list query matches its corresponding firestore.rules list predicate.
        const [dirSnap, teamsSnap, slidesSnap, eventsSnap, depsSnap, attSnap, roundsSnap] =
          await Promise.all([
            isAdmin
              ? getDocs(query(collection(db, 'directory'), limit(200)))
              : getDocs(query(collection(db, 'directory'), where('status', '==', 'active'), limit(200))),
            getDocs(query(collection(db, 'teams'), where('leadUid', '!=', ''), limit(100))),
            getDocs(
              query(
                collection(db, 'slide_submissions'),
                where('status', 'in', ['draft', 'submitted', 'reopened']),
                limit(150),
              ),
            ),
            getDocs(
              query(
                collection(db, 'events'),
                where('status', 'in', ['upcoming', 'live', 'completed']),
                limit(50),
              ),
            ),
            getDocs(
              query(
                collection(db, 'deployments'),
                where('environment', 'in', ['production', 'staging', 'preview']),
                limit(100),
              ),
            ),
            isAdmin
              ? getDocs(query(collection(db, 'attendance_records'), limit(500)))
              : getDocs(
                  query(
                    collection(db, 'attendance_records'),
                    where('memberUid', '==', firebaseUser.uid),
                    limit(200),
                  ),
                ),
            getDocs(
              query(
                collection(db, 'voting_rounds'),
                where('status', 'in', ['open', 'closed', 'confirmed']),
                limit(50),
              ),
            ),
          ]);

        const directory = dirSnap.docs.map((d) => d.data() as DirectoryProfile);
        const teams = teamsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Team, 'id'>) }));
        const slides = slidesSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SlideSubmission, 'id'>),
        }));
        const events = eventsSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PresentationEvent, 'id'>),
        }));
        const deployments = depsSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DeploymentEntry, 'id'>),
        }));
        const attendanceRecords = attSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AttendanceRecord, 'id'>),
        }));
        const rawRounds = roundsSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<VotingRound, 'id'>) }))
          .sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));

        const targetRounds =
          onlyFocusRound && focusRoundId
            ? rawRounds.filter((r) => r.id === focusRoundId)
            : rawRounds;

        const votingRounds: VotingRoundReport[] = await Promise.all(
          targetRounds.map(async (round) => {
            if (preloadedVotingRound && preloadedVotingRound.id === round.id) {
              return preloadedVotingRound;
            }
            const [pSnap, bSnap] = await Promise.all([
              getDocs(
                query(
                  collection(db, 'voting_rounds', round.id, 'proposals'),
                  where('roundId', '==', round.id),
                  limit(100),
                ),
              ),
              getDocs(
                query(
                  collection(db, 'voting_rounds', round.id, 'votes'),
                  where('roundId', '==', round.id),
                  limit(200),
                ),
              ),
            ]);
            const proposals = pSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Proposal, 'id'>),
            }));
            const ballots = bSnap.docs.map((d) => d.data() as Ballot);
            const voteCounts = new Map<string, number>();
            for (const b of ballots) {
              for (const pid of b.proposalIds) {
                voteCounts.set(pid, (voteCounts.get(pid) || 0) + 1);
              }
            }
            const totalVotesCast = ballots.reduce((sum, b) => sum + b.proposalIds.length, 0);
            const ranked = [...proposals]
              .map((p) => ({
                ...p,
                votes: voteCounts.get(p.id) || 0,
              }))
              .sort((a, b) => b.votes - a.votes || a.title.localeCompare(b.title))
              .map((p, idx) => ({
                rank: idx + 1,
                id: p.id,
                title: p.title,
                submittedByName: p.submittedByName,
                votes: p.votes,
                sharePct: totalVotesCast > 0 ? Math.round((p.votes / totalVotesCast) * 100) : 0,
                isWinner: Boolean(round.winnerProposalId) && round.winnerProposalId === p.id,
                repoUrl: p.repoUrl || '',
                summary: p.summary || '',
              }));

            return {
              id: round.id,
              title: round.title,
              description: round.description || '',
              status: round.status,
              maxVotesPerMember: round.maxVotesPerMember,
              closesAtLabel: formatEatDateTime(round.closesAt),
              totalVoters: ballots.length,
              totalVotesCast,
              winnerTitle: round.winnerTitle || '',
              proposals: ranked,
            };
          }),
        );

        if (cancelled) return;
        setReport(
          buildCohortAnalyticsReport({
            generatedByName: profile?.displayName || 'Member',
            isAdminScope: isAdmin,
            currentUid: firebaseUser.uid,
            directory,
            teams,
            slides,
            events,
            deployments,
            attendanceRecords,
            votingRounds,
          }),
        );
      } catch (err) {
        if (!cancelled) setError(formatUserFacingError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadSnapshot();
    return () => {
      cancelled = true;
    };
  }, [open, firebaseUser, isAdmin, profile?.displayName, onlyFocusRound, focusRoundId, preloadedVotingRound]);

  const handleExport = async (format: 'pdf' | 'csv') => {
    if (!report) return;
    setExporting(format);
    setError(null);
    setSuccess(null);
    try {
      const effectiveSections: ReportSections =
        scope === 'voting_only'
          ? { tracks: false, teams: false, voting: true, attendance: false, deployments: false }
          : scope === 'cohort_only'
            ? { ...sections, voting: false }
            : sections;

      const filename =
        format === 'pdf'
          ? await exportReportPdf(report, scope, effectiveSections)
          : exportReportCsv(report, scope, effectiveSections);
      setSuccess(`Downloaded ${filename}`);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setExporting(null);
    }
  };

  const toggleSection = (key: keyof ReportSections) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export analytics & voting report"
      subtitle="Generate a formatted executive PDF or spreadsheet-safe CSV summary in EAT."
      maxWidth="max-w-xl"
    >
      <div className="space-y-5">
        {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
        {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

        {/* Scope selector */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Report scope</p>
          <div className="grid sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'combined', label: 'Combined report', desc: 'Analytics + voting' },
                { id: 'voting_only', label: 'Voting standings', desc: 'Ranked proposals' },
                { id: 'cohort_only', label: 'Cohort analytics', desc: 'Tracks, teams, status' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScope(opt.id)}
                className={`text-left rounded-lg border px-3 py-2.5 transition-colors cursor-pointer ${
                  scope === opt.id
                    ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{opt.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Focus round toggle when launched from VotingView */}
        {focusRoundId && scope !== 'cohort_only' && (
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs cursor-pointer">
            <span className="text-slate-700 dark:text-slate-300">
              Only include the currently selected voting round
            </span>
            <input
              type="checkbox"
              checked={onlyFocusRound}
              onChange={(e) => setOnlyFocusRound(e.target.checked)}
              className="accent-teal-600"
            />
          </label>
        )}

        {/* Section toggles */}
        {scope !== 'voting_only' && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Included sections</p>
            <div className="grid sm:grid-cols-2 gap-2 text-xs">
              {(
                [
                  { key: 'tracks', label: 'Track distribution' },
                  { key: 'teams', label: 'Teams & slide status' },
                  { key: 'attendance', label: isAdmin ? 'Cohort attendance standings' : 'My attendance standing' },
                  { key: 'deployments', label: 'Events & deployment summary' },
                  ...(scope === 'combined' ? [{ key: 'voting' as const, label: 'Voting standings' }] : []),
                ] satisfies Array<{ key: keyof ReportSections; label: string }>
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <input
                    type="checkbox"
                    checked={sections[item.key]}
                    onChange={() => toggleSection(item.key)}
                    className="accent-teal-600"
                  />
                  <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Live snapshot preview strip */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-2">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Preparing live Cohort 2 summary…
            </div>
          ) : report ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-900 dark:text-slate-100">Snapshot ready</p>
              <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                {report.activeMembers} active members · {report.teamsCount} teams · {report.votingRounds.length} voting round{report.votingRounds.length === 1 ? '' : 's'} · {report.attendanceRateAvg}% attendance
              </p>
              <p className="inline-flex items-center gap-1.5 text-[11px] text-teal-700 dark:text-teal-400">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                PII-free output — member emails and env-var values are never included.
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">Unable to load snapshot right now.</p>
          )}
        </div>

        {/* Download actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="secondary"
            disabled={loading || !report || exporting !== null}
            onClick={() => void handleExport('csv')}
          >
            {exporting === 'csv' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
            Download CSV
          </Button>
          <Button
            disabled={loading || !report || exporting !== null}
            onClick={() => void handleExport('pdf')}
          >
            {exporting === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            Download PDF
          </Button>
        </div>
      </div>
    </Modal>
  );
}
