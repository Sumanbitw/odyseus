import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGet } from '../../api/client';
import type { ApplicationRow, Job, Stage } from '../../api/types';
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, StageBadge, Tabs } from '../../components/ui';
import { CANDIDATE_TABS, ModuleTabs } from '../../components/ModuleTabs';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/Icon';
import { SOURCE_LABEL, timeAgo } from '../../lib/format';

const COLUMNS: { id: string; label: string; stages: Stage[] }[] = [
  { id: 'applied', label: 'Applied', stages: ['applied'] },
  { id: 'screening', label: 'Screening', stages: ['screening'] },
  { id: 'shortlisted', label: 'Shortlisted', stages: ['shortlisted'] },
  { id: 'interview', label: 'Interview', stages: ['interview'] },
  { id: 'selected', label: 'Selected', stages: ['selected'] },
  { id: 'offered', label: 'Offered', stages: ['offered'] },
  { id: 'accepted', label: 'Joining', stages: ['accepted', 'pre_boarding'] },
  { id: 'joined', label: 'Joined', stages: ['joined'] },
];

export function Pipeline() {
  const nav = useNavigate();
  const { user } = useAuth();
  const [view, setView] = useState<'board' | 'list'>('board');
  const [jobId, setJobId] = useState('');
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState(false);
  const jobs = useGet<{ jobs: Job[] }>('/jobs?scope=manage');
  const params = new URLSearchParams();
  if (jobId) params.set('jobId', jobId);
  if (q) params.set('q', q);
  const { data, isLoading, error } = useGet<{ applications: ApplicationRow[] }>(`/applications?${params}`);

  const { open, done } = useMemo(() => {
    const apps = data?.applications ?? [];
    return {
      open: apps.filter((a) => a.stage !== 'rejected' && a.stage !== 'withdrawn'),
      done: apps.filter((a) => a.stage === 'rejected' || a.stage === 'withdrawn'),
    };
  }, [data]);

  const card = (a: ApplicationRow) => (
    <button key={a.id} className="pcard" onClick={() => nav(`/pipeline/${a.id}`)}>
      <b>{a.candidateName}</b>
      <span className="small muted">{a.jobTitle}</span>
      <span className="row" style={{ gap: 6 }}>
        <Badge tone={a.source === 'referral' ? 'lav' : a.source === 'sourced' ? 'peach' : 'gray'}>{SOURCE_LABEL[a.source]}</Badge>
        {a.interviewCount > 0 && <Badge tone="sky"><Icon name="video" size={12} />{a.interviewCount}</Badge>}
      </span>
      <span className="small muted">{timeAgo(a.stageChangedAt)}</span>
    </button>
  );

  return (
    <div className="section-gap">
      <ModuleTabs label="Candidates" tabs={user?.role === 'hr_admin' ? CANDIDATE_TABS : CANDIDATE_TABS.filter((t) => t.to !== '/pools')} />
      <PageHeader title="Pipeline board" sub="One pipeline, every source. Move across the journey from applied to joined." />
      <div className="row">
        <Tabs<'board' | 'list'> value={view} onChange={setView} tabs={[{ id: 'board', label: 'Board' }, { id: 'list', label: 'List' }]} />
        <select style={{ width: 240 }} value={jobId} onChange={(e) => setJobId(e.target.value)} aria-label="Filter by job">
          <option value="">All jobs</option>
          {jobs.data?.jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
        </select>
        <input style={{ width: 240 }} placeholder="Search candidates" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search candidates" />
        <label className="row small" style={{ gap: 6 }}><input type="checkbox" style={{ width: 'auto' }} checked={closed} onChange={(e) => setClosed(e.target.checked)} /> Show rejected &amp; withdrawn ({done.length})</label>
      </div>
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {!isLoading && open.length === 0 && done.length === 0 && <Card><Empty icon="inbox" title="No candidates yet">Applications, referrals and sourced résumés appear here.</Empty></Card>}

      {view === 'board' && open.length + done.length > 0 && (
        <div className="board">
          {COLUMNS.map((c) => {
            const list = open.filter((a) => c.stages.includes(a.stage));
            return (
              <div className="col" key={c.id}>
                <div className="col-head">{c.label}<span>{list.length}</span></div>
                {list.map(card)}
              </div>
            );
          })}
        </div>
      )}

      {(view === 'list' || closed) && (open.length + done.length > 0) && (
        <Card>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Candidate</th><th>Job</th><th>Source</th><th>Stage</th><th>Updated</th></tr></thead>
              <tbody>
                {[...(view === 'list' ? open : []), ...(closed ? done : [])].map((a) => (
                  <tr key={a.id} className="click" onClick={() => nav(`/pipeline/${a.id}`)}>
                    <td><div className="cell-title">{a.candidateName}</div><div className="cell-sub">{a.candidateEmail}</div></td>
                    <td>{a.jobTitle}</td>
                    <td>{SOURCE_LABEL[a.source]}{a.referrerName ? <div className="cell-sub">by {a.referrerName}</div> : null}</td>
                    <td><StageBadge stage={a.stage} />{a.rejectionReason && <div className="cell-sub">{a.rejectionReason}</div>}</td>
                    <td className="muted nowrap">{timeAgo(a.stageChangedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
