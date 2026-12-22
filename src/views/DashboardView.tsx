import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { ArrowRight, Calendar, Download, Edit3, ExternalLink, Pause, Play, Presentation, UsersRound, Vote } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  COHORT_NAME,
  COHORT_TIMEZONE,
  MAX_LENGTHS,
  type AttendanceRecord,
  type HubConfig,
  type NavSection,
  type PresentationEvent,
  type Team,
  type VotingRound,
} from '../types/hub';
import { computeAttendanceStanding, formatCountdown, formatEatDateTime, isSafeHttpUrl, safeHref, tsToMs } from '../lib/utils';
import { Button, ErrorBanner, Field, Input, LoadingSkeleton, Modal, SectionHeader, SuccessBanner, Textarea } from '../components/Ui';
import { BrandLogo, COHORT_GROUP_PHOTO_SRC } from '../components/BrandLogo';
import { ExportReportModal } from '../components/ExportReportModal';

const DEMO_BANNER = '/src/assets/images/demo_day_banner_1797890592389.jpg';

export function DashboardView({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  const { firebaseUser, profile, isAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [hubConfig, setHubConfig] = useState<HubConfig | null>(null);
  const [openRounds, setOpenRounds] = useState<VotingRound[]>([]);
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [nextEvent, setNextEvent] = useState<PresentationEvent | null>(null);
  const [myAttendance, setMyAttendance] = useState<AttendanceRecord[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [bannerBroken, setBannerBroken] = useState(false);
  const [groupBroken, setGroupBroken] = useState(false);
  const [reelIndex, setReelIndex] = useState<0 | 1>(0);
  const [reelPlaying, setReelPlaying] = useState(true);

  const [editOpen, setEditOpen] = useState(false);
  const [focusWeek, setFocusWeek] = useState('');
  const [focusTitle, setFocusTitle] = useState('');
  const [focusSummary, setFocusSummary] = useState('');
  const [focusUrl, setFocusUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!reelPlaying) return;
    const id = window.setInterval(() => {
      setReelIndex((prev) => (prev === 0 ? 1 : 0));
    }, 6500);
    return () => window.clearInterval(id);
  }, [reelPlaying]);

  const loadDashboard = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [configSnap, roundsSnap, teamsSnap, eventsSnap, attendanceSnap] = await Promise.all([
        getDoc(doc(db, 'hub_config', 'main')).catch((err) => {
          handleFirestoreError(err, OperationType.GET, 'hub_config/main');
        }),
        getDocs(
          query(
            collection(db, 'voting_rounds'),
            where('status', '==', 'open'),
            limit(10),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'voting_rounds');
        }),
        getDocs(
          query(
            collection(db, 'teams'),
            where('memberUids', 'array-contains', firebaseUser.uid),
            limit(5),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'teams');
        }),
        getDocs(
          query(
            collection(db, 'events'),
            where('status', 'in', ['upcoming', 'live']),
            limit(10),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'events');
        }),
        getDocs(
          query(
            collection(db, 'attendance_records'),
            where('memberUid', '==', firebaseUser.uid),
            limit(100),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'attendance_records');
        }),
      ]);

      if (configSnap && configSnap.exists()) {
        setHubConfig(configSnap.data() as HubConfig);
      } else {
        setHubConfig(null);
      }

      if (roundsSnap) {
        const list = roundsSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<VotingRound, 'id'>) }))
          .sort((a, b) => tsToMs(a.closesAt) - tsToMs(b.closesAt));
        setOpenRounds(list);
      }

      if (teamsSnap) {
        setMyTeams(teamsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Team, 'id'>) })));
      }

      if (eventsSnap) {
        const evList = eventsSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PresentationEvent, 'id'>) }))
          .sort((a, b) => tsToMs(a.eventDate) - tsToMs(b.eventDate));
        setNextEvent(evList[0] || null);
      }

      if (attendanceSnap) {
        setMyAttendance(
          attendanceSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) })),
        );
      }
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const openFocusEditor = () => {
    setFocusWeek(hubConfig?.focusWeek || 'Week 1');
    setFocusTitle(hubConfig?.focusTitle || '');
    setFocusSummary(hubConfig?.focusSummary || '');
    setFocusUrl(hubConfig?.focusUrl || '');
    setEditOpen(true);
  };

  const saveFocus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    if (!focusTitle.trim()) {
      setError('Please enter a focus title.');
      return;
    }
    if (!isSafeHttpUrl(focusUrl)) {
      setError('Focus resource URL must start with http:// or https://');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await setDoc(doc(db, 'hub_config', 'main'), {
        cohortName: COHORT_NAME,
        timezone: COHORT_TIMEZONE,
        focusWeek: focusWeek.trim().slice(0, 60) || 'Current Week',
        focusTitle: focusTitle.trim().slice(0, 160),
        focusSummary: focusSummary.trim().slice(0, MAX_LENGTHS.summary),
        focusUrl: focusUrl.trim().slice(0, MAX_LENGTHS.url),
        seededStarter: hubConfig?.seededStarter ?? false,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      setEditOpen(false);
      setNotice('Pinned project focus updated.');
      await loadDashboard();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSaving(false);
    }
  };

  const standing = computeAttendanceStanding(myAttendance);
  const focusHref = safeHref(hubConfig?.focusUrl || '');

  const standingColor =
    standing.standing === 'Good Standing'
      ? 'text-teal-700 dark:text-teal-300'
      : standing.standing === 'Check-In Warning'
        ? 'text-amber-700 dark:text-amber-300'
        : 'text-red-700 dark:text-red-300';

  return (
    <div className="space-y-8">
      <SectionHeader
        title={`Welcome back, ${(profile?.displayName || 'Builder').split(' ')[0]}`}
        description="Cohort 2 overview across pinned learning focus, active voting rounds, your team, and upcoming demo day."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setExportOpen(true)}>
              <Download className="w-3.5 h-3.5" />
              Export report
            </Button>
            {isAdmin && (
              <Button variant="secondary" size="sm" onClick={openFocusEditor}>
                <Edit3 className="w-3.5 h-3.5" />
                Edit focus
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {/* Hero split: Pinned focus + Alternating Cohort 2 / Demo Day video-style reel */}
          <div className="grid lg:grid-cols-12 gap-6 items-stretch">
            <section className="lg:col-span-7 flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 sm:p-7 space-y-5">
              <div className="space-y-4">
                <BrandLogo variant="trademark" size="md" />
                <div className="space-y-2.5">
                  <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                    Pinned focus · {hubConfig?.focusWeek || 'Current cycle'} · EAT
                  </p>
                  <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
                    {hubConfig?.focusTitle || 'No pinned focus set yet'}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                    {hubConfig?.focusSummary ||
                      (isAdmin
                        ? 'Pin this week’s project milestone or learning brief so Cohort 2 stays aligned. You can also seed starter guides and policies from the Admin Console.'
                        : 'Your cohort administrator will pin this week’s project milestone and key reading here.')}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {focusHref && (
                  <a
                    href={focusHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-teal-600 hover:bg-teal-500 text-white transition-colors whitespace-nowrap"
                  >
                    Open resource
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <Button variant="secondary" onClick={() => onNavigate('library')}>
                  Browse deployment guides
                </Button>
                {isAdmin && !hubConfig?.seededStarter && (
                  <Button variant="amber" onClick={() => onNavigate('admin')}>
                    Initialize starter kit
                  </Button>
                )}
              </div>
            </section>

            <section
              className="lg:col-span-5 relative rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0F172A] overflow-hidden min-h-[280px] sm:min-h-[300px] flex flex-col justify-between p-5 sm:p-6"
              aria-label="Cohort 2 highlight reel"
            >
              {/* Slide 0: Cohort 2 team group photo */}
              {!groupBroken && (
                <img
                  src={COHORT_GROUP_PHOTO_SRC}
                  alt="AngilsTech Cohort 2 team group photo"
                  referrerPolicy="no-referrer"
                  onError={() => setGroupBroken(true)}
                  className={`absolute inset-0 w-full h-full object-cover object-[center_58%] transition-opacity duration-1000 ease-in-out ${
                    reelIndex === 0 ? 'opacity-100 animate-ken-burns-a' : 'opacity-0 pointer-events-none'
                  } ${!reelPlaying ? '[animation-play-state:paused]' : ''}`}
                />
              )}

              {/* Slide 1: Demo Day stage visual */}
              {!bannerBroken && (
                <img
                  src={DEMO_BANNER}
                  alt="Cohort 2 Demo Day stage"
                  referrerPolicy="no-referrer"
                  onError={() => setBannerBroken(true)}
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ease-in-out ${
                    reelIndex === 1 ? 'opacity-100 animate-ken-burns-b' : 'opacity-0 pointer-events-none'
                  } ${!reelPlaying ? '[animation-play-state:paused]' : ''}`}
                />
              )}

              {/* Gradient scrim ensuring crisp text legibility */}
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/95 via-[#0B1120]/45 to-[#0B1120]/40"
                aria-hidden="true"
              />

              {/* Top reel controls */}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 rounded-lg bg-[#0B1120]/60 backdrop-blur-xs p-0.5 ring-1 ring-white/15">
                  <button
                    type="button"
                    onClick={() => setReelIndex(0)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      reelIndex === 0 ? 'bg-white/20 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Cohort 2
                  </button>
                  <button
                    type="button"
                    onClick={() => setReelIndex(1)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      reelIndex === 1 ? 'bg-white/20 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Demo Day
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setReelPlaying((p) => !p)}
                  aria-label={reelPlaying ? 'Pause highlight reel' : 'Play highlight reel'}
                  className="w-7 h-7 rounded-lg bg-[#0B1120]/60 backdrop-blur-xs ring-1 ring-white/15 flex items-center justify-center text-white hover:bg-[#0B1120]/80 transition-colors cursor-pointer shrink-0"
                >
                  {reelPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Contextual caption per slide */}
              <div className="relative z-10 space-y-2 text-white pt-10">
                {reelIndex === 0 ? (
                  <>
                    <p className="text-xs font-medium text-teal-300 flex items-center gap-1.5">
                      <UsersRound className="w-3.5 h-3.5" />
                      AngilsTech Cohort 2
                    </p>
                    <h3 className="text-xl font-semibold leading-snug">
                      Builders shipping together
                    </h3>
                    <p className="text-xs text-slate-200/90">
                      Engineering teams collaborating across tracks in East Africa Time.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('teams')}
                      className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-teal-300 hover:text-teal-200 cursor-pointer"
                    >
                      Explore teams & slides
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-medium text-amber-300 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      Next demo day
                    </p>
                    {nextEvent ? (
                      <>
                        <h3 className="text-xl font-semibold leading-snug">{nextEvent.title}</h3>
                        <p className="text-xs text-slate-200/90 font-mono tabular-nums">
                          {formatEatDateTime(nextEvent.eventDate)} · {nextEvent.slotDurationMinutes} min slots
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate('events')}
                          className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-teal-300 hover:text-teal-200 cursor-pointer"
                        >
                          Book slot or launch Present Mode
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        <h3 className="text-xl font-semibold leading-snug">No upcoming event scheduled</h3>
                        <p className="text-xs text-slate-200/90">
                          Upcoming presentation slots will appear here once created by an admin.
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate('events')}
                          className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-teal-300 hover:text-teal-200 cursor-pointer"
                        >
                          View presentation events
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>

              {/* Thin bottom progress bar synced to reel interval */}
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15 z-10 overflow-hidden" aria-hidden="true">
                {reelPlaying ? (
                  <div
                    key={`${reelIndex}-play`}
                    className="h-full w-full bg-teal-400 animate-reel-progress"
                  />
                ) : (
                  <div className="h-full w-1/3 bg-white/40" />
                )}
              </div>
            </section>
          </div>

          {/* 3-column summary strip */}
          <div className="grid md:grid-cols-3 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Open voting rounds</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                  {openRounds.length}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {openRounds[0]
                    ? `Next closes in ${formatCountdown(tsToMs(openRounds[0].closesAt), nowMs)}`
                    : 'No active ballots right now'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('voting')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline self-start cursor-pointer"
              >
                Go to voting rounds
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">My team</p>
                <p className="text-xl font-semibold text-slate-900 dark:text-slate-50 truncate">
                  {myTeams[0]?.name || 'Unassigned'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  {myTeams[0]
                    ? `${myTeams[0].memberUids.length} members · ${myTeams[0].projectTitle || 'Project in progress'}`
                    : 'Join or create a team to submit slides and book demo slots.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('teams')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline self-start cursor-pointer"
              >
                Open teams & slides
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Attendance standing</p>
                <p className={`text-xl font-semibold ${standingColor}`}>{standing.standing}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  {standing.weightedAbsences} weighted abs · {standing.lateTowardNext}/3 lates
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline self-start cursor-pointer"
              >
                View roll call history
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Active voting round countdown list */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Active voting countdowns
              </h2>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('voting')}>
                View all rounds
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>

            {openRounds.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Vote className="w-5 h-5 text-slate-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No voting rounds open right now</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Past round results and confirmed winners are archived under Voting Rounds.
                    </p>
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => onNavigate('voting')}>
                  Open rounds
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
                {openRounds.map((round) => {
                  const targetMs = tsToMs(round.closesAt);
                  const expired = nowMs >= targetMs;
                  return (
                    <div
                      key={round.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {round.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Up to {round.maxVotesPerMember} votes per member · Closes {formatEatDateTime(round.closesAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <span
                          className={`font-mono text-sm font-medium tabular-nums ${
                            expired ? 'text-amber-600 dark:text-amber-400' : 'text-teal-700 dark:text-teal-300'
                          }`}
                        >
                          {formatCountdown(targetMs, nowMs)}
                        </span>
                        <Button size="sm" onClick={() => onNavigate('voting')}>
                          {expired ? 'View results' : 'Cast vote'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Quick links row */}
          <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('scheduler')}
              className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-teal-500/50 p-5 transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-teal-600 dark:text-teal-400 mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">EAT Availability Grid</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Mark Morning, Afternoon, or Evening availability to rank best meeting overlaps.
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('directory')}
              className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-teal-500/50 p-5 transition-colors cursor-pointer"
            >
              <UsersRound className="w-4 h-4 text-teal-600 dark:text-teal-400 mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">PII-Free Member Directory</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Discover teammates by track and skills without exposing private member emails.
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-teal-500/50 p-5 transition-colors cursor-pointer"
            >
              <Presentation className="w-4 h-4 text-amber-600 dark:text-amber-400 mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Demo Day & Present Mode</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Lock one slot per team atomically and run full-screen timed presentations.
              </p>
            </button>
          </section>
        </>
      )}

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit pinned focus"
        subtitle="Displayed at the top of every Cohort 2 member dashboard."
      >
        <form onSubmit={saveFocus} className="space-y-4">
          <Field label="Cycle or week label">
            <Input
              value={focusWeek}
              onChange={(e) => setFocusWeek(e.target.value)}
              maxLength={60}
              placeholder="Week 6"
              required
            />
          </Field>
          <Field label="Focus title">
            <Input
              value={focusTitle}
              onChange={(e) => setFocusTitle(e.target.value)}
              maxLength={160}
              placeholder="Production hardening & Demo Day dry runs"
              required
            />
          </Field>
          <Field label="Summary">
            <Textarea
              rows={4}
              value={focusSummary}
              onChange={(e) => setFocusSummary(e.target.value)}
              maxLength={MAX_LENGTHS.summary}
              placeholder="Outline key milestones, deadlines in EAT, and deliverables."
            />
          </Field>
          <Field label="Optional resource URL (https:// only)">
            <Input
              value={focusUrl}
              onChange={(e) => setFocusUrl(e.target.value)}
              maxLength={MAX_LENGTHS.url}
              placeholder="https://..."
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save focus'}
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
