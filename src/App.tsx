import { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { AppShell } from './components/AppShell';
import { DashboardView } from './views/DashboardView';
import { VotingView } from './views/VotingView';
import { TeamsView } from './views/TeamsView';
import { EventsView } from './views/EventsView';
import { LibraryView } from './views/LibraryView';
import { DirectoryView } from './views/DirectoryView';
import { SchedulerView } from './views/SchedulerView';
import { PoliciesView } from './views/PoliciesView';
import { AttendanceView } from './views/AttendanceView';
import { AdminView } from './views/AdminView';
import type { NavSection } from './types/hub';

function HubWorkspace() {
  const { accessState, isAdmin } = useAuth();
  const [section, setSection] = useState<NavSection>('dashboard');

  if (accessState !== 'active') {
    return <AuthGate />;
  }

  const activeSection: NavSection = section === 'admin' && !isAdmin ? 'dashboard' : section;

  return (
    <AppShell active={activeSection} onSelect={setSection}>
      {activeSection === 'dashboard' && <DashboardView onNavigate={setSection} />}
      {activeSection === 'voting' && <VotingView />}
      {activeSection === 'teams' && <TeamsView />}
      {activeSection === 'events' && <EventsView />}
      {activeSection === 'library' && <LibraryView />}
      {activeSection === 'directory' && <DirectoryView />}
      {activeSection === 'scheduler' && <SchedulerView />}
      {activeSection === 'policies' && <PoliciesView />}
      {activeSection === 'attendance' && <AttendanceView />}
      {activeSection === 'admin' && <AdminView />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <HubWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
