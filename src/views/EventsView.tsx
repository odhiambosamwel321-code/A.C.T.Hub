import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  Pause,
  Play,
  Plus,
  Presentation,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAX_LENGTHS,
  type PresentationEvent,
  type PresentationSlot,
  type Team,
  type TeamBookingLock,
} from '../types/hub';
import { formatEatDateTime, formatEatTime, isSafeHttpUrl, safeHref, slugId, tsToMs } from '../lib/utils';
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
import { BrandLogo } from '../components/BrandLogo';

export function EventsView() {
  const { firebaseUser, isAdmin } = useAuth();
  const [events, setEvents] = useState<PresentationEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [slots, setSlots] = useState<PresentationSlot[]>([]);
  const [locks, setLocks] = useState<TeamBookingLock[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create event modal
  const [eventModal, setEventModal] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evDate, setEvDate] = useState(() => {
    const dt = new Date(Date.now() + 72 * 3600 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [evLocation, setEvLocation] = useState('Nairobi Hub / Google Meet');
  const [evDuration, setEvDuration] = useState(10);
  const [evSlotCount, setEvSlotCount] = useState(6);

  // Book slot modal
  const [bookSlot, setBookSlot] = useState<PresentationSlot | null>(null);
  const [bookTeamId, setBookTeamId] = useState('');
  const [bookTitle, setBookTitle] = useState('');
  const [bookSlidesUrl, setBookSlidesUrl] = useState('');

  // Full-screen Present Mode
  const [presentOpen, setPresentOpen] = useState(false);
  const [presentIndex, setPresentIndex] = useState(0);
  const [timerSeconds, setTimerSeconds] = useState(600);
  const [timerRunning, setTimerRunning] = useState(false);

  const loadBase = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [evSnap, teamSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'events'),
            where('status', 'in', ['upcoming', 'live', 'completed']),
            limit(40),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'events');
        }),
        getDocs(query(collection(db, 'teams'), where('leadUid', '!=', ''), limit(60))).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'teams');
        }),
      ]);

      if (evSnap) {
        const list = evSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PresentationEvent, 'id'>) }))
          .sort((a, b) => tsToMs(a.eventDate) - tsToMs(b.eventDate));
        setEvents(list);
        setSelectedEventId((prev) => (prev && list.some((e) => e.id === prev) ? prev : list[0]?.id || ''));
      }
      if (teamSnap) {
        setTeams(
          teamSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Team, 'id'>) }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      }
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (!firebaseUser || !selectedEventId) {
      setSlots([]);
      setLocks([]);
      return;
    }
    const slotQ = query(
      collection(db, 'events', selectedEventId, 'slots'),
      where('eventId', '==', selectedEventId),
      limit(40),
    );
    const lockQ = query(
      collection(db, 'events', selectedEventId, 'team_bookings'),
      where('eventId', '==', selectedEventId),
      limit(40),
    );

    const u1 = onSnapshot(
      slotQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PresentationSlot, 'id'>) }))
          .sort((a, b) => a.slotOrder - b.slotOrder);
        setSlots(list);
      },
      (err) => setError(formatUserFacingError(err)),
    );
    const u2 = onSnapshot(
      lockQ,
      (snap) => {
        setLocks(snap.docs.map((d) => d.data() as TeamBookingLock));
      },
      (err) => setError(formatUserFacingError(err)),
    );

    return () => {
      u1();
      u2();
    };
  }, [firebaseUser, selectedEventId]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId],
  );

  const myTeams = useMemo(() => {
    if (!firebaseUser) return [];
    if (isAdmin) return teams;
    return teams.filter((t) => t.leadUid === firebaseUser.uid || t.memberUids.includes(firebaseUser.uid));
  }, [teams, firebaseUser, isAdmin]);

  const bookedSlots = useMemo(() => slots.filter((s) => Boolean(s.teamId)), [slots]);

  const openPresentMode = useCallback(
    (startIndex = 0) => {
      if (!selectedEvent) return;
      setPresentIndex(Math.max(0, Math.min(startIndex, Math.max(0, slots.length - 1))));
      setTimerSeconds((selectedEvent.slotDurationMinutes || 10) * 60);
      setTimerRunning(false);
      setPresentOpen(true);
    },
    [selectedEvent, slots.length],
  );

  // Timer tick in Present Mode
  useEffect(() => {
    if (!presentOpen || !timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [presentOpen, timerRunning]);

  // Keyboard shortcuts in Present Mode
  useEffect(() => {
    if (!presentOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresentOpen(false);
        setTimerRunning(false);
      } else if (e.key === 'ArrowRight') {
        setPresentIndex((idx) => Math.min(slots.length - 1, idx + 1));
        setTimerSeconds((selectedEvent?.slotDurationMinutes || 10) * 60);
        setTimerRunning(false);
      } else if (e.key === 'ArrowLeft') {
        setPresentIndex((idx) => Math.max(0, idx - 1));
        setTimerSeconds((selectedEvent?.slotDurationMinutes || 10) * 60);
        setTimerRunning(false);
      } else if (e.key === ' ') {
        e.preventDefault();
        setTimerRunning((r) => !r);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presentOpen, slots.length, selectedEvent?.slotDurationMinutes]);

  const createEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    const start = new Date(evDate);
    if (Number.isNaN(start.getTime())) {
      setError('Enter a valid event start date and time.');
      return;
    }
    const duration = Math.max(3, Math.min(60, Number(evDuration)));
    const count = Math.max(1, Math.min(20, Number(evSlotCount)));

    setBusy(true);
    setError(null);
    try {
      const eventId = slugId('event');
      const batch = writeBatch(db);
      batch.set(doc(db, 'events', eventId), {
        title: evTitle.trim().slice(0, MAX_LENGTHS.title),
        description: evDesc.trim().slice(0, MAX_LENGTHS.summary),
        eventDate: Timestamp.fromDate(start),
        locationOrLink: evLocation.trim().slice(0, MAX_LENGTHS.url),
        slotDurationMinutes: duration,
        status: 'upcoming',
        createdByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (let i = 0; i < count; i += 1) {
        const slotStartMs = start.getTime() + i * duration * 60 * 1000;
        const slotId = `slot_${String(i + 1).padStart(2, '0')}`;
        const slotTs = Timestamp.fromMillis(slotStartMs);
        batch.set(doc(db, 'events', eventId, 'slots', slotId), {
          eventId,
          slotOrder: i + 1,
          label: `Slot ${i + 1} · ${formatEatTime(slotTs)}`,
          startsAt: slotTs,
          teamId: '',
          teamName: '',
          presentationTitle: '',
          slidesUrl: '',
          bookedByUid: '',
        });
      }

      await batch.commit();
      setEventModal(false);
      setEvTitle('');
      setEvDesc('');
      setSelectedEventId(eventId);
      setNotice(`Event created with ${count} bookable EAT slots.`);
      await loadBase();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const openBookModal = (slot: PresentationSlot) => {
    const firstUnlocked = myTeams.find((t) => !locks.some((l) => l.teamId === t.id));
    setBookSlot(slot);
    setBookTeamId(firstUnlocked?.id || myTeams[0]?.id || '');
    setBookTitle(firstUnlocked?.projectTitle || '');
    setBookSlidesUrl('');
  };

  const confirmAtomicBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedEventId || !bookSlot || !bookTeamId) return;
    if (!isSafeHttpUrl(bookSlidesUrl)) {
      setError('Slides URL must start with http:// or https://');
      return;
    }
    const team = teams.find((t) => t.id === bookTeamId);
    if (!team) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await runTransaction(db, async (tx) => {
        const lockRef = doc(db, 'events', selectedEventId, 'team_bookings', bookTeamId);
        const slotRef = doc(db, 'events', selectedEventId, 'slots', bookSlot.id);
        const [lockSnap, slotSnap] = await Promise.all([tx.get(lockRef), tx.get(slotRef)]);

        if (lockSnap.exists()) {
          throw new Error(`"${team.name}" already has a booked slot in this event. Release it first to switch.`);
        }
        if (!slotSnap.exists()) {
          throw new Error('Selected slot no longer exists.');
        }
        const liveSlot = slotSnap.data() as PresentationSlot;
        if (liveSlot.teamId) {
          throw new Error(`This slot was just booked by ${liveSlot.teamName}. Please choose another slot.`);
        }

        tx.set(lockRef, {
          eventId: selectedEventId,
          teamId: bookTeamId,
          slotId: bookSlot.id,
          bookedByUid: firebaseUser.uid,
          bookedAt: serverTimestamp(),
        });
        tx.update(slotRef, {
          teamId: bookTeamId,
          teamName: team.name.slice(0, 100),
          presentationTitle: (bookTitle.trim() || team.projectTitle || team.name).slice(0, MAX_LENGTHS.projectTitle),
          slidesUrl: bookSlidesUrl.trim().slice(0, MAX_LENGTHS.url),
          bookedByUid: firebaseUser.uid,
          bookedAt: serverTimestamp(),
        });
      });
      setBookSlot(null);
      setNotice(`Locked ${bookSlot.label} for ${team.name}.`);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const releaseSlot = async (slot: PresentationSlot) => {
    if (!selectedEventId || !slot.teamId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await runTransaction(db, async (tx) => {
        const lockRef = doc(db, 'events', selectedEventId, 'team_bookings', slot.teamId);
        const slotRef = doc(db, 'events', selectedEventId, 'slots', slot.id);
        tx.delete(lockRef);
        tx.update(slotRef, {
          teamId: '',
          teamName: '',
          presentationTitle: '',
          slidesUrl: '',
          bookedByUid: '',
          bookedAt: deleteField(),
        });
      });
      setNotice(`Released ${slot.label}.`);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const currentPresentSlot = slots[presentIndex];
  const presentMins = Math.floor(timerSeconds / 60);
  const presentSecs = timerSeconds % 60;
  const timerWarning = timerSeconds > 0 && timerSeconds <= 60;
  const timerExpired = timerSeconds === 0;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Presentation Events & Slots"
        description="Atomic 1-slot-per-team-per-event booking in EAT, paired with full-screen Present Mode."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {selectedEvent && slots.length > 0 && (
              <Button variant="amber" onClick={() => openPresentMode(0)}>
                <Maximize2 className="w-4 h-4" />
                Present Mode
              </Button>
            )}
            {isAdmin && (
              <Button onClick={() => setEventModal(true)}>
                <Plus className="w-4 h-4" />
                New event
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : events.length === 0 ? (
        <EmptyState
          icon={<Presentation className="w-8 h-8" />}
          title="No presentation events scheduled"
          description={
            isAdmin
              ? 'Create a Demo Day event with automatic EAT time slots so teams can reserve their spot.'
              : 'Demo Day schedules and slot booking will appear here once posted.'
          }
          action={
            isAdmin ? (
              <Button onClick={() => setEventModal(true)}>
                <Plus className="w-4 h-4" />
                Schedule event
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Event selector strip */}
          <div className="flex flex-wrap items-center gap-2">
            {events.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => setSelectedEventId(ev.id)}
                className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
                  ev.id === selectedEventId
                    ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30 text-teal-800 dark:text-teal-200'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {ev.title}
              </button>
            ))}
          </div>

          {selectedEvent && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
              <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {formatEatDateTime(selectedEvent.eventDate)} · {selectedEvent.slotDurationMinutes} min/slot ·{' '}
                    {bookedSlots.length}/{slots.length} booked
                  </p>
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-50">
                    {selectedEvent.title}
                  </h2>
                  {selectedEvent.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-400">{selectedEvent.description}</p>
                  )}
                  {selectedEvent.locationOrLink && (
                    <p className="text-xs text-teal-700 dark:text-teal-400">
                      Location / link: {selectedEvent.locationOrLink}
                    </p>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {slots.map((slot, idx) => {
                  const isBooked = Boolean(slot.teamId);
                  const ownsSlot =
                    isBooked &&
                    (isAdmin || myTeams.some((t) => t.id === slot.teamId));
                  const slideHref = safeHref(slot.slidesUrl);
                  return (
                    <div
                      key={slot.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {slot.label}
                        </p>
                        {isBooked ? (
                          <>
                            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                              {slot.teamName}{' '}
                              <span className="font-normal text-slate-500 dark:text-slate-400">
                                — {slot.presentationTitle}
                              </span>
                            </h3>
                            {slideHref && (
                              <a
                                href={slideHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-400 hover:underline"
                              >
                                Slide deck <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </>
                        ) : (
                          <p className="text-sm text-slate-500 dark:text-slate-400">Available slot</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openPresentMode(idx)}
                        >
                          Present
                        </Button>
                        {!isBooked && myTeams.length > 0 && (
                          <Button size="sm" onClick={() => openBookModal(slot)}>
                            Book slot
                          </Button>
                        )}
                        {ownsSlot && (
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={() => void releaseSlot(slot)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Release
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Event Modal */}
      <Modal
        open={eventModal}
        onClose={() => setEventModal(false)}
        title="Schedule presentation event"
        subtitle="Automatically generates sequential EAT time slots."
      >
        <form onSubmit={createEvent} className="space-y-4">
          <Field label="Event title">
            <Input
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              maxLength={MAX_LENGTHS.title}
              placeholder="Cohort 2 Final Demo Day"
              required
            />
          </Field>
          <Field label="Description">
            <Textarea
              rows={2}
              value={evDesc}
              onChange={(e) => setEvDesc(e.target.value)}
              maxLength={MAX_LENGTHS.summary}
              placeholder="Live presentations followed by Q&A."
            />
          </Field>
          <Field label="Start date & time (local)">
            <Input
              type="datetime-local"
              value={evDate}
              onChange={(e) => setEvDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Venue or meeting link">
            <Input
              value={evLocation}
              onChange={(e) => setEvLocation(e.target.value)}
              maxLength={MAX_LENGTHS.url}
              placeholder="Nairobi Hub / Google Meet"
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Minutes per slot (3–60)">
              <Input
                type="number"
                min={3}
                max={60}
                value={evDuration}
                onChange={(e) => setEvDuration(Number(e.target.value))}
                required
              />
            </Field>
            <Field label="Number of slots (1–20)">
              <Input
                type="number"
                min={1}
                max={20}
                value={evSlotCount}
                onChange={(e) => setEvSlotCount(Number(e.target.value))}
                required
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEventModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Create event & slots'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Book Slot Modal */}
      <Modal
        open={Boolean(bookSlot)}
        onClose={() => setBookSlot(null)}
        title={`Book ${bookSlot?.label || 'slot'}`}
        subtitle="Each team can atomically hold at most 1 slot per event."
      >
        <form onSubmit={confirmAtomicBooking} className="space-y-4">
          <Field label="Team">
            <Select value={bookTeamId} onChange={(e) => setBookTeamId(e.target.value)}>
              {myTeams.map((t) => {
                const locked = locks.some((l) => l.teamId === t.id);
                return (
                  <option key={t.id} value={t.id}>
                    {t.name} {locked ? '(Already booked in this event)' : ''}
                  </option>
                );
              })}
            </Select>
          </Field>
          <Field label="Presentation title">
            <Input
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              maxLength={MAX_LENGTHS.projectTitle}
              placeholder="Live MVP Demo"
              required
            />
          </Field>
          <Field label="Optional slides URL (https:// only)">
            <Input
              value={bookSlidesUrl}
              onChange={(e) => setBookSlidesUrl(e.target.value)}
              maxLength={MAX_LENGTHS.url}
              placeholder="https://docs.google.com/presentation/..."
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setBookSlot(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !bookTeamId}>
              {busy ? 'Booking…' : 'Confirm booking'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Full-Screen Present Mode */}
      {presentOpen && selectedEvent && currentPresentSlot && (
        <div
          className="fixed inset-0 z-[100] bg-[#070C17] text-slate-100 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Full-screen Present Mode"
        >
          <header className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <BrandLogo variant="mark" size="sm" />
              <div className="min-w-0">
                <p className="text-xs text-teal-400 font-medium truncate">{selectedEvent.title}</p>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  Slot {presentIndex + 1} of {slots.length} · {currentPresentSlot.label}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPresentOpen(false);
                setTimerRunning(false);
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
              Exit (Esc)
            </button>
          </header>

          <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-12 text-center gap-8 overflow-y-auto">
            <div className="space-y-3 max-w-3xl">
              <p className="text-sm font-medium text-amber-400">
                {currentPresentSlot.teamId ? 'Now presenting' : 'Open slot'}
              </p>
              <h2 className="text-4xl sm:text-6xl font-bold tracking-tight text-white [text-wrap:balance]">
                {currentPresentSlot.teamId ? currentPresentSlot.teamName : 'Unassigned Slot'}
              </h2>
              {currentPresentSlot.presentationTitle && (
                <p className="text-xl sm:text-2xl text-slate-300 font-normal">
                  {currentPresentSlot.presentationTitle}
                </p>
              )}
              {safeHref(currentPresentSlot.slidesUrl) && (
                <div className="pt-2">
                  <a
                    href={safeHref(currentPresentSlot.slidesUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600/20 border border-teal-500/40 text-teal-200 hover:bg-teal-600/30 text-sm font-medium"
                  >
                    Open presentation slides
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              )}
            </div>

            <div className="space-y-4">
              <div
                className={`font-mono text-7xl sm:text-8xl font-semibold tabular-nums tracking-tight ${
                  timerExpired
                    ? 'text-red-400'
                    : timerWarning
                      ? 'text-amber-400'
                      : 'text-teal-300'
                }`}
              >
                {String(presentMins).padStart(2, '0')}:{String(presentSecs).padStart(2, '0')}
              </div>
              {timerExpired && (
                <p className="text-sm font-medium text-red-400">Time is up — wrap up for Q&A</p>
              )}
              {timerWarning && (
                <p className="text-sm font-medium text-amber-400">One minute remaining</p>
              )}
              <div className="flex items-center justify-center gap-3 pt-2">
                <Button
                  variant={timerRunning ? 'amber' : 'primary'}
                  onClick={() => setTimerRunning((r) => !r)}
                >
                  {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {timerRunning ? 'Pause' : 'Start timer'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setTimerSeconds((selectedEvent.slotDurationMinutes || 10) * 60);
                    setTimerRunning(false);
                  }}
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset
                </Button>
              </div>
            </div>
          </div>

          <footer className="flex items-center justify-between px-6 py-4 border-t border-slate-800 gap-4">
            <Button
              variant="secondary"
              size="sm"
              disabled={presentIndex <= 0}
              onClick={() => {
                setPresentIndex((i) => Math.max(0, i - 1));
                setTimerSeconds((selectedEvent.slotDurationMinutes || 10) * 60);
                setTimerRunning(false);
              }}
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </Button>
            <p className="text-xs text-slate-400 hidden sm:block">
              Shortcuts: Left/Right arrows switch slots · Space toggles timer · Esc exits
            </p>
            <Button
              variant="secondary"
              size="sm"
              disabled={presentIndex >= slots.length - 1}
              onClick={() => {
                setPresentIndex((i) => Math.min(slots.length - 1, i + 1));
                setTimerSeconds((selectedEvent.slotDurationMinutes || 10) * 60);
                setTimerRunning(false);
              }}
            >
              Next slot
              <ChevronRight className="w-4 h-4" />
            </Button>
          </footer>
        </div>
      )}
    </div>
  );
}
