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
  where,
  writeBatch,
} from 'firebase/firestore';
import { CheckSquare, Plus, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAX_LENGTHS,
  type AttendanceRecord,
  type AttendanceSession,
  type AttendanceStatus,
  type DirectoryProfile,
  type SessionType,
} from '../types/hub';
import { computeAttendanceStanding, formatEatDateTime, slugId, tsToMs } from '../lib/utils';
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

const STATUS_OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: 'present', label: 'Present' },
  { value: 'late', label: 'Late' },
  { value: 'excused', label: 'Excused' },
  { value: 'absent', label: 'Absent' },
];

export function AttendanceView() {
  const { firebaseUser, isAdmin } = useAuth();
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [members, setMembers] = useState<DirectoryProfile[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create session modal
  const [sessionModal, setSessionModal] = useState(false);
  const [sTitle, setSTitle] = useState('');
  const [sType, setSType] = useState<SessionType>('standup');
  const [sDate, setSDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [sNotes, setSNotes] = useState('');

  const loadAll = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const recQuery = isAdmin
        ? query(collection(db, 'attendance_records'), limit(500))
        : query(
            collection(db, 'attendance_records'),
            where('memberUid', '==', firebaseUser.uid),
            limit(200),
          );

      const [sessSnap, recSnap, memSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'attendance_sessions'),
            where('sessionType', 'in', ['standup', 'workshop', 'demo_day', 'review']),
            limit(60),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'attendance_sessions');
        }),
        getDocs(recQuery).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'attendance_records');
        }),
        isAdmin
          ? getDocs(
              query(collection(db, 'directory'), where('status', '==', 'active'), limit(150)),
            ).catch((err) => {
              handleFirestoreError(err, OperationType.LIST, 'directory');
            })
          : Promise.resolve(null),
      ]);

      if (sessSnap) {
        const list = sessSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceSession, 'id'>) }))
          .sort((a, b) => tsToMs(b.sessionDate) - tsToMs(a.sessionDate));
        setSessions(list);
        setSelectedSessionId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0]?.id || ''));
      }
      if (recSnap) {
        setRecords(recSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) })));
      }
      if (memSnap) {
        setMembers(
          memSnap.docs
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
  }, [firebaseUser?.uid, isAdmin]);

  // Populate roll-call drafts when selected session changes
  useEffect(() => {
    if (!isAdmin || !selectedSessionId) return;
    const map: Record<string, AttendanceStatus> = {};
    for (const m of members) {
      const existing = records.find(
        (r) => r.sessionId === selectedSessionId && r.memberUid === m.uid,
      );
      map[m.uid] = existing?.status || 'present';
    }
    setDraftStatuses(map);
  }, [isAdmin, selectedSessionId, members, records]);

  const myRecords = useMemo(
    () => records.filter((r) => r.memberUid === firebaseUser?.uid),
    [records, firebaseUser?.uid],
  );
  const myStanding = useMemo(() => computeAttendanceStanding(myRecords), [myRecords]);

  const cohortStandings = useMemo(() => {
    if (!isAdmin) return [];
    return members.map((m) => {
      const recs = records.filter((r) => r.memberUid === m.uid);
      return { member: m, summary: computeAttendanceStanding(recs) };
    });
  }, [isAdmin, members, records]);

  const createSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    const dt = new Date(sDate);
    if (Number.isNaN(dt.getTime())) {
      setError('Enter a valid session date.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = slugId('sess');
      await setDoc(doc(db, 'attendance_sessions', id), {
        title: sTitle.trim().slice(0, MAX_LENGTHS.title),
        sessionDate: Timestamp.fromDate(dt),
        sessionType: sType,
        notes: sNotes.trim().slice(0, MAX_LENGTHS.sessionNotes),
        createdByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSessionModal(false);
      setSTitle('');
      setSNotes('');
      setSelectedSessionId(id);
      setNotice('Attendance session created. Ready for roll call.');
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const saveRollCall = async () => {
    if (!firebaseUser || !isAdmin || !selectedSessionId) return;
    setBusy(true);
    setError(null);
    try {
      const batch = writeBatch(db);
      for (const m of members) {
        const recId = `${selectedSessionId}_${m.uid}`;
        const status = draftStatuses[m.uid] || 'present';
        batch.set(doc(db, 'attendance_records', recId), {
          sessionId: selectedSessionId,
          memberUid: m.uid,
          memberName: m.displayName.slice(0, MAX_LENGTHS.displayName),
          status,
          note: '',
          recordedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setNotice('Roll call saved and standings recalculated.');
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const standingTone = (standing: string) => {
    if (standing === 'Good Standing') return 'text-teal-700 dark:text-teal-300';
    if (standing === 'Check-In Warning') return 'text-amber-700 dark:text-amber-300';
    return 'text-red-700 dark:text-red-300';
  };

  const selectedSession = sessions.find((s) => s.id === selectedSessionId);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Attendance Tracking"
        description="Session roll call with automatic standing calculation: 3 lates = 1 weighted absence (0 Good Standing · 1 Check-In Warning · 2 Action Plan · 3+ Escalated)."
        actions={
          isAdmin ? (
            <Button onClick={() => setSessionModal(true)}>
              <Plus className="w-4 h-4" />
              New session
            </Button>
          ) : undefined
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="space-y-6">
          {/* Personal standing summary */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 grid sm:grid-cols-2 lg:grid-cols-5 gap-6">
            <div className="lg:col-span-2 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Your current standing</p>
              <p className={`text-2xl font-semibold ${standingTone(myStanding.standing)}`}>
                {myStanding.standing}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {myStanding.weightedAbsences} weighted absence{myStanding.weightedAbsences === 1 ? '' : 's'} ·{' '}
                {myStanding.lateTowardNext}/3 lates toward next
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Present</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {myStanding.present}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Late / Excused</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {myStanding.late} / {myStanding.excused}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Absent / Rate</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {myStanding.absent} · {myStanding.attendanceRate}%
              </p>
            </div>
          </section>

          {sessions.length === 0 ? (
            <EmptyState
              icon={<CheckSquare className="w-8 h-8" />}
              title="No attendance sessions yet"
              description={
                isAdmin
                  ? 'Create a standup, workshop, or Demo Day session to begin recording roll call.'
                  : 'Your attendance record will appear here after your first Cohort 2 session.'
              }
              action={
                isAdmin ? (
                  <Button onClick={() => setSessionModal(true)}>Create first session</Button>
                ) : undefined
              }
            />
          ) : isAdmin ? (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              {/* Sessions list */}
              <aside className="lg:col-span-4 space-y-2">
                {sessions.map((sess) => {
                  const selected = sess.id === selectedSessionId;
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => setSelectedSessionId(sess.id)}
                      className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                        selected
                          ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/25'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]'
                      }`}
                    >
                      <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                        {sess.sessionType.replace('_', ' ')} · {formatEatDateTime(sess.sessionDate)}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {sess.title}
                      </p>
                    </button>
                  );
                })}
              </aside>

              {/* Admin roll-call table */}
              <div className="lg:col-span-8 space-y-5">
                {selectedSession && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
                    <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                          {selectedSession.title}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {formatEatDateTime(selectedSession.sessionDate)}
                        </p>
                      </div>
                      <Button size="sm" disabled={busy || members.length === 0} onClick={() => void saveRollCall()}>
                        <Save className="w-3.5 h-3.5" />
                        {busy ? 'Saving…' : 'Save roll call'}
                      </Button>
                    </div>

                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {members.map((m) => (
                        <div key={m.uid} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {m.displayName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{m.track}</p>
                          </div>
                          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0">
                            {STATUS_OPTIONS.map((opt) => {
                              const active = (draftStatuses[m.uid] || 'present') === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() =>
                                    setDraftStatuses((prev) => ({ ...prev, [m.uid]: opt.value }))
                                  }
                                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                                    active
                                      ? opt.value === 'present'
                                        ? 'bg-teal-600 text-white'
                                        : opt.value === 'late'
                                          ? 'bg-amber-600 text-white'
                                          : opt.value === 'absent'
                                            ? 'bg-red-600 text-white'
                                            : 'bg-slate-600 text-white'
                                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Cohort standing overview */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Cohort standing overview
                    </h3>
                  </div>
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-5 font-medium">Member</th>
                        <th className="py-2.5 px-3 font-medium text-right">P / L / E / A</th>
                        <th className="py-2.5 px-3 font-medium text-right">Weighted abs</th>
                        <th className="py-2.5 px-5 font-medium">Standing</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {cohortStandings.map(({ member, summary }) => (
                        <tr key={member.uid}>
                          <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-slate-100">
                            {member.displayName}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                            {summary.present} / {summary.late} / {summary.excused} / {summary.absent}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                            {summary.weightedAbsences}
                          </td>
                          <td className={`py-2.5 px-5 text-xs font-medium ${standingTone(summary.standing)}`}>
                            {summary.standing}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* Member personal session history */
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Your session history
                </h2>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {sessions.map((sess) => {
                  const rec = myRecords.find((r) => r.sessionId === sess.id);
                  const st = rec?.status || 'unmarked';
                  const tone =
                    st === 'present'
                      ? 'text-teal-700 dark:text-teal-400'
                      : st === 'late'
                        ? 'text-amber-700 dark:text-amber-400'
                        : st === 'absent'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-500 dark:text-slate-400';
                  return (
                    <div key={sess.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{sess.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {sess.sessionType.replace('_', ' ')} · {formatEatDateTime(sess.sessionDate)}
                        </p>
                      </div>
                      <span className={`text-xs font-medium capitalize ${tone}`}>{st}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={sessionModal}
        onClose={() => setSessionModal(false)}
        title="New attendance session"
        subtitle="Creates a roll-call sheet for active Cohort 2 members."
      >
        <form onSubmit={createSession} className="space-y-4">
          <Field label="Session title">
            <Input
              value={sTitle}
              onChange={(e) => setSTitle(e.target.value)}
              maxLength={MAX_LENGTHS.title}
              placeholder="Week 6 Standup & Demo Prep"
              required
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Session type">
              <Select value={sType} onChange={(e) => setSType(e.target.value as SessionType)}>
                <option value="standup">Standup</option>
                <option value="workshop">Workshop</option>
                <option value="demo_day">Demo Day</option>
                <option value="review">Review</option>
              </Select>
            </Field>
            <Field label="Date & time (local)">
              <Input type="datetime-local" value={sDate} onChange={(e) => setSDate(e.target.value)} required />
            </Field>
          </div>
          <Field label="Optional notes">
            <Textarea rows={2} value={sNotes} onChange={(e) => setSNotes(e.target.value)} maxLength={MAX_LENGTHS.sessionNotes} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setSessionModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Create session'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
