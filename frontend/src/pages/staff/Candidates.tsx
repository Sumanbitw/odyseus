import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useGet } from '../../api/client';
import type { ApplicationRow } from '../../api/types';
import { Card, Empty, ErrorNote, Loading, PageHeader, StageBadge } from '../../components/ui';
import { CANDIDATE_TABS, ModuleTabs } from '../../components/ModuleTabs';
import { SOURCE_LABEL, timeAgo } from '../../lib/format';

export function Candidates() {
  const nav = useNavigate();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const { data, isLoading, error } = useGet<{ applications: ApplicationRow[] }>('/applications');
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (data?.applications ?? []).filter((a) => !query || `${a.candidateName} ${a.jobTitle} ${a.candidateEmail}`.toLowerCase().includes(query));
  }, [data, q]);
  const tabs = user?.role === 'hr_admin' ? CANDIDATE_TABS : CANDIDATE_TABS.filter((t) => t.to !== '/pools');

  return (
    <div>
      <ModuleTabs label="Candidates" tabs={tabs} />
      <PageHeader
        title="All candidates"
        sub="Everyone in the pipeline, from every source. Open a person to see interviews, feedback and the offer."
        actions={<input style={{ width: 240 }} placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search candidates" />}
      />
      <Card>
        {isLoading && <Loading />}
        <ErrorNote error={error} />
        {!isLoading && rows.length === 0 && <Empty icon="users" title="No candidates yet">Applications, referrals and sourced résumés appear here.</Empty>}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Person</th><th>Role</th><th>Source</th><th>Stage</th><th>Updated</th></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className="click" onClick={() => nav(`/pipeline/${a.id}`)}>
                    <td><div className="cell-title">{a.candidateName}</div><div className="cell-sub">{a.candidateEmail}</div></td>
                    <td>{a.jobTitle}<div className="cell-sub">{a.department}</div></td>
                    <td>{SOURCE_LABEL[a.source]}{a.referrerName ? <div className="cell-sub">via {a.referrerName}</div> : null}</td>
                    <td><StageBadge stage={a.stage} /></td>
                    <td className="muted nowrap">{timeAgo(a.stageChangedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function TalentPools() {
  const nav = useNavigate();
  const { data, isLoading, error } = useGet<{ applications: ApplicationRow[] }>('/applications');
  const groups = useMemo(() => {
    const map = new Map<string, ApplicationRow[]>();
    (data?.applications ?? []).forEach((a) => {
      const key = a.department || 'Other';
      map.set(key, [...(map.get(key) ?? []), a]);
    });
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [data]);
  return (
    <div>
      <ModuleTabs label="Candidates" tabs={CANDIDATE_TABS} />
      <PageHeader title="Talent pools" sub="People grouped by the department they applied to, so you can look them up when a similar role opens." />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      <div className="grid cols-2">
        {groups.map(([dept, people]) => (
          <Card key={dept}>
            <div className="card-head"><div><div className="card-title">{dept}</div><div className="card-sub">{people.length} in this pool</div></div></div>
            {people.slice(0, 6).map((a) => (
              <button key={a.id} className="list-item" onClick={() => nav(`/pipeline/${a.id}`)}>
                <span className="grow"><b style={{ display: 'block' }}>{a.candidateName}</b><span className="small muted">{a.jobTitle}</span></span>
                <StageBadge stage={a.stage} />
              </button>
            ))}
          </Card>
        ))}
      </div>
      {!isLoading && groups.length === 0 && <Card><Empty icon="users" title="Pools fill up as people apply" /></Card>}
    </div>
  );
}
