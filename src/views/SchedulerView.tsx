import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { CalendarClock, Check, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import { type AvailabilityEntry } from '../types/hub';
import { EAT_DAYS, EAT_PERIODS, slotKey } from '../lib/utils';
import { Button, ErrorBanner, LoadingSkeleton, SectionHeader, SuccessBanner } from '../components/Ui';

export function SchedulerView() {
  const { firebaseUser, profile } = useAuth();
  const [entries, setEntries] = useState<AvailabilityEntry[]>([]);
  const [mySlots, setMySlots] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAvailability = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(
        query(collection(db, 'availability'), where('uid', '!=', ''), limit(150)),
      );
      const list = snap.docs.map((d) => d.data() as AvailabilityEntry);
      setEntries(list);
      const mine = list.find((e) => e.uid === firebaseUser.uid);
      setMySlots(mine ? mine.slots : []);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'availability');
      } catch (wrapped) {
        setError(formatUserFacingError(wrapped));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAvailability();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const toggleSlot = (key: string) => {
    setMySlots((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key].slice(0, 21),
    );
  };

  const saveMyAvailability = async () => {
    if (!firebaseUser) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await setDoc(doc(db, 'availability', firebaseUser.uid), {
        uid: firebaseUser.uid,
        displayName: (profile?.displayName || 'Member').slice(0, 120),
        track: (profile?.track || 'Full-Stack Web').slice(0, 80),
        slots: mySlots.slice(0, 21),
        updatedAt: serverTimestamp(),
      });
      setNotice('Your weekly EAT availability has been saved.');
      await loadAvailability();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSaving(false);
    }
  };

  const overlapStats = useMemo(() => {
    const counts = new Map<string, string[]>();
    for (const day of EAT_DAYS) {
      for (const period of EAT_PERIODS) {
        counts.set(slotKey(day.key, period.key), []);
      }
    }
    for (const entry of entries) {
      if (entry.uid === firebaseUser?.uid) continue;
      for (const s of entry.slots) {
        const list = counts.get(s);
        if (list) list.push(entry.displayName);
      }
    }
    // Include current draft selection for live preview
    for (const s of mySlots) {
      const list = counts.get(s);
      if (list) list.push(profile?.displayName || 'You');
    }
    return counts;
  }, [entries, mySlots, firebaseUser?.uid, profile?.displayName]);

  const totalResponded = useMemo(() => {
    const ids = new Set(entries.map((e) => e.uid));
    if (firebaseUser && mySlots.length > 0) ids.add(firebaseUser.uid);
    return ids.size;
  }, [entries, firebaseUser, mySlots.length]);

  const rankings = useMemo(() => {
    const items: { key: string; dayLabel: string; periodLabel: string; range: string; names: string[] }[] = [];
    for (const day of EAT_DAYS) {
      for (const period of EAT_PERIODS) {
        const k = slotKey(day.key, period.key);
        const names = overlapStats.get(k) || [];
        if (names.length > 0) {
          items.push({
            key: k,
            dayLabel: day.label,
            periodLabel: period.label,
            range: period.range,
            names,
          });
        }
      }
    }
    return items.sort((a, b) => b.names.length - a.names.length).slice(0, 6);
  }, [overlapStats]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Weekly Meeting Availability (EAT)"
        description="Toggle the 7 days × Morning, Afternoon, or Evening blocks you are free in East Africa Time (UTC+3) to surface best-overlap rankings."
        actions={
          <Button disabled={saving} onClick={() => void saveMyAvailability()}>
            <Save className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save availability'}
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* 7 x 3 Matrix */}
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left">
                  <th className="py-3 px-4 text-xs font-medium text-slate-500 dark:text-slate-400">Day</th>
                  {EAT_PERIODS.map((p) => (
                    <th key={p.key} className="py-3 px-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <div>{p.label}</div>
                      <div className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        {p.range} EAT
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {EAT_DAYS.map((day) => (
                  <tr key={day.key}>
                    <td className="py-3 px-4 text-sm font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {day.label}
                    </td>
                    {EAT_PERIODS.map((period) => {
                      const k = slotKey(day.key, period.key);
                      const active = mySlots.includes(k);
                      const count = (overlapStats.get(k) || []).length;
                      return (
                        <td key={k} className="p-2">
                          <button
                            type="button"
                            onClick={() => toggleSlot(k)}
                            className={`w-full rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-medium transition-colors cursor-pointer ${
                              active
                                ? 'border-teal-500 bg-teal-600 text-white'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 hover:border-teal-500/60'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {active && <Check className="w-3.5 h-3.5" />}
                              {active ? 'Free' : 'Select'}
                            </span>
                            <span
                              className={`font-mono tabular-nums ${
                                active ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Best-overlap rankings */}
          <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4">
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                Best-overlap rankings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Based on {totalResponded} participating member{totalResponded === 1 ? '' : 's'}
              </p>
            </div>

            {rankings.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                Select your available slots to start building Cohort 2 meeting overlap rankings.
              </p>
            ) : (
              <div className="space-y-3">
                {rankings.map((item, idx) => {
                  const pct = totalResponded > 0 ? Math.round((item.names.length / totalResponded) * 100) : 0;
                  return (
                    <div
                      key={item.key}
                      className="space-y-1.5 pb-3 border-b border-slate-200 dark:border-slate-800 last:border-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {idx + 1}. {item.dayLabel} {item.periodLabel}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-teal-700 dark:text-teal-400 shrink-0">
                          {item.names.length}/{totalResponded}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {item.range} EAT
                      </p>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full ${idx === 0 ? 'bg-amber-500' : 'bg-teal-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {item.names.join(', ')}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
