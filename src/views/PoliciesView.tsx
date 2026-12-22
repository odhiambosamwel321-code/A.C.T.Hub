import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Plus, Scale, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import { STARTER_POLICIES } from '../lib/starterData';
import { MAX_LENGTHS, type Policy } from '../types/hub';
import { slugId } from '../lib/utils';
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

export function PoliciesView() {
  const { firebaseUser, isAdmin } = useAuth();
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Policy | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Attendance & Cadence');
  const [summary, setSummary] = useState('');
  const [standard, setStandard] = useState('');
  const [consequence, setConsequence] = useState('');

  const loadPolicies = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(
        query(collection(db, 'policies'), where('order', '>=', 0), orderBy('order', 'asc'), limit(40)),
      );
      setPolicies(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Policy, 'id'>) })));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'policies');
      } catch (wrapped) {
        setError(formatUserFacingError(wrapped));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPolicies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const seedStarterPolicies = async () => {
    if (!firebaseUser || !isAdmin) return;
    setBusy(true);
    setError(null);
    try {
      const batch = writeBatch(db);
      for (const p of STARTER_POLICIES) {
        batch.set(doc(db, 'policies', p.id), {
          order: p.order,
          title: p.title,
          category: p.category,
          summary: p.summary,
          standard: p.standard,
          consequence: p.consequence,
          isStarter: true,
          updatedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setNotice('4 starter team policies loaded.');
      await loadPolicies();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const openEditor = (policy?: Policy) => {
    if (policy) {
      setEditing(policy);
      setTitle(policy.title);
      setCategory(policy.category);
      setSummary(policy.summary);
      setStandard(policy.standard);
      setConsequence(policy.consequence);
    } else {
      setEditing(null);
      setTitle('');
      setCategory('Engineering Quality');
      setSummary('');
      setStandard('');
      setConsequence('');
    }
    setModalOpen(true);
  };

  const savePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await updateDoc(doc(db, 'policies', editing.id), {
          order: editing.order,
          title: title.trim().slice(0, MAX_LENGTHS.title),
          category: category.trim().slice(0, MAX_LENGTHS.track),
          summary: summary.trim().slice(0, MAX_LENGTHS.shortSummary),
          standard: standard.trim().slice(0, MAX_LENGTHS.standard),
          consequence: consequence.trim().slice(0, MAX_LENGTHS.consequence),
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
        setNotice('Policy updated.');
      } else {
        const id = slugId('policy');
        await setDoc(doc(db, 'policies', id), {
          order: policies.length + 1,
          title: title.trim().slice(0, MAX_LENGTHS.title),
          category: category.trim().slice(0, MAX_LENGTHS.track),
          summary: summary.trim().slice(0, MAX_LENGTHS.shortSummary),
          standard: standard.trim().slice(0, MAX_LENGTHS.standard),
          consequence: consequence.trim().slice(0, MAX_LENGTHS.consequence),
          isStarter: false,
          updatedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setNotice('Policy published.');
      }
      setModalOpen(false);
      await loadPolicies();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const removePolicy = async (id: string) => {
    if (!isAdmin) return;
    setBusy(true);
    setError(null);
    try {
      await deleteDoc(doc(db, 'policies', id));
      setNotice('Policy deleted.');
      await loadPolicies();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Team Policies"
        description="Shared standards and clear consequences that keep AngilsTech Cohort 2 collaborative, reliable, and secure."
        actions={
          isAdmin ? (
            <div className="flex flex-wrap items-center gap-2">
              {policies.length === 0 && (
                <Button variant="amber" size="sm" disabled={busy} onClick={() => void seedStarterPolicies()}>
                  Load 4 starter policies
                </Button>
              )}
              <Button size="sm" onClick={() => openEditor()}>
                <Plus className="w-3.5 h-3.5" />
                Add policy
              </Button>
            </div>
          ) : undefined
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : policies.length === 0 ? (
        <EmptyState
          icon={<Scale className="w-8 h-8" />}
          title="No policies published yet"
          description={
            isAdmin
              ? 'Load the 4 starter policies covering attendance, code review, demo readiness, and secret hygiene.'
              : 'Cohort standards and consequences will be listed here once published.'
          }
          action={
            isAdmin ? (
              <Button disabled={busy} onClick={() => void seedStarterPolicies()}>
                Load 4 starter policies
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {policies.map((policy, idx) => (
            <article
              key={policy.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      {String(idx + 1).padStart(2, '0')}. {policy.category}
                    </p>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {policy.title}
                    </h2>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="sm" onClick={() => openEditor(policy)}>
                        Edit
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void removePolicy(policy.id)} aria-label="Delete policy">
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </Button>
                    </div>
                  )}
                </div>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
                  {policy.summary}
                </p>
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Standard</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{policy.standard}</p>
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 space-y-1">
                <h3 className="text-xs font-semibold text-amber-800 dark:text-amber-300">Consequence</h3>
                <p className="text-xs text-amber-950 dark:text-amber-100 leading-relaxed">{policy.consequence}</p>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit team policy' : 'Add team policy'}
        subtitle="Clear expectations paired with fair, transparent consequences."
      >
        <form onSubmit={savePolicy} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Policy title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MAX_LENGTHS.title} required />
            </Field>
            <Field label="Category">
              <Input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={MAX_LENGTHS.track} required />
            </Field>
          </div>
          <Field label="One-line summary">
            <Input value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={MAX_LENGTHS.shortSummary} required />
          </Field>
          <Field label="Expected standard">
            <Textarea rows={4} value={standard} onChange={(e) => setStandard(e.target.value)} maxLength={MAX_LENGTHS.standard} required />
          </Field>
          <Field label="Consequence if not met">
            <Textarea rows={3} value={consequence} onChange={(e) => setConsequence(e.target.value)} maxLength={MAX_LENGTHS.consequence} required />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save policy'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
