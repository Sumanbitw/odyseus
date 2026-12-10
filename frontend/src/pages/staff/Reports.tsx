import { useGet } from '../../api/client';
import type { Overview, Stage } from '../../api/types';
import { Card, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { SOURCE_LABEL, STAGE_LABEL, actionLabel, money, timeAgo } from '../../lib/format';

export function Reports() {
  const { data, isLoading, error } = useGet<Overview>('/reports/overview');
  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorNote error={error} />;
  const top = Math.max(1, data.funnel[0]?.count ?? 1);
  return (
    <div className="section-gap">
      <PageHeader title="Reports" sub="Live counts from the same records as the lists. Nothing here is a separate spreadsheet." />
      <div className="g-kpi" style={{ marginBottom: 8 }}>
        <div className="kpi"><span className="k-label">Avg. days to hire</span><span className="k-value">{data.avgDaysToHire || '–'}</span><span className="k-foot">Apply to joined</span></div>
        <div className="kpi"><span className="k-label">Offer acceptance</span><span className="k-value">{data.offerAcceptanceRate == null ? '–' : `${data.offerAcceptanceRate}%`}</span></div>
        <div className="kpi"><span className="k-label">Referral hires</span><span className="k-value">{data.referrals.hires}</span><span className="k-foot">{data.referrals.total} referrals</span></div>
        <div className="kpi"><span className="k-label">Rewards paid</span><span className="k-value">{money(data.referrals.paid)}</span><span className="k-foot">{money(data.referrals.pending)} pending</span></div>
      </div>
      <div className="split">
        <Card className="card-pad">
          <h3 className="card-title" style={{ marginBottom: 16 }}>Hiring funnel</h3>
          <div className="funnel">
            {data.funnel.map((f) => (
              <div className="funnel-row" key={f.stage}>
                <span>{STAGE_LABEL[f.stage as Stage] ?? f.stage}</span>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(f.count / top) * 100}%` }} /></div>
                <b className="right">{f.count}</b>
              </div>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 14 }}>{data.rejected} rejected · {data.withdrawn} withdrawn</p>
        </Card>
        <Card className="card-pad">
          <h3 className="card-title" style={{ marginBottom: 16 }}>Sources</h3>
          <div className="funnel">
            {data.sources.map((s) => (
              <div className="funnel-row" key={s.source}>
                <span>{SOURCE_LABEL[s.source] ?? s.source}</span>
                <div className="bar-track"><div className="bar-fill lav" style={{ width: `${(s.applications / Math.max(1, ...data.sources.map((x) => x.applications))) * 100}%` }} /></div>
                <span className="small muted right">{s.hires} hired</span>
              </div>
            ))}
          </div>
        </Card>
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
