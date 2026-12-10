import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useGet } from '../../api/client';
import type { ApplicationRow, HiringRequest, Job, MyApplication, MyReferral, Offer, Overview, ReferralSummary, Stage } from '../../api/types';
import { Card, Empty, ErrorNote, Loading } from '../../components/ui';
import { Icon, type IconName } from '../../components/Icon';
import { greet } from '../../components/AppShell';
import { SOURCE_LABEL, STAGE_LABEL, money } from '../../lib/format';

function Kpi({ label, value, foot, icon, to }: { label: string; value: ReactNode; foot?: string; icon: IconName; to?: string }) {
  const body = (
    <>
      <span className="row between"><span className="k-label">{label}</span><span className="k-ic"><Icon name={icon} size={16} /></span></span>
      <span className="k-value">{value}</span>
      {foot && <span className="k-foot">{foot}</span>}
    </>
  );
  return to ? <Link className="kpi" to={to}>{body}</Link> : <div className="kpi">{body}</div>;
}

function Hero({ line, actions }: { line: ReactNode; actions?: ReactNode }) {
  const { user } = useAuth();
  const first = user?.name.split(' ')[0] ?? '';
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <section className="dash-hero">
      <p className="eyebrow">{today} · {user ? { hr_admin: 'HR Admin', manager: 'Manager', employee: 'Employee', candidate: 'Candidate' }[user.role] : ''}</p>
      <h1 className="mt-2" style={{ marginTop: 8 }}>{greet()}, {first}</h1>
      <p>{line}</p>
      {actions && <div className="row" style={{ marginTop: 16 }}>{actions}</div>}
    </section>
  );
}

const LIFE: { icon: IconName; label: string; hint: string; to: string; key: string }[] = [
  { icon: 'file', label: 'Requests', hint: 'awaiting approval', to: '/requests', key: 'requests' },
  { icon: 'briefcase', label: 'Jobs', hint: 'active now', to: '/jobs', key: 'jobs' },
  { icon: 'users', label: 'Candidates', hint: 'in the pipeline', to: '/pipeline', key: 'candidates' },
  { icon: 'video', label: 'Interviews', hint: 'coming up', to: '/interviews', key: 'interviews' },
  { icon: 'award', label: 'Offers', hint: 'awaiting reply', to: '/offers', key: 'offers' },
  { icon: 'flag', label: 'Joining', hint: 'starting soon', to: '/onboarding', key: 'joining' },
];

export function Dashboard() {
  const { user } = useAuth();
  if (user?.role === 'hr_admin') return <HrDashboard />;
  if (user?.role === 'manager') return <ManagerDashboard />;
  if (user?.role === 'employee') return <EmployeeDashboard />;
  return <CandidateDashboard />;
}

function HrDashboard() {
  const { data, isLoading, error } = useGet<Overview>('/reports/overview');
  const offers = useGet<{ offers: Offer[] }>('/offers');
  const ints = useGet<{ interviews: { id: string; candidateName: string; jobTitle: string; roundName: string; scheduledAt: string }[] }>('/interviews?status=scheduled');
  const reqs = useGet<{ requests: HiringRequest[] }>('/requests');
  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorNote error={error} />;

  const c = data.counts;
  const sent = (offers.data?.offers ?? []).filter((o) => o.status === 'sent');
  const released = (offers.data?.offers ?? []).filter((o) => ['sent', 'accepted', 'declined', 'expired'].includes(o.status));
  const joining = (data.funnel.find((f) => f.stage === 'pre_boarding')?.count ?? 0) + (data.funnel.find((f) => f.stage === 'accepted')?.count ?? 0);
  const openSeats = Math.max(0, data.openings.openings - data.openings.filled);
  const top = Math.max(1, data.funnel[0]?.count ?? 1);
  const applied = data.funnel.find((f) => f.stage === 'applied')?.count ?? data.funnel[0]?.count ?? 0;
  const attention = (reqs.data?.requests ?? []).filter((r) => r.status === 'pending_approval').length
    + (offers.data?.offers ?? []).filter((o) => o.status === 'pending_hr' || o.status === 'pending_manager').length
    + c.rewardsToApprove;
  const upcoming = (ints.data?.interviews ?? []).slice(0, 5);
  const lifeValues: Record<string, number> = {
    requests: c.pendingRequests, jobs: c.activeJobs, candidates: c.activeCandidates,
    interviews: c.upcomingInterviews, offers: sent.length, joining,
  };

  return (
    <div>
      <Hero
        line={attention ? <>You have <b>{attention}</b> thing{attention === 1 ? '' : 's'} to look at today. The most important ones are at the top.</> : 'Everything is on track. Nothing needs you right now.'}
        actions={<><Link className="btn btn-primary btn-md" to="/tasks"><Icon name="list" size={16} /> Open my tasks</Link><Link className="btn btn-secondary btn-md" to="/candidates"><Icon name="plus" size={16} /> Candidates</Link></>}
      />
      <Card className="card-pad" style={{ marginBottom: 24 }}>
        <div className="card-title">The journey at a glance</div>
        <div className="card-sub" style={{ marginBottom: 12 }}>Each step of hiring, with what is happening right now.</div>
        <div className="glance">
          {LIFE.map((l, i) => (
            <Link key={l.key} to={l.to} className="card flat hover" style={{ background: '#f8faf9' }}>
              <div className="row between"><span className="ic-box brand"><Icon name={l.icon} size={17} /></span><span className="xs faint">Step {i + 1}</span></div>
              <div className="k-value" style={{ fontSize: 24, fontWeight: 700, marginTop: 8 }}>{lifeValues[l.key]}</div>
              <div className="strong small">{l.label}</div>
              <div className="xs faint">{l.hint}</div>
            </Link>
          ))}
        </div>
      </Card>
      <div className="g-kpi k6" style={{ marginBottom: 24 }}>
        <Kpi label="Open positions" value={openSeats} foot="Seats still to fill" icon="briefcase" to="/jobs" />
        <Kpi label="Applications" value={applied} foot={`${c.activeCandidates} active now`} icon="users" to="/pipeline" />
        <Kpi label="Interviews scheduled" value={c.upcomingInterviews} foot="Upcoming" icon="video" to="/interviews" />
        <Kpi label="Offers released" value={released.length} foot={`${released.filter((o) => o.status === 'accepted').length} accepted`} icon="award" to="/offers" />
        <Kpi label="Offer acceptance" value={data.offerAcceptanceRate == null ? 'N/A' : `${data.offerAcceptanceRate}%`} foot="Accepted ÷ released" icon="check" />
        <Kpi label="Avg. time to hire" value={data.avgDaysToHire ? `${data.avgDaysToHire} days` : 'N/A'} foot="Apply → join" icon="clock" />
      </div>
      <div className="split" style={{ marginBottom: 16 }}>
        <Card className="card-pad">
          <h3 className="card-title">Hiring funnel</h3>
          <p className="card-sub" style={{ marginBottom: 14 }}>How many applications reached each step</p>
          <div className="funnel">
            {data.funnel.map((f) => (
              <div className="funnel-row" key={f.stage}>
                <span>{STAGE_LABEL[f.stage as Stage] ?? f.stage}</span>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(f.count / top) * 100}%` }} /></div>
                <b className="right">{f.count}</b>
              </div>
            ))}
          </div>
        </Card>
        <Card className="card-pad">
          <h3 className="card-title">Where applications come from</h3>
          <div className="funnel" style={{ marginTop: 14 }}>
            {data.sources.map((s) => (
              <div className="funnel-row" key={s.source} style={{ gridTemplateColumns: '110px minmax(0,1fr) 36px' }}>
                <span>{SOURCE_LABEL[s.source] ?? s.source}</span>
                <div className="bar-track"><div className="bar-fill lav" style={{ width: `${(s.applications / Math.max(1, ...data.sources.map((x) => x.applications))) * 100}%` }} /></div>
                <b className="right">{s.applications}</b>
              </div>
            ))}
            {data.sources.length === 0 && <p className="muted">No applications yet.</p>}
          </div>
        </Card>
      </div>
      <div className="split-even">
        <Card>
          <div className="card-head"><div><div className="card-title">Needs your attention</div></div><Link className="btn btn-sm btn-secondary" to="/tasks">See all</Link></div>
          <div>
            {c.pendingRequests > 0 && <Link className="list-item" to="/approvals"><span className="ic-box accent"><Icon name="file" size={17} /></span><span className="grow"><b>{c.pendingRequests} hiring request{c.pendingRequests === 1 ? '' : 's'}</b><span className="small muted" style={{ display: 'block' }}>Waiting for approval</span></span></Link>}
            {c.offersAwaitingApproval > 0 && <Link className="list-item" to="/approvals"><span className="ic-box warn"><Icon name="award" size={17} /></span><span className="grow"><b>{c.offersAwaitingApproval} offer{c.offersAwaitingApproval === 1 ? '' : 's'}</b><span className="small muted" style={{ display: 'block' }}>Waiting for sign-off</span></span></Link>}
            {c.rewardsToApprove > 0 && <Link className="list-item" to="/referral-rewards"><span className="ic-box brand"><Icon name="gift" size={17} /></span><span className="grow"><b>{c.rewardsToApprove} referral reward{c.rewardsToApprove === 1 ? '' : 's'}</b><span className="small muted" style={{ display: 'block' }}>Eligible to approve</span></span></Link>}
            {attention === 0 && <Empty icon="check" title="You are all caught up">Nothing needs you right now.</Empty>}
          </div>
        </Card>
        <Card>
          <div className="card-head"><div><div className="card-title">Coming up</div><div className="card-sub">Next interviews</div></div><Link className="btn btn-sm btn-secondary" to="/calendar">Calendar</Link></div>
          {upcoming.length === 0 ? <Empty icon="calendar" title="No interviews booked" /> : upcoming.map((i) => (
            <Link key={i.id} className="list-item" to="/interviews">
              <span className="ic-box info"><Icon name="video" size={17} /></span>
              <span className="grow"><b style={{ display: 'block' }}>{i.candidateName}</b><span className="small muted">{i.jobTitle} · {i.roundName}</span></span>
            </Link>
          ))}
        </Card>
      </div>
    </div>
  );
}

function ManagerDashboard() {
  const { user } = useAuth();
  const reqs = useGet<{ requests: HiringRequest[] }>('/requests');
  const jobs = useGet<{ jobs: Job[] }>('/jobs?scope=manage');
  const apps = useGet<{ applications: ApplicationRow[] }>('/applications');
  const offers = useGet<{ offers: Offer[] }>('/offers');
  const ints = useGet<{ interviews: { id: string; scheduledAt: string; status: string; candidateName: string; jobTitle: string; roundName: string; mySubmitted: boolean }[] }>('/interviews/mine');
  if (reqs.isLoading || jobs.isLoading || apps.isLoading || offers.isLoading) return <Loading />;
  const activeJobs = (jobs.data?.jobs ?? []).filter((j) => j.status === 'active');
  const inPlay = (apps.data?.applications ?? []).filter((a) => !['rejected', 'withdrawn', 'joined'].includes(a.stage));
  const toApprove = (offers.data?.offers ?? []).filter((o) => o.status === 'pending_manager' && o.requesterId === user?.id);
  const upcoming = (ints.data?.interviews ?? []).filter((i) => i.status === 'scheduled' && new Date(i.scheduledAt) >= new Date());
  const seats = activeJobs.reduce((n, j) => n + Math.max(0, j.openings - j.filled), 0);
  return (
    <div>
      <Hero
        line={toApprove.length ? <>You have <b>{toApprove.length}</b> offer{toApprove.length === 1 ? '' : 's'} to approve across <b>{activeJobs.length}</b> open role{activeJobs.length === 1 ? '' : 's'}.</> : <>Your {activeJobs.length} open role{activeJobs.length === 1 ? ' is' : 's are'} moving along.</>}
        actions={<><Link className="btn btn-primary btn-md" to="/requests"><Icon name="plus" size={16} /> Raise a hiring request</Link><Link className="btn btn-secondary btn-md" to="/pipeline"><Icon name="users" size={16} /> See my candidates</Link></>}
      />
      <div className="g-kpi" style={{ marginBottom: 24 }}>
        <Kpi label="My open roles" value={activeJobs.length} foot={`${seats} seats to fill`} icon="briefcase" to="/jobs" />
        <Kpi label="Candidates in play" value={inPlay.length} foot="Active applications" icon="users" to="/pipeline" />
        <Kpi label="Interviews coming up" value={upcoming.length} foot="On your panel" icon="video" to="/calendar" />
        <Kpi label="Offers to approve" value={toApprove.length} foot={toApprove.length ? 'Waiting for your sign-off' : 'None waiting'} icon="award" to="/approvals" />
      </div>
      <div className="split">
        <Card className="card-pad">
          <h3 className="card-title" style={{ marginBottom: 12 }}>My roles</h3>
          {activeJobs.length === 0 ? <p className="muted">You have no open roles. Raise a hiring request to start.</p> : activeJobs.map((j) => (
            <Link key={j.id} to={`/jobs/${j.id}`} style={{ color: 'inherit', textDecoration: 'none', display: 'block', marginBottom: 14 }}>
              <div className="row between"><span className="strong">{j.title}</span><span className="small muted">{j.filled}/{j.openings} filled</span></div>
              <div className="bar-track" style={{ marginTop: 8 }}><div className="bar-fill" style={{ width: `${Math.max(4, (j.filled / Math.max(1, j.openings)) * 100)}%` }} /></div>
            </Link>
          ))}
        </Card>
        <Card>
          <div className="card-head"><div className="card-title">Needs your attention</div></div>
          {toApprove.length === 0 ? <Empty icon="check" title="You are all caught up" /> : toApprove.map((o) => (
            <Link key={o.id} className="list-item" to="/approvals">
              <span className="ic-box accent"><Icon name="award" size={17} /></span>
              <span className="grow"><b style={{ display: 'block' }}>Offer · {o.candidateName}</b><span className="small muted">{o.jobTitle} · {money(o.salary, o.currency)}</span></span>
            </Link>
          ))}
        </Card>
      </div>
    </div>
  );
}

function EmployeeDashboard() {
  const summary = useGet<ReferralSummary>('/referrals/summary');
  const mine = useGet<{ referrals: MyReferral[] }>('/referrals/mine');
  const jobs = useGet<{ jobs: Job[] }>('/jobs');
  const ints = useGet<{ interviews: { id: string; status: string; mySubmitted: boolean; scheduledAt: string }[] }>('/interviews/mine');
  if (summary.isLoading || mine.isLoading || jobs.isLoading) return <Loading />;
  const s = summary.data;
  const refs = mine.data?.referrals ?? [];
  const open = jobs.data?.jobs ?? [];
  const upcoming = (ints.data?.interviews ?? []).filter((i) => i.status === 'scheduled');
  const feedback = (ints.data?.interviews ?? []).filter((i) => !i.mySubmitted && i.status === 'completed');
  return (
    <div>
      <Hero
        line={<><b>{open.length}</b> role{open.length === 1 ? ' is' : 's are'} open for referrals.{feedback.length ? <> <b>{feedback.length}</b> interview{feedback.length === 1 ? '' : 's'} waiting for your feedback.</> : null}</>}
        actions={<><Link className="btn btn-primary btn-md" to="/referrals"><Icon name="send" size={16} /> Refer someone</Link><Link className="btn btn-secondary btn-md" to="/openings">See job openings</Link></>}
      />
      <div className="g-kpi" style={{ marginBottom: 24 }}>
        <Kpi label="Assigned interviews" value={upcoming.length} foot="Coming up" icon="video" to="/my-interviews" />
        <Kpi label="Feedback to give" value={feedback.length} foot={feedback.length ? 'Scorecards still open' : 'All done'} icon="list" to="/my-interviews?due=1" />
        <Kpi label="My referrals" value={refs.length} foot={`${refs.filter((r) => r.stage === 'joined').length} hired`} icon="gift" to="/my-referrals" />
        <Kpi label="Points" value={s?.points ?? 0} foot={s ? s.level : ''} icon="wallet" to="/rewards" />
      </div>
      <Card>
        <div className="card-head"><div><div className="card-title">Roles you could refer for</div><div className="card-sub">Open now</div></div><Link className="btn btn-sm btn-secondary" to="/openings">See all</Link></div>
        {open.length === 0 ? <Empty icon="briefcase" title="No open roles right now" /> : open.slice(0, 4).map((j) => (
          <Link key={j.id} className="list-item" to="/referrals">
            <span className="ic-box brand"><Icon name="briefcase" size={17} /></span>
            <span className="grow"><b style={{ display: 'block' }}>{j.title}</b><span className="small muted">{j.department} · {j.location}</span></span>
          </Link>
        ))}
      </Card>
    </div>
  );
}

function CandidateDashboard() {
  const { data, isLoading, error } = useGet<{ applications: MyApplication[] }>('/applications/mine');
  if (isLoading) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const mine = data?.applications ?? [];
  const active = mine.filter((a) => !['rejected', 'withdrawn', 'joined'].includes(a.stage));
  const interviews = mine.flatMap((a) => a.interviews.filter((i) => i.status === 'scheduled' && new Date(i.scheduledAt) >= new Date()));
  const offers = mine.filter((a) => a.offer?.status === 'sent');
  const docs = mine.flatMap((a) => a.onboarding.filter((o) => o.category === 'document' && o.status !== 'done'));
  return (
    <div>
      <Hero
        line={active.length ? <>You have <b>{active.length}</b> application{active.length === 1 ? '' : 's'} in progress.</> : 'You have no applications in progress. Find a role that suits you.'}
        actions={<><Link className="btn btn-primary btn-md" to="/careers"><Icon name="search" size={16} /> Explore jobs</Link><Link className="btn btn-secondary btn-md" to="/my-applications"><Icon name="route" size={16} /> My applications</Link></>}
      />
      <div className="g-kpi" style={{ marginBottom: 24 }}>
        <Kpi label="Applications in progress" value={active.length} foot={`${mine.length} in total`} icon="route" to="/my-applications" />
        <Kpi label="Interviews coming up" value={interviews.length} foot={interviews[0] ? 'Next one is booked' : 'None booked'} icon="video" to="/my-schedule" />
        <Kpi label="Offers to answer" value={offers.length} foot={offers.length ? 'Reply from My offers' : 'None waiting'} icon="award" to="/my-offers" />
        <Kpi label="Documents to upload" value={docs.length} foot={docs.length ? 'Before your first day' : 'Nothing waiting'} icon="upload" to="/my-documents" />
      </div>
      <Card>
        <div className="card-head"><div className="card-title">My applications</div><Link className="btn btn-sm btn-secondary" to="/my-applications">Open</Link></div>
        {mine.length === 0 ? <Empty icon="route" title="No applications yet">Explore open jobs to get started.</Empty> : mine.slice(0, 5).map((a) => (
          <Link key={a.id} className="list-item" to="/my-applications">
            <span className="ic-box brand"><Icon name="briefcase" size={17} /></span>
            <span className="grow"><b style={{ display: 'block' }}>{a.jobTitle}</b><span className="small muted">{a.department}</span></span>
            <span className="badge tone-mint">{STAGE_LABEL[a.stage]}</span>
          </Link>
        ))}
      </Card>
    </div>
  );
}
