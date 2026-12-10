import { Link } from 'react-router-dom';
import { useGet } from '../../api/client';
import type { ApplicationRow } from '../../api/types';
import { Card, Empty, ErrorNote, Loading, PageHeader, StageBadge } from '../../components/ui';
import { timeAgo } from '../../lib/format';

export function Onboarding() {
  const { data, isLoading, error } = useGet<{ applications: ApplicationRow[] }>('/applications');
  if (isLoading) return <Loading />;
  const rows = (data?.applications ?? []).filter((a) => a.stage === 'accepted' || a.stage === 'pre_boarding' || a.stage === 'joined');
  const open = rows.filter((a) => a.stage !== 'joined');
  const done = rows.filter((a) => a.stage === 'joined');
  return (
    <div>
      <PageHeader title="Onboarding" sub="People who have accepted, and the steps before their first day. Confirm joining from the candidate page." />
      <ErrorNote error={error} />
      <Card>
        {open.length === 0 && done.length === 0 && <Empty icon="flag" title="No one is joining yet">Accepted offers appear here for pre-boarding.</Empty>}
        {open.map((a) => (
          <Link key={a.id} className="list-item" to={`/pipeline/${a.id}`}>
            <span className="grow"><b style={{ display: 'block' }}>{a.candidateName}</b><span className="small muted">{a.jobTitle} · {a.department}</span></span>
            <StageBadge stage={a.stage} />
            <span className="small muted">{timeAgo(a.stageChangedAt)}</span>
          </Link>
        ))}
      </Card>
      {done.length > 0 && (
        <Card style={{ marginTop: 16 }}>
          <div className="card-head"><div className="card-title">Joined</div></div>
          {done.slice(0, 12).map((a) => (
            <Link key={a.id} className="list-item" to={`/pipeline/${a.id}`}>
              <span className="grow"><b>{a.candidateName}</b><span className="small muted"> · {a.jobTitle}</span></span>
              <StageBadge stage={a.stage} />
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
