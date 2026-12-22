import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Edit3, Search, Shield, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, formatUserFacingError, handleFirestoreError, OperationType } from '../lib/firebase';
import { MAX_LENGTHS, type DirectoryProfile } from '../types/hub';
import { getInitials, parseCsvList, TRACKS } from '../lib/utils';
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

export function DirectoryView() {
  const { firebaseUser, profile, refreshProfile } = useAuth();
  const [members, setMembers] = useState<DirectoryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState('all');

  const [editOpen, setEditOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [track, setTrack] = useState<string>(TRACKS[0]);
  const [skillsText, setSkillsText] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);

  const loadDirectory = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'directory'),
          where('status', '==', 'active'),
          limit(150),
        ),
      );
      const list = snap.docs
        .map((d) => d.data() as DirectoryProfile)
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
      setMembers(list);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'directory');
      } catch (wrapped) {
        setError(formatUserFacingError(wrapped));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDirectory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (trackFilter !== 'all' && m.track !== trackFilter) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.track.toLowerCase().includes(q) ||
        m.bio.toLowerCase().includes(q) ||
        m.skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [members, search, trackFilter]);

  const openMyEditor = () => {
    setDisplayName(profile?.displayName || '');
    setTrack(profile?.track || TRACKS[0]);
    setSkillsText((profile?.skills || []).join(', '));
    setBio(profile?.bio || '');
    setEditOpen(true);
  };

  const saveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'directory', firebaseUser.uid), {
        displayName: displayName.trim().slice(0, MAX_LENGTHS.displayName),
        track: track.slice(0, MAX_LENGTHS.track),
        skills: parseCsvList(skillsText, MAX_LENGTHS.skills),
        bio: bio.trim().slice(0, MAX_LENGTHS.bio),
        updatedAt: serverTimestamp(),
      });
      setEditOpen(false);
      setNotice('Your directory profile has been updated.');
      await refreshProfile();
      await loadDirectory();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Member Directory"
        description="PII-free directory of active Cohort 2 members. No personal emails or phone numbers are stored or displayed here."
        actions={
          <Button variant="secondary" onClick={openMyEditor}>
            <Edit3 className="w-4 h-4" />
            Edit my profile
          </Button>
        }
      />

      <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
        <Shield className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
        <span>Privacy enforced: email addresses are isolated in admin-and-owner-only records.</span>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, track, or skill…"
            className="pl-9"
          />
        </div>
        <div className="sm:w-56">
          <Select value={trackFilter} onChange={(e) => setTrackFilter(e.target.value)}>
            <option value="all">All tracks ({members.length})</option>
            {TRACKS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-8 h-8" />}
          title="No matching members"
          description="Try clearing your search or selecting another Cohort 2 track."
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((member) => (
            <article
              key={member.uid}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-teal-600/15 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 flex items-center justify-center text-sm font-semibold shrink-0">
                  {getInitials(member.displayName)}
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {member.displayName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize truncate">
                    {member.role} · {member.track}
                  </p>
                </div>
              </div>

              {member.bio && (
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                  {member.bio}
                </p>
              )}

              {member.skills.length > 0 && (
                <p className="text-xs text-teal-700 dark:text-teal-400">
                  {member.skills.join(' · ')}
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit my directory profile"
        subtitle="Visible to active Cohort 2 members. Do not include private contact info."
      >
        <form onSubmit={saveMyProfile} className="space-y-4">
          <Field label="Display name">
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={MAX_LENGTHS.displayName}
              required
            />
          </Field>
          <Field label="Primary track">
            <Select value={track} onChange={(e) => setTrack(e.target.value)}>
              {TRACKS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Skills (comma-separated, up to 10)">
            <Input
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="React, TypeScript, Firebase, UI Design"
            />
          </Field>
          <Field label="Short bio">
            <Textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={MAX_LENGTHS.bio}
              placeholder="What you are excited to build during Cohort 2."
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save profile'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
