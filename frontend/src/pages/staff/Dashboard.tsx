import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useGet } from '../../api/client';
import type { ApplicationRow, HiringRequest, Job, Offer, Overview } from '../../api/types';
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, StageBadge, Stat } from '../../components/ui';
import { Icon } from '../../components/Icon';
import {
  OFFER_LABEL, OFFER_TONE, REQUEST_LABEL, REQUEST_TONE, SOURCE_LABEL, STAGE_LABEL, actionLabel, money, timeAgo,
} from '../../lib/format';

export function Dashboard() {
  const { user } = useAuth();
  return user?.role === 'hr_admin' ? <HrDashboard /> : <ManagerDashboard />;
}

function HrDashboard() {
  const { data, isLoading, error } = useGet<Overview>('/reports/overview');
  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorNote error={error} />;
  const { counts: c } = data;
  const top = Math.max(1, data.funnel[0]?.count ?? 1);
  const maxSource = Math.max(1, ...data.sources.map((s) => s.applications));

  return (
    <div className="section-gap">
      <PageHeader title="Dashboard" sub="Answers, not spreadsheets. Everything below is live." />
      <div className="grid cols-4">
        <Link to="/requests" style={{ textDecoration: 'none', color: 'inherit' }}><Stat label="Requests to approve" value={c.pendingRequests} icon="file" tone="butter" /></Link>
        <Link to="/jobs" style={{ textDecoration: 'none', color: 'inherit' }}><Stat label="Active jobs" value={c.activeJobs} icon="globe" tone="sky" hint={`${data.openings.filled}/${data.openings.openings} seats filled`} /></Link>
        <Link to="/pipeline" style={{ textDecoration: 'none', color: 'inherit' }}><Stat label="Candidates in play" value={c.activeCandidates} icon="inbox" tone="mint" /></Link>
        <Link to="/offers" style={{ textDecoration: 'none', color: 'inherit' }}><Stat label="Offers awaiting approval" value={c.offersAwaitingApproval} icon="award" tone="lav" /></Link>
        <Link to="/interviews" style={{ textDecoration: 'none', color: 'inherit' }}><Stat label="Upcoming interviews" value={c.upcomingInterviews} icon="video" tone="sky" /></Link>
        <Link to="/referral-rewards" style={{ textDecoration: 'none', color: 'inherit' }}><Stat label="Rewards to approve" value={c.rewardsToApprove} icon="wallet" tone="peach" /></Link>
        <Stat label="Avg. days to hire" value={data.avgDaysToHire || '–'} icon="clock" tone="mint" />
        <Stat label="Offer acceptance" value={data.offerAcceptanceRate == null ? '–' : `${data.offerAcceptanceRate}%`} icon="check" tone="mint" />
      </div>

      <div className="grid cols-2">
        <Card className="card-pad">
          <h3 className="card-title" style={{ marginBottom: 16 }}>Hiring funnel</h3>
          <div className="funnel">
            {data.funnel.map((f) => (
              <div className="funnel-row" key={f.stage}>
                <span>{STAGE_LABEL[f.stage]}</span>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(f.count / top) * 100}%` }} /></div>
                <b className="right">{f.count}</b>
              </div>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 14 }}>{data.rejected} rejected · {data.withdrawn} withdrawn</p>
        </Card>

        <div className="section-gap">
          <Card className="card-pad">
            <h3 className="card-title" style={{ marginBottom: 16 }}>Where candidates come from</h3>
            <div className="funnel">
              {data.sources.map((s) => (
                <div className="funnel-row" key={s.source} style={{ gridTemplateColumns: '110px minmax(0,1fr) 90px' }}>
                  <span>{SOURCE_LABEL[s.source] ?? s.source}</span>
                  <div className="bar-track"><div className="bar-fill lav" style={{ width: `${(s.applications / maxSource) * 100}%` }} /></div>
                  <span className="small muted right">{s.applications} · {s.hires} hired</span>
                </div>
              ))}
              {data.sources.length === 0 && <p className="muted">No applications yet.</p>}
            </div>
          </Card>
          <Card className="card-pad">
            <h3 className="card-title" style={{ marginBottom: 12 }}>Referral performance</h3>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
              <div><div className="stat-value">{data.referrals.total}</div><div className="stat-label">Referrals</div></div>
              <div><div className="stat-value">{data.referrals.duplicates}</div><div className="stat-label">Duplicates</div></div>
              <div><div className="stat-value">{data.referrals.hires}</div><div className="stat-label">Hires</div></div>
              <div><div className="stat-value">{money(data.referrals.paid)}</div><div className="stat-label">Paid · {money(data.referrals.pending)} pending</div></div>
            </div>
          </Card>
        </div>
      </div>

      <Card className="card-pad">
        <h3 className="card-title" style={{ marginBottom: 16 }}>Recent activity</h3>
        {data.recentActivity.length === 0 ? <p className="muted">Nothing yet.</p> : (
          <div className="timeline">
            {data.recentActivity.map((a) => (
              <div className="tl-item" key={a.id}>
                <span className="tl-dot"><Icon name="check" size={14} /></span>
                <div><div className="tl-title">{actionLabel(a.action)}</div><div className="tl-sub">{a.actorName} · {timeAgo(a.createdAt)}</div></div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function ManagerDashboard() {
  const { user } = useAuth();
  const reqs = useGet<{ requests: HiringRequest[] }>('/requests');
  const jobs = useGet<{ jobs: Job[] }>('/jobs?scope=manage');
  const apps = useGet<{ applications: ApplicationRow[] }>('/applications');
  const offers = useGet<{ offers: Offer[] }>('/offers');
  if (reqs.isLoading || jobs.isLoading || apps.isLoading || offers.isLoading) return <Loading />;

  const requests = reqs.data?.requests ?? [];
  const toDecide = (apps.data?.applications ?? []).filter((a) => ['interview', 'selected'].includes(a.stage));
  const myApprovals = (offers.data?.offers ?? []).filter((o) => o.status === 'pending_manager');
  const activeJobs = (jobs.data?.jobs ?? []).filter((j) => j.status === 'active');

  return (
    <div className="section-gap">
      <PageHeader title={`Hello, ${user?.name.split(' ')[0]}`} sub="Your hiring at a glance." actions={<Link className="btn btn-primary btn-md" to="/requests">New hiring request</Link>} />
      <div className="grid cols-4">
        <Stat label="Requests awaiting HR" value={requests.filter((r) => r.status === 'pending_approval').length} icon="file" tone="butter" />
        <Stat label="Open jobs" value={activeJobs.length} icon="globe" tone="sky" />
        <Stat label="Candidates to decide on" value={toDecide.length} icon="users" tone="mint" />
        <Stat label="Offers for your approval" value={myApprovals.length} icon="award" tone="lav" />
      </div>
      <div className="grid cols-2">
        <Card className="card-pad">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Your requests</h3>
          {requests.length === 0 ? <Empty icon="file" title="No requests yet">Raise a hiring request to start a journey.</Empty> : (
            <div className="stack">
              {requests.slice(0, 6).map((r) => (
                <div className="spread" key={r.id}>
                  <div><div className="cell-title">{r.title}</div><div className="cell-sub">{r.headcount} × {r.department}</div></div>
                  <Badge tone={REQUEST_TONE[r.status]}>{REQUEST_LABEL[r.status]}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card className="card-pad">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Needs your decision</h3>
          {toDecide.length === 0 && myApprovals.length === 0 ? <Empty icon="check" title="You are all caught up" /> : (
            <div className="stack">
              {myApprovals.map((o) => (
                <Link key={o.id} to="/offers" className="spread" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <div><div className="cell-title">Offer: {o.candidateName}</div><div className="cell-sub">{o.jobTitle} · {money(o.salary, o.currency)}</div></div>
                  <Badge tone={OFFER_TONE[o.status]}>{OFFER_LABEL[o.status]}</Badge>
                </Link>
              ))}
              {toDecide.map((a) => (
                <Link key={a.id} to={`/pipeline/${a.id}`} className="spread" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <div><div className="cell-title">{a.candidateName}</div><div className="cell-sub">{a.jobTitle}</div></div>
                  <StageBadge stage={a.stage} />
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
