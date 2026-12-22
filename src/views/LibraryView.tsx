import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { AlertTriangle, BookOpen, ExternalLink, Plus, Rocket, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import { STARTER_GUIDES } from '../lib/starterData';
import {
  MAX_LENGTHS,
  type DeploymentEntry,
  type DeploymentEnv,
  type Guide,
  type GuideCategory,
} from '../types/hub';
import { detectSecretLeak, isSafeHttpUrl, parseCsvList, safeHref, slugId } from '../lib/utils';
import { SafeMarkdown } from '../components/SafeMarkdown';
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

const GUIDE_CATEGORIES: GuideCategory[] = ['Firebase', 'Frontend', 'Backend', 'CI/CD', 'Security', 'Cohort'];

export function LibraryView() {
  const { firebaseUser, isAdmin } = useAuth();
  const [tab, setTab] = useState<'guides' | 'deployments'>('guides');
  const [guides, setGuides] = useState<Guide[]>([]);
  const [deployments, setDeployments] = useState<DeploymentEntry[]>([]);
  const [selectedGuideId, setSelectedGuideId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Guide modal (admin)
  const [guideModal, setGuideModal] = useState(false);
  const [editingGuide, setEditingGuide] = useState<Guide | null>(null);
  const [gTitle, setGTitle] = useState('');
  const [gCategory, setGCategory] = useState<GuideCategory>('Firebase');
  const [gSummary, setGSummary] = useState('');
  const [gMarkdown, setGMarkdown] = useState('');
  const [gEnvNames, setGEnvNames] = useState('');
  const [gLinksText, setGLinksText] = useState('');

  // Deployment modal
  const [depModal, setDepModal] = useState(false);
  const [dTitle, setDTitle] = useState('');
  const [dTeam, setDTeam] = useState('');
  const [dPlatform, setDPlatform] = useState('Firebase Hosting');
  const [dEnv, setDEnv] = useState<DeploymentEnv>('production');
  const [dLiveUrl, setDLiveUrl] = useState('');
  const [dRepoUrl, setDRepoUrl] = useState('');
  const [dEnvNames, setDEnvNames] = useState('');
  const [dNotes, setDNotes] = useState('');

  const loadAll = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [gSnap, dSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'guides'),
            where('category', 'in', GUIDE_CATEGORIES),
            limit(60),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'guides');
        }),
        getDocs(
          query(
            collection(db, 'deployments'),
            where('environment', 'in', ['production', 'staging', 'preview']),
            limit(100),
          ),
        ).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, 'deployments');
        }),
      ]);

      if (gSnap) {
        const list = gSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Guide, 'id'>) }))
          .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
        setGuides(list);
        setSelectedGuideId((prev) => (prev && list.some((g) => g.id === prev) ? prev : list[0]?.id || ''));
      }
      if (dSnap) {
        setDeployments(
          dSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<DeploymentEntry, 'id'>) }))
            .sort((a, b) => a.title.localeCompare(b.title)),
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

  const selectedGuide = useMemo(
    () => guides.find((g) => g.id === selectedGuideId) || null,
    [guides, selectedGuideId],
  );

  const seedStarterGuides = async () => {
    if (!firebaseUser || !isAdmin) return;
    setBusy(true);
    setError(null);
    try {
      const batch = writeBatch(db);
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
      await batch.commit();
      setNotice('6 starter deployment guides loaded.');
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const openGuideModal = (guide?: Guide) => {
    if (guide) {
      setEditingGuide(guide);
      setGTitle(guide.title);
      setGCategory(guide.category);
      setGSummary(guide.summary);
      setGMarkdown(guide.markdown);
      setGEnvNames(guide.envVarNames.join(', '));
      setGLinksText(guide.links.map((l) => `${l.label} | ${l.url}`).join('\n'));
    } else {
      setEditingGuide(null);
      setGTitle('');
      setGCategory('Firebase');
      setGSummary('');
      setGMarkdown('');
      setGEnvNames('');
      setGLinksText('');
    }
    setGuideModal(true);
  };

  const saveGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    const envVarNames = parseCsvList(gEnvNames, MAX_LENGTHS.envVarNames);
    const leak = detectSecretLeak(envVarNames);
    if (leak) {
      setError(leak);
      return;
    }

    const links = gLinksText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, MAX_LENGTHS.guideLinks)
      .map((line) => {
        const [labelPart, urlPart] = line.split('|').map((s) => s.trim());
        return { label: labelPart || urlPart || 'Reference', url: urlPart || labelPart || '' };
      });

    for (const link of links) {
      if (!link.url || !isSafeHttpUrl(link.url) || !link.url.startsWith('http')) {
        setError(`Guide link "${link.url}" must be a valid http:// or https:// URL.`);
        return;
      }
    }

    setBusy(true);
    setError(null);
    try {
      if (editingGuide) {
        await updateDoc(doc(db, 'guides', editingGuide.id), {
          title: gTitle.trim().slice(0, MAX_LENGTHS.title),
          category: gCategory,
          summary: gSummary.trim().slice(0, MAX_LENGTHS.shortSummary),
          markdown: gMarkdown.slice(0, MAX_LENGTHS.markdown),
          envVarNames,
          links,
          order: editingGuide.order,
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
        setNotice('Guide updated.');
      } else {
        const id = slugId('guide');
        await setDoc(doc(db, 'guides', id), {
          title: gTitle.trim().slice(0, MAX_LENGTHS.title),
          category: gCategory,
          summary: gSummary.trim().slice(0, MAX_LENGTHS.shortSummary),
          markdown: gMarkdown.slice(0, MAX_LENGTHS.markdown),
          envVarNames,
          links,
          order: guides.length + 1,
          isStarter: false,
          updatedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSelectedGuideId(id);
        setNotice('Guide published.');
      }
      setGuideModal(false);
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const saveDeployment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!isSafeHttpUrl(dLiveUrl) || !isSafeHttpUrl(dRepoUrl)) {
      setError('Live and repository URLs must start with http:// or https://');
      return;
    }
    const envVarNames = parseCsvList(dEnvNames, MAX_LENGTHS.envVarNames);
    const leak = detectSecretLeak(envVarNames);
    if (leak) {
      setError(leak);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = slugId('dep');
      await setDoc(doc(db, 'deployments', id), {
        title: dTitle.trim().slice(0, MAX_LENGTHS.title),
        teamName: dTeam.trim().slice(0, 100),
        platform: dPlatform.trim().slice(0, 80),
        environment: dEnv,
        liveUrl: dLiveUrl.trim().slice(0, MAX_LENGTHS.url),
        repoUrl: dRepoUrl.trim().slice(0, MAX_LENGTHS.url),
        envVarNames,
        notes: dNotes.trim().slice(0, MAX_LENGTHS.summary),
        submittedByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setDepModal(false);
      setDTitle('');
      setDTeam('');
      setDLiveUrl('');
      setDRepoUrl('');
      setDEnvNames('');
      setDNotes('');
      setNotice('Deployment added to library.');
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusy(false);
    }
  };

  const removeDeployment = async (dep: DeploymentEntry) => {
    setBusy(true);
    setError(null);
    try {
      await deleteDoc(doc(db, 'deployments', dep.id));
      setNotice('Deployment removed.');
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
        title="Deployment Library & Guides"
        description="Sanitized markdown deployment playbooks and team live links using safe http(s) URLs only."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && guides.length === 0 && (
              <Button variant="amber" size="sm" disabled={busy} onClick={() => void seedStarterGuides()}>
                Load 6 starter guides
              </Button>
            )}
            {isAdmin && (
              <Button variant="secondary" size="sm" onClick={() => openGuideModal()}>
                <Plus className="w-3.5 h-3.5" />
                New guide
              </Button>
            )}
            <Button size="sm" onClick={() => setDepModal(true)}>
              <Rocket className="w-3.5 h-3.5" />
              Add deployment
            </Button>
          </div>
        }
      />

      {/* Env-var NAMES-only security warning */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-950 dark:text-amber-100">
        <AlertTriangle className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
        <p className="leading-relaxed">
          <strong>Environment variable NAMES only:</strong> Never paste API keys, passwords, service account JSON, or <span className="font-mono text-xs">KEY=value</span> pairs into guides or deployment entries. Record only uppercase variable names (for example <span className="font-mono text-xs">VITE_API_BASE_URL</span>).
        </p>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('guides')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'guides'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Starter guides ({guides.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('deployments')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'deployments'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Team deployments ({deployments.length})
        </button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : tab === 'guides' ? (
        guides.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="w-8 h-8" />}
            title="Deployment guides not loaded yet"
            description={
              isAdmin
                ? 'Load the 6 starter Cohort 2 deployment guides in one click, or author your own guide.'
                : 'An administrator will publish the 6 starter guides here shortly.'
            }
            action={
              isAdmin ? (
                <Button disabled={busy} onClick={() => void seedStarterGuides()}>
                  Load 6 starter guides
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <aside className="lg:col-span-4 space-y-2">
              {guides.map((guide, index) => {
                const isSelected = guide.id === selectedGuideId;
                return (
                  <button
                    key={guide.id}
                    type="button"
                    onClick={() => setSelectedGuideId(guide.id)}
                    className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/25'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {String(index + 1).padStart(2, '0')}. {guide.category}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {guide.title}
                    </p>
                  </button>
                );
              })}
            </aside>

            <div className="lg:col-span-8">
              {selectedGuide && (
                <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 sm:p-8 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                        {selectedGuide.category} · Sanitized Markdown
                      </p>
                      <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                        {selectedGuide.title}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400">{selectedGuide.summary}</p>
                    </div>
                    {isAdmin && (
                      <Button variant="secondary" size="sm" onClick={() => openGuideModal(selectedGuide)}>
                        Edit guide
                      </Button>
                    )}
                  </div>

                  <SafeMarkdown content={selectedGuide.markdown} />

                  {selectedGuide.envVarNames.length > 0 && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Required environment variable NAMES (no values)
                      </h3>
                      <p className="font-mono text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {selectedGuide.envVarNames.join('  ·  ')}
                      </p>
                    </div>
                  )}

                  {selectedGuide.links.length > 0 && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Reference links
                      </h3>
                      <div className="flex flex-wrap gap-4">
                        {selectedGuide.links.map((link, idx) => {
                          const href = safeHref(link.url);
                          if (!href) return null;
                          return (
                            <a
                              key={idx}
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sm text-teal-700 dark:text-teal-400 hover:underline"
                            >
                              {link.label}
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </article>
              )}
            </div>
          </div>
        )
      ) : deployments.length === 0 ? (
        <EmptyState
          icon={<Rocket className="w-8 h-8" />}
          title="No deployments catalogued yet"
          description="Share live staging and production links along with the uppercase env-var NAMES your teammates need."
          action={<Button onClick={() => setDepModal(true)}>Add first deployment</Button>}
        />
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          {deployments.map((dep) => {
            const liveHref = safeHref(dep.liveUrl);
            const repoHref = safeHref(dep.repoUrl);
            const canDelete = isAdmin || dep.submittedByUid === firebaseUser?.uid;
            return (
              <div key={dep.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {dep.environment} · {dep.platform} · {dep.teamName || 'Cohort 2'}
                  </p>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{dep.title}</h3>
                  {dep.notes && (
                    <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">{dep.notes}</p>
                  )}
                  {dep.envVarNames.length > 0 && (
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400 pt-1">
                      Env names: {dep.envVarNames.join(', ')}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                    {liveHref && (
                      <a
                        href={liveHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        Live URL <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {repoHref && (
                      <a
                        href={repoHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300 hover:underline"
                      >
                        Repository <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
                {canDelete && (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => void removeDeployment(dep)}>
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Guide Modal */}
      <Modal
        open={guideModal}
        onClose={() => setGuideModal(false)}
        title={editingGuide ? 'Edit deployment guide' : 'Create deployment guide'}
        subtitle="Markdown is rendered safely without raw HTML. Env var fields accept NAMES only."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={saveGuide} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Title">
              <Input value={gTitle} onChange={(e) => setGTitle(e.target.value)} maxLength={MAX_LENGTHS.title} required />
            </Field>
            <Field label="Category">
              <Select value={gCategory} onChange={(e) => setGCategory(e.target.value as GuideCategory)}>
                {GUIDE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Summary">
            <Input value={gSummary} onChange={(e) => setGSummary(e.target.value)} maxLength={MAX_LENGTHS.shortSummary} required />
          </Field>
          <Field label="Markdown content">
            <Textarea
              rows={8}
              value={gMarkdown}
              onChange={(e) => setGMarkdown(e.target.value)}
              maxLength={MAX_LENGTHS.markdown}
              className="font-mono text-xs"
              required
            />
          </Field>
          <Field
            label="Environment variable NAMES only (comma-separated)"
            hint="UPPER_SNAKE_CASE only — never include '=' or secret values."
          >
            <Input
              value={gEnvNames}
              onChange={(e) => setGEnvNames(e.target.value)}
              placeholder="VITE_API_BASE_URL, FIREBASE_PROJECT_ID"
              className="font-mono text-xs"
            />
          </Field>
          <Field label="Reference links (one per line: Label | https://...)">
            <Textarea
              rows={3}
              value={gLinksText}
              onChange={(e) => setGLinksText(e.target.value)}
              placeholder="Firebase Docs | https://firebase.google.com/docs"
              className="font-mono text-xs"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setGuideModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save guide'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Deployment Modal */}
      <Modal
        open={depModal}
        onClose={() => setDepModal(false)}
        title="Add deployment entry"
        subtitle="Record live http(s) links and uppercase env-var NAMES only."
      >
        <form onSubmit={saveDeployment} className="space-y-4">
          <Field label="Deployment title">
            <Input value={dTitle} onChange={(e) => setDTitle(e.target.value)} maxLength={MAX_LENGTHS.title} placeholder="Kilimo Track Web App" required />
          </Field>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Team name">
              <Input value={dTeam} onChange={(e) => setDTeam(e.target.value)} maxLength={100} placeholder="Team Savanna" />
            </Field>
            <Field label="Platform">
              <Input value={dPlatform} onChange={(e) => setDPlatform(e.target.value)} maxLength={80} placeholder="Firebase Hosting" />
            </Field>
            <Field label="Environment">
              <Select value={dEnv} onChange={(e) => setDEnv(e.target.value as DeploymentEnv)}>
                <option value="production">Production</option>
                <option value="staging">Staging</option>
                <option value="preview">Preview</option>
              </Select>
            </Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Live URL (https:// only)">
              <Input value={dLiveUrl} onChange={(e) => setDLiveUrl(e.target.value)} maxLength={MAX_LENGTHS.url} placeholder="https://..." />
            </Field>
            <Field label="Repository URL (https:// only)">
              <Input value={dRepoUrl} onChange={(e) => setDRepoUrl(e.target.value)} maxLength={MAX_LENGTHS.url} placeholder="https://github.com/..." />
            </Field>
          </div>
          <Field
            label="Env-var NAMES only (comma-separated)"
            hint="Do NOT paste values or keys."
          >
            <Input
              value={dEnvNames}
              onChange={(e) => setDEnvNames(e.target.value)}
              placeholder="VITE_API_URL, VITE_FIREBASE_PROJECT_ID"
              className="font-mono text-xs"
            />
          </Field>
          <Field label="Notes">
            <Textarea rows={2} value={dNotes} onChange={(e) => setDNotes(e.target.value)} maxLength={MAX_LENGTHS.summary} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setDepModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save deployment'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
