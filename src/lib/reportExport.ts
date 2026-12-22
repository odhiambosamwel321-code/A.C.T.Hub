import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ANGILSTECH_LOGO_SRC } from '../components/BrandLogo';
import { COHORT_NAME, type AttendanceRecord, type DeploymentEntry, type DirectoryProfile, type PresentationEvent, type SlideSubmission, type StandingLevel, type Team, type VotingRound } from '../types/hub';
import { computeAttendanceStanding, formatEatDateTime, tsToMs } from './utils';

export type ReportScope = 'combined' | 'voting_only' | 'cohort_only';

export interface ReportSections {
  tracks: boolean;
  teams: boolean;
  voting: boolean;
  attendance: boolean;
  deployments: boolean;
}

export interface RankedProposalRow {
  rank: number;
  id: string;
  title: string;
  submittedByName: string;
  votes: number;
  sharePct: number;
  isWinner: boolean;
  repoUrl: string;
  summary: string;
}

export interface VotingRoundReport {
  id: string;
  title: string;
  description: string;
  status: VotingRound['status'];
  maxVotesPerMember: number;
  closesAtLabel: string;
  totalVoters: number;
  totalVotesCast: number;
  winnerTitle: string;
  proposals: RankedProposalRow[];
}

export interface TrackBreakdownRow {
  track: string;
  count: number;
  sharePct: number;
}

export interface StandingBreakdownRow {
  level: StandingLevel;
  count: number;
}

export interface CohortAnalyticsReport {
  generatedAtLabel: string;
  generatedByName: string;
  isAdminScope: boolean;
  activeMembers: number;
  pendingMembers: number;
  suspendedMembers: number;
  teamsCount: number;
  slideCounts: { draft: number; submitted: number; reopened: number };
  eventsCount: number;
  upcomingEventsCount: number;
  deploymentsCount: number;
  deploymentEnvCounts: { production: number; staging: number; preview: number };
  attendanceRateAvg: number;
  standingBreakdown: StandingBreakdownRow[];
  personalStanding?: {
    standing: StandingLevel;
    present: number;
    late: number;
    excused: number;
    absent: number;
    weightedAbsences: number;
    attendanceRate: number;
  };
  trackBreakdown: TrackBreakdownRow[];
  teams: Array<{
    name: string;
    projectTitle: string;
    memberCount: number;
    slideStatus: string;
  }>;
  events: Array<{
    title: string;
    status: string;
    eventDateLabel: string;
    slotDurationMinutes: number;
  }>;
  deployments: Array<{
    title: string;
    teamName: string;
    platform: string;
    environment: string;
    liveUrl: string;
  }>;
  votingRounds: VotingRoundReport[];
}

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number };
}

/**
 * Prevents CSV formula injection in Excel / Google Sheets and enforces RFC 4180 quoting.
 */
function csvEscape(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

function csvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(csvEscape).join(',');
}

function filenameSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'report';
}

function fileDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, 250);
}

/**
 * Computes PII-free cohort analytics from authorized Firestore snapshots.
 */
export function buildCohortAnalyticsReport(params: {
  generatedByName: string;
  isAdminScope: boolean;
  currentUid: string;
  directory: DirectoryProfile[];
  teams: Team[];
  slides: SlideSubmission[];
  events: PresentationEvent[];
  deployments: DeploymentEntry[];
  attendanceRecords: AttendanceRecord[];
  votingRounds: VotingRoundReport[];
}): CohortAnalyticsReport {
  const {
    generatedByName,
    isAdminScope,
    currentUid,
    directory,
    teams,
    slides,
    events,
    deployments,
    attendanceRecords,
    votingRounds,
  } = params;

  const activeDir = directory.filter((m) => m.status === 'active');
  const pendingMembers = directory.filter((m) => m.status === 'pending').length;
  const suspendedMembers = directory.filter((m) => m.status === 'suspended').length;

  const trackMap = new Map<string, number>();
  for (const member of activeDir) {
    const key = member.track || 'Unassigned';
    trackMap.set(key, (trackMap.get(key) || 0) + 1);
  }
  const trackBreakdown: TrackBreakdownRow[] = Array.from(trackMap.entries())
    .map(([track, count]) => ({
      track,
      count,
      sharePct: activeDir.length > 0 ? Math.round((count / activeDir.length) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.track.localeCompare(b.track));

  const slideCounts = { draft: 0, submitted: 0, reopened: 0 };
  const teamSlideStatus = new Map<string, string>();
  for (const s of slides) {
    slideCounts[s.status] += 1;
    const prev = teamSlideStatus.get(s.teamId);
    if (!prev || s.status === 'submitted' || (prev === 'draft' && s.status === 'reopened')) {
      teamSlideStatus.set(s.teamId, s.status);
    }
  }

  const deploymentEnvCounts = { production: 0, staging: 0, preview: 0 };
  for (const d of deployments) {
    deploymentEnvCounts[d.environment] += 1;
  }

  // Attendance calculation (cohort-wide for admins, personal only for members)
  const standingLevels: StandingLevel[] = ['Good Standing', 'Check-In Warning', 'Action Plan', 'Escalated'];
  const standingCounts = new Map<StandingLevel, number>(standingLevels.map((l) => [l, 0]));
  let attendanceRateAvg = 100;
  let personalStanding: CohortAnalyticsReport['personalStanding'] | undefined;

  if (isAdminScope) {
    const byMember = new Map<string, AttendanceRecord[]>();
    for (const r of attendanceRecords) {
      const list = byMember.get(r.memberUid) || [];
      list.push(r);
      byMember.set(r.memberUid, list);
    }
    const membersToScore = activeDir.length > 0 ? activeDir.map((m) => m.uid) : Array.from(byMember.keys());
    let rateSum = 0;
    for (const uid of membersToScore) {
      const summary = computeAttendanceStanding(byMember.get(uid) || []);
      standingCounts.set(summary.standing, (standingCounts.get(summary.standing) || 0) + 1);
      rateSum += summary.attendanceRate;
    }
    attendanceRateAvg = membersToScore.length > 0 ? Math.round(rateSum / membersToScore.length) : 100;
  } else {
    const mine = attendanceRecords.filter((r) => r.memberUid === currentUid);
    const summary = computeAttendanceStanding(mine);
    standingCounts.set(summary.standing, 1);
    attendanceRateAvg = summary.attendanceRate;
    personalStanding = {
      standing: summary.standing,
      present: summary.present,
      late: summary.late,
      excused: summary.excused,
      absent: summary.absent,
      weightedAbsences: summary.weightedAbsences,
      attendanceRate: summary.attendanceRate,
    };
  }

  const standingBreakdown: StandingBreakdownRow[] = standingLevels.map((level) => ({
    level,
    count: standingCounts.get(level) || 0,
  }));

  const sortedTeams = [...teams]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({
      name: t.name,
      projectTitle: t.projectTitle || 'Untitled project',
      memberCount: t.memberUids.length,
      slideStatus: teamSlideStatus.get(t.id) || 'No deck yet',
    }));

  const sortedEvents = [...events]
    .sort((a, b) => tsToMs(a.eventDate) - tsToMs(b.eventDate))
    .map((e) => ({
      title: e.title,
      status: e.status,
      eventDateLabel: formatEatDateTime(e.eventDate),
      slotDurationMinutes: e.slotDurationMinutes,
    }));

  const sortedDeployments = [...deployments]
    .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.title.localeCompare(b.title))
    .map((d) => ({
      title: d.title,
      teamName: d.teamName,
      platform: d.platform,
      environment: d.environment,
      liveUrl: d.liveUrl,
    }));

  return {
    generatedAtLabel: formatEatDateTime(Date.now()),
    generatedByName,
    isAdminScope,
    activeMembers: activeDir.length,
    pendingMembers,
    suspendedMembers,
    teamsCount: teams.length,
    slideCounts,
    eventsCount: events.length,
    upcomingEventsCount: events.filter((e) => e.status === 'upcoming' || e.status === 'live').length,
    deploymentsCount: deployments.length,
    deploymentEnvCounts,
    attendanceRateAvg,
    standingBreakdown,
    personalStanding,
    trackBreakdown,
    teams: sortedTeams,
    events: sortedEvents,
    deployments: sortedDeployments,
    votingRounds,
  };
}

/**
 * Generates and downloads a UTF-8 CSV report with BOM for Excel/Sheets compatibility.
 */
export function exportReportCsv(
  report: CohortAnalyticsReport,
  scope: ReportScope,
  sections: ReportSections,
): string {
  const lines: string[] = [];

  lines.push(csvRow(['AngilsTech C.T.Hub — Cohort 2 Summary Report']));
  lines.push(csvRow(['Generated At (EAT)', report.generatedAtLabel]));
  lines.push(csvRow(['Generated By', report.generatedByName]));
  lines.push(csvRow(['Privacy Notice', 'PII-free report (no member email addresses included)']));
  lines.push('');

  if (scope !== 'voting_only') {
    lines.push(csvRow(['SECTION', 'EXECUTIVE COHORT METRICS']));
    lines.push(csvRow(['Metric', 'Value']));
    lines.push(csvRow(['Active Members', report.activeMembers]));
    if (report.isAdminScope) {
      lines.push(csvRow(['Pending Approvals', report.pendingMembers]));
      lines.push(csvRow(['Suspended Accounts', report.suspendedMembers]));
    }
    lines.push(csvRow(['Teams', report.teamsCount]));
    lines.push(csvRow(['Slide Decks (Draft / Submitted / Reopened)', `${report.slideCounts.draft} / ${report.slideCounts.submitted} / ${report.slideCounts.reopened}`]));
    lines.push(csvRow(['Voting Rounds Included', report.votingRounds.length]));
    lines.push(csvRow(['Presentation Events (Total / Upcoming)', `${report.eventsCount} / ${report.upcomingEventsCount}`]));
    lines.push(csvRow(['Deployments (Prod / Staging / Preview)', `${report.deploymentEnvCounts.production} / ${report.deploymentEnvCounts.staging} / ${report.deploymentEnvCounts.preview}`]));
    lines.push(csvRow([report.isAdminScope ? 'Avg Cohort Attendance Rate (%)' : 'My Attendance Rate (%)', `${report.attendanceRateAvg}%`]));
    lines.push('');

    if (sections.tracks && report.trackBreakdown.length > 0) {
      lines.push(csvRow(['SECTION', 'TRACK DISTRIBUTION']));
      lines.push(csvRow(['Track', 'Active Members', 'Share %']));
      for (const row of report.trackBreakdown) {
        lines.push(csvRow([row.track, row.count, `${row.sharePct}%`]));
      }
      lines.push('');
    }

    if (sections.attendance) {
      lines.push(csvRow(['SECTION', report.isAdminScope ? 'COHORT ATTENDANCE STANDINGS' : 'MY ATTENDANCE STANDING']));
      if (report.isAdminScope) {
        lines.push(csvRow(['Standing Level', 'Members']));
        for (const row of report.standingBreakdown) {
          lines.push(csvRow([row.level, row.count]));
        }
      } else if (report.personalStanding) {
        const ps = report.personalStanding;
        lines.push(csvRow(['Standing', 'Present', 'Late', 'Excused', 'Absent', 'Weighted Absences', 'Attendance Rate']));
        lines.push(csvRow([ps.standing, ps.present, ps.late, ps.excused, ps.absent, ps.weightedAbsences, `${ps.attendanceRate}%`]));
      }
      lines.push('');
    }

    if (sections.teams && report.teams.length > 0) {
      lines.push(csvRow(['SECTION', 'TEAMS & SLIDE DECK STATUS']));
      lines.push(csvRow(['Team Name', 'Project Title', 'Members', 'Slide Status']));
      for (const t of report.teams) {
        lines.push(csvRow([t.name, t.projectTitle, t.memberCount, t.slideStatus]));
      }
      lines.push('');
    }

    if (sections.deployments) {
      if (report.events.length > 0) {
        lines.push(csvRow(['SECTION', 'PRESENTATION EVENTS']));
        lines.push(csvRow(['Event Title', 'Status', 'Scheduled (EAT)', 'Slot Duration (min)']));
        for (const e of report.events) {
          lines.push(csvRow([e.title, e.status, e.eventDateLabel, e.slotDurationMinutes]));
        }
        lines.push('');
      }
      if (report.deployments.length > 0) {
        lines.push(csvRow(['SECTION', 'DEPLOYMENT LIBRARY (ENV-VAR NAMES ONLY — NO SECRETS)']));
        lines.push(csvRow(['Deployment Title', 'Team', 'Platform', 'Environment', 'Live URL']));
        for (const d of report.deployments) {
          lines.push(csvRow([d.title, d.teamName, d.platform, d.environment, d.liveUrl]));
        }
        lines.push('');
      }
    }
  }

  if (scope !== 'cohort_only' && sections.voting) {
    lines.push(csvRow(['SECTION', 'VOTING STANDINGS']));
    if (report.votingRounds.length === 0) {
      lines.push(csvRow(['No voting rounds available for this report.']));
    } else {
      for (const round of report.votingRounds) {
        lines.push(csvRow(['Round', round.title, 'Status', round.status, 'Voters', round.totalVoters, 'Total Votes', round.totalVotesCast, 'Cap/Member', round.maxVotesPerMember, 'Closes (EAT)', round.closesAtLabel]));
        if (round.winnerTitle) {
          lines.push(csvRow(['Confirmed Winner', round.winnerTitle]));
        }
        lines.push(csvRow(['Rank', 'Proposal Title', 'Submitted By', 'Votes', 'Share %', 'Winner', 'Repository URL', 'Summary']));
        for (const p of round.proposals) {
          lines.push(csvRow([p.rank, p.title, p.submittedByName, p.votes, `${p.sharePct}%`, p.isWinner ? 'Yes' : 'No', p.repoUrl, p.summary]));
        }
        lines.push('');
      }
    }
  }

  const suffix =
    scope === 'voting_only' && report.votingRounds.length === 1
      ? `voting-${filenameSlug(report.votingRounds[0].title)}`
      : scope === 'voting_only'
        ? 'voting-standings'
        : scope === 'cohort_only'
          ? 'cohort-analytics'
          : 'cohort-and-voting-summary';

  const filename = `angilstech-${suffix}-${fileDateStamp()}.csv`;
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  triggerDownload(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
  return filename;
}

/**
 * Loads the angilsTech trademark logo onto an offscreen canvas, cropping out the thin top border
 * from the screenshot so the PDF header displays the crisp emblem and wordmark cleanly.
 */
async function loadCroppedLogoDataUrl(): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const cropTop = Math.round(img.naturalHeight * 0.055);
        const w = img.naturalWidth;
        const h = Math.max(1, img.naturalHeight - cropTop);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, cropTop, w, h, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = ANGILSTECH_LOGO_SRC;
  });
}

function drawPdfHeader(
  pdf: jsPDF,
  title: string,
  subtitle: string,
  logoDataUrl: string | null,
  report: CohortAnalyticsReport,
): number {
  // Deep slate banner header
  pdf.setFillColor(11, 17, 32); // #0B1120
  pdf.rect(0, 0, 210, 34, 'F');

  // Subtle teal bottom accent bar
  pdf.setFillColor(13, 148, 136); // #0D9488
  pdf.rect(0, 34, 210, 1.4, 'F');

  let textX = 14;
  if (logoDataUrl) {
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(14, 6.5, 21, 21, 2.5, 2.5, 'F');
    pdf.addImage(logoDataUrl, 'PNG', 15.2, 7.7, 18.6, 18.6);
    textX = 40;
  }

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.text(title, textX, 14.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(148, 163, 184);
  pdf.text(subtitle, textX, 20.5);

  pdf.setFontSize(7.8);
  pdf.setTextColor(94, 234, 212);
  pdf.text(`${COHORT_NAME}  ·  Generated ${report.generatedAtLabel}  ·  By ${report.generatedByName}`, textX, 27);

  // Privacy line at right margin
  pdf.setTextColor(203, 213, 225);
  pdf.setFontSize(7.5);
  pdf.text('PII-Free Report (No member emails)', 196, 27, { align: 'right' });

  return 44;
}

function drawKpiStrip(
  pdf: jsPDF,
  y: number,
  cards: Array<{ label: string; value: string; note?: string; accent?: 'teal' | 'amber' | 'slate' }>,
): number {
  const marginX = 14;
  const gap = 3.5;
  const totalW = 210 - marginX * 2;
  const cardW = (totalW - gap * (cards.length - 1)) / cards.length;
  const cardH = 20;

  cards.forEach((card, i) => {
    const x = marginX + i * (cardW + gap);
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(x, y, cardW, cardH, 2, 2, 'FD');

    if (card.accent === 'teal') pdf.setFillColor(13, 148, 136);
    else if (card.accent === 'amber') pdf.setFillColor(217, 119, 6);
    else pdf.setFillColor(51, 65, 85);
    pdf.rect(x, y, cardW, 1.4, 'F');

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text(card.label, x + 3, y + 6.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(15, 23, 42);
    pdf.text(card.value, x + 3, y + 13.5);

    if (card.note) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.6);
      pdf.setTextColor(100, 116, 139);
      pdf.text(card.note, x + 3, y + 17.8);
    }
  });

  return y + cardH + 7;
}

function drawSectionHeading(pdf: jsPDF, y: number, title: string, caption?: string): number {
  if (y > 258) {
    pdf.addPage();
    y = 18;
  }
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text(title, 14, y);
  if (caption) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(caption, 14, y + 4.3);
    return y + 7.5;
  }
  return y + 4;
}

function addPageFooters(pdf: jsPDF, label: string): void {
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    pdf.setPage(i);
    pdf.setDrawColor(226, 232, 240);
    pdf.line(14, 284, 196, 284);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(label, 14, 289.5);
    pdf.text(`Page ${i} of ${totalPages}`, 196, 289.5, { align: 'right' });
  }
}

/**
 * Generates and downloads a formatted executive PDF summary report.
 */
export async function exportReportPdf(
  report: CohortAnalyticsReport,
  scope: ReportScope,
  sections: ReportSections,
): Promise<string> {
  const pdf: JsPdfWithAutoTable = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const logoDataUrl = await loadCroppedLogoDataUrl();

  const headerTitle =
    scope === 'voting_only'
      ? 'Voting Standings Summary Report'
      : scope === 'cohort_only'
        ? 'Cohort 2 Analytics Report'
        : 'Cohort 2 Analytics & Voting Report';

  const headerSubtitle =
    scope === 'voting_only' && report.votingRounds.length === 1
      ? report.votingRounds[0].title
      : 'AngilsTech C.T.Hub · Africa/Nairobi (EAT / UTC+3)';

  let y = drawPdfHeader(pdf, headerTitle, headerSubtitle, logoDataUrl, report);

  if (scope !== 'voting_only') {
    y = drawKpiStrip(pdf, y, [
      {
        label: 'Active Members',
        value: String(report.activeMembers),
        note: report.isAdminScope ? `${report.pendingMembers} pending` : 'Cohort roster',
        accent: 'teal',
      },
      {
        label: 'Teams & Slides',
        value: `${report.teamsCount} / ${report.slideCounts.submitted}`,
        note: `${report.slideCounts.draft} draft · ${report.slideCounts.reopened} reopened`,
        accent: 'slate',
      },
      {
        label: 'Voting Rounds',
        value: String(report.votingRounds.length),
        note: `${report.votingRounds.filter((r) => r.status === 'confirmed').length} confirmed`,
        accent: 'amber',
      },
      {
        label: report.isAdminScope ? 'Avg Attendance' : 'My Attendance',
        value: `${report.attendanceRateAvg}%`,
        note: `${report.deploymentsCount} deployments`,
        accent: 'teal',
      },
    ]);

    if (sections.tracks && report.trackBreakdown.length > 0) {
      y = drawSectionHeading(pdf, y, 'Track Distribution', 'Active members grouped by primary engineering track.');
      autoTable(pdf, {
        startY: y,
        head: [['Track', 'Active Members', 'Cohort Share']],
        body: report.trackBreakdown.map((row) => [row.track, String(row.count), `${row.sharePct}%`]),
        margin: { left: 14, right: 14 },
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.2 },
        bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } },
      });
      y = (pdf.lastAutoTable?.finalY ?? y) + 8;
    }

    if (sections.attendance) {
      y = drawSectionHeading(
        pdf,
        y,
        report.isAdminScope ? 'Attendance Standings' : 'Personal Attendance Standing',
        '3 late arrivals equal 1 weighted absence.',
      );
      if (report.isAdminScope) {
        autoTable(pdf, {
          startY: y,
          head: [['Standing Level', 'Members', 'Rule']],
          body: [
            ['Good Standing', String(report.standingBreakdown[0]?.count ?? 0), '0 weighted absences'],
            ['Check-In Warning', String(report.standingBreakdown[1]?.count ?? 0), '1 weighted absence'],
            ['Action Plan', String(report.standingBreakdown[2]?.count ?? 0), '2 weighted absences'],
            ['Escalated', String(report.standingBreakdown[3]?.count ?? 0), '3+ weighted absences'],
          ],
          margin: { left: 14, right: 14 },
          headStyles: { fillColor: [13, 148, 136], textColor: 255, fontSize: 8.2 },
          bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: { 1: { halign: 'right' } },
        });
      } else if (report.personalStanding) {
        const ps = report.personalStanding;
        autoTable(pdf, {
          startY: y,
          head: [['Standing', 'Present', 'Late', 'Excused', 'Absent', 'Weighted Abs.', 'Rate']],
          body: [[ps.standing, String(ps.present), String(ps.late), String(ps.excused), String(ps.absent), String(ps.weightedAbsences), `${ps.attendanceRate}%`]],
          margin: { left: 14, right: 14 },
          headStyles: { fillColor: [13, 148, 136], textColor: 255, fontSize: 8 },
          bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
        });
      }
      y = (pdf.lastAutoTable?.finalY ?? y) + 8;
    }

    if (sections.teams && report.teams.length > 0) {
      y = drawSectionHeading(pdf, y, 'Teams & Slide Deck Status', `${report.teamsCount} registered cohort teams.`);
      autoTable(pdf, {
        startY: y,
        head: [['Team', 'Project Title', 'Members', 'Slide Status']],
        body: report.teams.map((t) => [t.name, t.projectTitle, String(t.memberCount), t.slideStatus]),
        margin: { left: 14, right: 14 },
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.2 },
        bodyStyles: { fontSize: 7.8, textColor: [30, 41, 59] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: { 2: { halign: 'right' } },
      });
      y = (pdf.lastAutoTable?.finalY ?? y) + 8;
    }

    if (sections.deployments) {
      if (report.events.length > 0) {
        y = drawSectionHeading(pdf, y, 'Presentation Events', 'Scheduled Demo Day and review events in EAT.');
        autoTable(pdf, {
          startY: y,
          head: [['Event Title', 'Status', 'Date & Time (EAT)', 'Slot Length']],
          body: report.events.map((e) => [e.title, e.status, e.eventDateLabel, `${e.slotDurationMinutes} min`]),
          margin: { left: 14, right: 14 },
          headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.2 },
          bodyStyles: { fontSize: 7.8, textColor: [30, 41, 59] },
          alternateRowStyles: { fillColor: [248, 250, 252] },
        });
        y = (pdf.lastAutoTable?.finalY ?? y) + 8;
      }
      if (report.deployments.length > 0) {
        y = drawSectionHeading(
          pdf,
          y,
          'Deployment Library Summary',
          'Environment variable names and secrets are excluded from exported summaries.',
        );
        autoTable(pdf, {
          startY: y,
          head: [['Deployment', 'Team', 'Platform', 'Env', 'Live URL']],
          body: report.deployments.map((d) => [d.title, d.teamName, d.platform, d.environment, d.liveUrl || '—']),
          margin: { left: 14, right: 14 },
          headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
          bodyStyles: { fontSize: 7.3, textColor: [30, 41, 59] },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: { 4: { cellWidth: 52 } },
        });
        y = (pdf.lastAutoTable?.finalY ?? y) + 8;
      }
    }
  }

  if (scope !== 'cohort_only' && sections.voting) {
    if (report.votingRounds.length === 0) {
      y = drawSectionHeading(pdf, y, 'Voting Standings', 'No voting rounds found in the selected scope.');
    } else {
      for (const round of report.votingRounds) {
        if (y > 225) {
          pdf.addPage();
          y = 18;
        }

        const caption = `Status: ${round.status.toUpperCase()}  ·  Closes: ${round.closesAtLabel}  ·  ${round.totalVoters} voters  ·  ${round.totalVotesCast} total votes  ·  Cap ${round.maxVotesPerMember}/member`;
        y = drawSectionHeading(pdf, y, `Voting Round: ${round.title}`, caption);

        if (scope === 'voting_only' && report.votingRounds.length === 1) {
          y = drawKpiStrip(pdf, y, [
            { label: 'Proposals', value: String(round.proposals.length), accent: 'slate' },
            { label: 'Voters', value: String(round.totalVoters), accent: 'teal' },
            { label: 'Total Votes', value: String(round.totalVotesCast), accent: 'teal' },
            {
              label: 'Status',
              value: round.status.charAt(0).toUpperCase() + round.status.slice(1),
              note: `Cap ${round.maxVotesPerMember}/member`,
              accent: round.status === 'confirmed' ? 'amber' : 'teal',
            },
          ]);
        }

        if (round.winnerTitle) {
          pdf.setFillColor(254, 243, 199);
          pdf.setDrawColor(245, 158, 11);
          pdf.roundedRect(14, y, 182, 9, 1.5, 1.5, 'FD');
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(8.2);
          pdf.setTextColor(120, 53, 15);
          pdf.text(`Confirmed Winner: ${round.winnerTitle}`, 18, y + 5.8);
          y += 12.5;
        }

        if (round.proposals.length === 0) {
          pdf.setFont('helvetica', 'italic');
          pdf.setFontSize(8);
          pdf.setTextColor(100, 116, 139);
          pdf.text('No proposals were submitted for this round.', 14, y + 2);
          y += 10;
        } else {
          autoTable(pdf, {
            startY: y,
            head: [['#', 'Proposal Title', 'Submitted By', 'Votes', 'Share', 'Status']],
            body: round.proposals.map((p) => [
              `#${p.rank}`,
              p.title,
              p.submittedByName,
              String(p.votes),
              `${p.sharePct}%`,
              p.isWinner ? 'Winner' : p.rank === 1 && round.totalVotesCast > 0 ? 'Leader' : '—',
            ]),
            margin: { left: 14, right: 14 },
            headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
            bodyStyles: { fontSize: 7.9, textColor: [30, 41, 59] },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            columnStyles: {
              0: { cellWidth: 10, halign: 'center' },
              3: { cellWidth: 15, halign: 'right' },
              4: { cellWidth: 16, halign: 'right' },
              5: { cellWidth: 20, halign: 'center' },
            },
            didParseCell(hookData) {
              if (hookData.section === 'body') {
                const row = round.proposals[hookData.row.index];
                if (row?.isWinner) {
                  hookData.cell.styles.fillColor = [254, 249, 195];
                  hookData.cell.styles.fontStyle = 'bold';
                }
              }
            },
          });
          y = (pdf.lastAutoTable?.finalY ?? y) + 9;
        }
      }
    }
  }

  addPageFooters(pdf, 'angilsTech™ C.T.Hub · Cohort 2 Summary Report · PII-Free · EAT (UTC+3)');

  const suffix =
    scope === 'voting_only' && report.votingRounds.length === 1
      ? `voting-${filenameSlug(report.votingRounds[0].title)}`
      : scope === 'voting_only'
        ? 'voting-standings'
        : scope === 'cohort_only'
          ? 'cohort-analytics'
          : 'cohort-and-voting-summary';

  const filename = `angilstech-${suffix}-${fileDateStamp()}.pdf`;
  pdf.save(filename);
  return filename;
}
