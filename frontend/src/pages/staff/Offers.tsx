import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useGet } from '../../api/client';
import type { Offer } from '../../api/types';
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Tabs } from '../../components/ui';
import { OfferActions } from '../../components/OfferActions';
import { OFFER_LABEL, OFFER_TONE, dateOnly, dateTime, money } from '../../lib/format';

type Filter = 'todo' | 'sent' | 'closed' | 'all';

export function Offers() {
  const { user } = useAuth();
  const { data, isLoading, error } = useGet<{ offers: Offer[] }>('/offers');
  const [filter, setFilter] = useState<Filter>('todo');
  const all = data?.offers ?? [];
  const mine = (o: Offer) =>
    (o.status === 'pending_manager' && o.requesterId === user?.id) ||
    (o.status === 'pending_hr' && user?.role === 'hr_admin' && o.managerApprovedBy !== user.id);
  const groups: Record<Filter, Offer[]> = {
    todo: all.filter(mine),
    sent: all.filter((o) => ['pending_manager', 'pending_hr', 'sent'].includes(o.status)),
    closed: all.filter((o) => ['accepted', 'declined', 'expired', 'rejected', 'withdrawn'].includes(o.status)),
    all,
  };
  const rows = groups[filter];

  return (
    <div className="section-gap">
      <PageHeader title="Offers" sub="Two keys: the manager approves, then HR Admin signs off the budget." />
      <Tabs<Filter>
        value={filter} onChange={setFilter}
        tabs={[
          { id: 'todo', label: 'Needs my approval', count: groups.todo.length },
          { id: 'sent', label: 'In flight', count: groups.sent.length },
          { id: 'closed', label: 'Closed', count: groups.closed.length },
          { id: 'all', label: 'All', count: all.length },
        ]}
      />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {!isLoading && rows.length === 0 && <Card><Empty icon="award" title="No offers here">Offers start when a selected candidate is moved to the offer stage.</Empty></Card>}
      <div className="stack">
        {rows.map((o) => (
          <Card className="card-pad" key={o.id}>
            <div className="spread">
              <div>
                <Link to={`/pipeline/${o.applicationId}`} className="cell-title" style={{ fontSize: 17 }}>{o.candidateName}</Link>
                <div className="cell-sub">{o.jobTitle} · manager {o.managerName}</div>
              </div>
              <Badge tone={OFFER_TONE[o.status]}>{OFFER_LABEL[o.status]}</Badge>
            </div>
            <div className="row" style={{ gap: 28, margin: '14px 0', alignItems: 'flex-start' }}>
              <div><div className="stat-value" style={{ fontSize: 22 }}>{money(o.salary, o.currency)}</div><div className="stat-label">
                {o.salaryMax != null ? `Range up to ${money(o.salaryMax, o.currency)}` : 'Annual'}</div></div>
              <div><b>{dateOnly(o.joiningDate)}</b><div className="stat-label">Joining</div></div>
              <div><b>{o.managerApprovedByName ?? '–'}</b><div className="stat-label">Key 1 · manager</div></div>
              <div><b>{o.hrApprovedByName ?? '–'}</b><div className="stat-label">Key 2 · HR Admin</div></div>
              {o.expiresAt && o.status === 'sent' && <div><b>{dateTime(o.expiresAt)}</b><div className="stat-label">Expires</div></div>}
            </div>
            {o.exceptionReason && <p className="small muted">Exception: {o.exceptionReason}</p>}
            {o.rejectedReason && <p className="small muted">Returned: {o.rejectedReason}</p>}
            <OfferActions offer={o} requesterId={o.requesterId} />
          </Card>
        ))}
      </div>
    </div>
  );
}
