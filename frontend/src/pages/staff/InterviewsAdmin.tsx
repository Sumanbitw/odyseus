import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useGet } from '../../api/client';
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Tabs } from '../../components/ui';
import { INTERVIEW_TABS, ModuleTabs } from '../../components/ModuleTabs';
import { MODE_LABEL, dateTime } from '../../lib/format';

interface Row {
  id: string; applicationId: string; roundName: string; mode: string; scheduledAt: string; durationMin: number;
  location: string | null; status: 'scheduled' | 'completed' | 'cancelled'; candidateName: string; jobTitle: string;
  panelSize: number; submittedCount: number;
}

export function InterviewsAdmin() {
  const [tab, setTab] = useState<'scheduled' | 'completed' | 'cancelled'>('scheduled');
  const { data, isLoading, error } = useGet<{ interviews: Row[] }>(`/interviews?status=${tab}`);
  const rows = data?.interviews ?? [];
  return (
    <div className="section-gap">
      <ModuleTabs label="Interviews" tabs={INTERVIEW_TABS} />
      <PageHeader title="Interviews" sub="Book rounds from a candidate's page. Every interviewer scores independently." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'scheduled', label: 'Upcoming' }, { id: 'completed', label: 'Completed' }, { id: 'cancelled', label: 'Cancelled' }]} />
      <Card>
        {isLoading && <Loading />}
        <ErrorNote error={error} />
        {!isLoading && rows.length === 0 && <Empty icon="video" title="Nothing here">Shortlist a candidate, then schedule their first round.</Empty>}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Candidate</th><th>Round</th><th>Format</th><th>Feedback</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap">{dateTime(r.scheduledAt)}<div className="cell-sub">{r.durationMin} min</div></td>
                    <td><div className="cell-title">{r.candidateName}</div><div className="cell-sub">{r.jobTitle}</div></td>
                    <td>{r.roundName}</td>
                    <td>{MODE_LABEL[r.mode]}</td>
                    <td><Badge tone={r.submittedCount >= r.panelSize ? 'mint' : 'butter'}>{r.submittedCount}/{r.panelSize} scorecards</Badge></td>
                    <td className="right"><Link to={`/pipeline/${r.applicationId}`}>Open →</Link></td>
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
