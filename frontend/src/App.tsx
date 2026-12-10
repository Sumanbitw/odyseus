import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { homeFor, useAuth } from './auth/AuthContext';
import type { Role } from './api/types';
import { AppShell } from './components/AppShell';
import { Loading } from './components/ui';
import { Landing } from './pages/public/Landing';
import { Careers, JobPublic } from './pages/public/Careers';
import { Login, Register } from './pages/public/Auth';
import { Dashboard } from './pages/staff/Dashboard';
import { Requests } from './pages/staff/Requests';
import { Jobs, JobManage } from './pages/staff/Jobs';
import { Pipeline } from './pages/staff/Pipeline';
import { ApplicationPage } from './pages/staff/ApplicationPage';
import { InterviewsAdmin } from './pages/staff/InterviewsAdmin';
import { Offers } from './pages/staff/Offers';
import { ReferralRewards } from './pages/staff/ReferralRewards';
import { Team, SettingsPage, AuditPage } from './pages/staff/Admin';
import { Candidates, TalentPools } from './pages/staff/Candidates';
import { Automations, CompassPage, IntegrationsPage, Templates, WorkforcePlan } from './pages/staff/Workspace';
import { CalendarPage } from './pages/staff/CalendarPage';
import { Approvals } from './pages/staff/Approvals';
import { Onboarding } from './pages/staff/Onboarding';
import { Tasks } from './pages/staff/Tasks';
import { Reports } from './pages/staff/Reports';
import { ReferralPortal } from './pages/employee/ReferralPortal';
import { MyInterviews, InterviewPage } from './pages/employee/MyInterviews';
import { MyApplications } from './pages/candidate/MyApplications';
import { MyDocuments, MyOffers, MyOnboarding, MySchedule } from './pages/candidate/Journey';
import { Profile } from './pages/Profile';

function Protected({ roles }: { roles?: Role[] }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}

const HR: Role[] = ['hr_admin'];
const HM: Role[] = ['hr_admin', 'manager'];
const STAFF: Role[] = ['hr_admin', 'manager', 'employee'];

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/careers" element={<Careers />} />
      <Route path="/careers/:id" element={<JobPublic />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route element={<Protected />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/profile" element={<Profile />} />
          <Route element={<Protected roles={HM} />}>
            <Route path="/requests" element={<Requests />} />
            <Route path="/jobs" element={<Jobs />} />
            <Route path="/jobs/:id" element={<JobManage />} />
            <Route path="/candidates" element={<Candidates />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/pipeline/:id" element={<ApplicationPage />} />
            <Route path="/offers" element={<Offers />} />
            <Route path="/approvals" element={<Approvals />} />
            <Route path="/pools" element={<TalentPools />} />
            <Route path="/compass" element={<CompassPage />} />
          </Route>
          <Route element={<Protected roles={HR} />}>
            <Route path="/interviews" element={<InterviewsAdmin />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/plan" element={<WorkforcePlan />} />
            <Route path="/templates" element={<Templates />} />
            <Route path="/automations" element={<Automations />} />
            <Route path="/integrations" element={<IntegrationsPage />} />
            <Route path="/referral-rewards" element={<ReferralRewards />} />
            <Route path="/team" element={<Team />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/audit" element={<AuditPage />} />
          </Route>
          <Route element={<Protected roles={STAFF} />}>
            <Route path="/referrals" element={<ReferralPortal />} />
            <Route path="/openings" element={<ReferralPortal />} />
            <Route path="/my-referrals" element={<ReferralPortal />} />
            <Route path="/rewards" element={<ReferralPortal />} />
            <Route path="/recognition" element={<ReferralPortal />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/my-interviews" element={<MyInterviews />} />
            <Route path="/my-interviews/:id" element={<InterviewPage />} />
          </Route>
          <Route element={<Protected roles={['candidate']} />}>
            <Route path="/my-applications" element={<MyApplications />} />
            <Route path="/my-schedule" element={<MySchedule />} />
            <Route path="/my-offers" element={<MyOffers />} />
            <Route path="/my-onboarding" element={<MyOnboarding />} />
            <Route path="/my-documents" element={<MyDocuments />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
