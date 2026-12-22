import type { Timestamp } from 'firebase/firestore';

export type MemberRole = 'member' | 'lead' | 'admin';
export type MemberStatus = 'pending' | 'active' | 'suspended';
export type JoinedVia = 'bootstrap_admin' | 'invitation' | 'self_gmail';
export type RoundStatus = 'open' | 'closed' | 'confirmed';
export type SubmissionStatus = 'draft' | 'submitted' | 'reopened';
export type EventStatus = 'upcoming' | 'live' | 'completed';
export type GuideCategory = 'Firebase' | 'Frontend' | 'Backend' | 'CI/CD' | 'Security' | 'Cohort';
export type DeploymentEnv = 'production' | 'staging' | 'preview';
export type SessionType = 'standup' | 'workshop' | 'demo_day' | 'review';
export type AttendanceStatus = 'present' | 'late' | 'excused' | 'absent';
export type StandingLevel = 'Good Standing' | 'Check-In Warning' | 'Action Plan' | 'Escalated';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'onyangosamwel219@gmail.com';
export const COHORT_TIMEZONE = 'Africa/Nairobi';
export const COHORT_NAME = 'AngilsTech Cohort 2';

export const MAX_LENGTHS = {
  id: 128,
  displayName: 120,
  photoUrl: 500,
  cohort: 60,
  track: 80,
  bio: 400,
  skills: 10,
  title: 140,
  projectTitle: 160,
  summary: 1000,
  shortSummary: 400,
  notes: 3000,
  markdown: 12000,
  url: 500,
  envVarNames: 20,
  guideLinks: 8,
  reason: 400,
  standard: 2000,
  consequence: 1000,
  attendanceNote: 300,
  sessionNotes: 600,
  teamMembers: 10,
  invitationNote: 200,
} as const;

export interface DirectoryProfile {
  uid: string;
  displayName: string;
  photoUrl?: string;
  cohort: string;
  track: string;
  role: MemberRole;
  status: MemberStatus;
  teamId?: string;
  skills: string[];
  bio: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivate {
  uid: string;
  email: string;
  joinedVia: JoinedVia;
  invitationToken?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Invitation {
  token: string;
  emailLower: string;
  note: string;
  createdByUid: string;
  createdAt?: Timestamp;
  expiresAt?: Timestamp;
  used: boolean;
  usedByUid?: string;
  usedAt?: Timestamp;
  revoked: boolean;
}

export interface HubConfig {
  cohortName: string;
  timezone: string;
  focusWeek: string;
  focusTitle: string;
  focusSummary: string;
  focusUrl: string;
  seededStarter: boolean;
  updatedByUid: string;
  updatedAt?: Timestamp;
}

export interface VotingRound {
  id: string;
  title: string;
  description: string;
  status: RoundStatus;
  maxVotesPerMember: number;
  closesAt?: Timestamp;
  winnerProposalId?: string;
  winnerTitle?: string;
  confirmedByUid?: string;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Proposal {
  id: string;
  roundId: string;
  title: string;
  summary: string;
  repoUrl: string;
  submittedByUid: string;
  submittedByName: string;
  createdAt?: Timestamp;
}

export interface Ballot {
  roundId: string;
  voterUid: string;
  proposalIds: string[];
  updatedAt?: Timestamp;
}

export interface Team {
  id: string;
  name: string;
  projectTitle: string;
  description: string;
  repoUrl: string;
  demoUrl: string;
  leadUid: string;
  memberUids: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SlideSubmission {
  id: string;
  teamId: string;
  teamName: string;
  eventId: string;
  title: string;
  slidesUrl: string;
  notes: string;
  status: SubmissionStatus;
  reopenedReason: string;
  submittedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PresentationEvent {
  id: string;
  title: string;
  description: string;
  eventDate?: Timestamp;
  locationOrLink: string;
  slotDurationMinutes: number;
  status: EventStatus;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PresentationSlot {
  id: string;
  eventId: string;
  slotOrder: number;
  label: string;
  startsAt?: Timestamp;
  teamId: string;
  teamName: string;
  presentationTitle: string;
  slidesUrl: string;
  bookedByUid: string;
  bookedAt?: Timestamp;
}

export interface TeamBookingLock {
  eventId: string;
  teamId: string;
  slotId: string;
  bookedByUid: string;
  bookedAt?: Timestamp;
}

export interface GuideLink {
  label: string;
  url: string;
}

export interface Guide {
  id: string;
  title: string;
  category: GuideCategory;
  summary: string;
  markdown: string;
  envVarNames: string[];
  links: GuideLink[];
  order: number;
  isStarter: boolean;
  updatedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeploymentEntry {
  id: string;
  title: string;
  teamName: string;
  platform: string;
  environment: DeploymentEnv;
  liveUrl: string;
  repoUrl: string;
  envVarNames: string[];
  notes: string;
  submittedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AvailabilityEntry {
  uid: string;
  displayName: string;
  track: string;
  slots: string[];
  updatedAt?: Timestamp;
}

export interface Policy {
  id: string;
  order: number;
  title: string;
  category: string;
  summary: string;
  standard: string;
  consequence: string;
  isStarter: boolean;
  updatedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceSession {
  id: string;
  title: string;
  sessionDate?: Timestamp;
  sessionType: SessionType;
  notes: string;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  memberUid: string;
  memberName: string;
  status: AttendanceStatus;
  note: string;
  recordedByUid: string;
  updatedAt?: Timestamp;
}

export type NavSection =
  | 'dashboard'
  | 'voting'
  | 'teams'
  | 'events'
  | 'library'
  | 'directory'
  | 'scheduler'
  | 'policies'
  | 'attendance'
  | 'admin';
