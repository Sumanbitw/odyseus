import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { post, useAct, useGet } from '../../api/client';
import type { HiringRequest, Offer } from '../../api/types';
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, ReasonModal } from '../../components/ui';
import { OfferActions } from '../../components/OfferActions';
import { OFFER_LABEL, OFFER_TONE, REQUEST_LABEL, REQUEST_TONE, money } from '../../lib/format';
import { useToast } from '../../components/Toast';

export function Approvals() {
  const { user } = useAuth();
  const hr = user?.role === 'hr_admin';
  const toast = useToast();
  const reqs = useGet<{ requests: HiringRequest[] }>('/requests');
  const offers = useGet<{ offers: Offer[] }>('/offers');
  const [decide, setDecide] = useState<{ id: string; action: 'approve' | 'reject' | 'send_back' } | null>(null);
  const act = useAct(
    (reason: string) => post(`/requests/${decide!.id}/decision`, { decision: decide!.action, ...(reason ? { reason } : {}) }),
    () => { toast('Decision saved'); setDecide(null); },
  );

  if (reqs.isLoading || offers.isLoading) return <Loading />;
  const pendingReqs = hr ? (reqs.data?.requests ?? []).filter((r) => r.status === 'pending_approval') : [];
  const pendingOffers = (offers.data?.offers ?? []).filter((o) =>
    (o.status === 'pending_manager' && o.requesterId === user?.id) ||
    (o.status === 'pending_hr' && hr && o.managerApprovedBy !== user?.id),
  );

  return (
    <div className="section-gap">
      <PageHeader title={hr ? 'Approvals' : 'Offer approvals'} sub="Requests and offers that are waiting for you. Each decision is recorded." />
      <ErrorNote error={reqs.error || offers.error || act.error} />
      {hr && <Card>
        <div className="card-head"><div className="card-title">Hiring requests</div><Badge tone="butter">{pendingReqs.length}</Badge></div>
        {pendingReqs.length === 0 && <Empty icon="file" title="No requests waiting" />}
        {pendingReqs.map((r) => (
          <div key={r.id} className="list-item">
            <div className="grow">
              <b>{r.title}</b>
              <div className="small muted">{r.requesterName} · {r.department} · {r.headcount} seat{r.headcount === 1 ? '' : 's'} · {money(r.budget, r.currency)}</div>
            </div>
            <Badge tone={REQUEST_TONE[r.status]}>{REQUEST_LABEL[r.status]}</Badge>
            <Button size="sm" onClick={() => setDecide({ id: r.id, action: 'approve' })}>Approve</Button>
            <Button size="sm" variant="secondary" onClick={() => setDecide({ id: r.id, action: 'send_back' })}>Send back</Button>
            <Button size="sm" variant="danger" onClick={() => setDecide({ id: r.id, action: 'reject' })}>Reject</Button>
          </div>
        ))}
      </Card>}
      <Card>
        <div className="card-head"><div className="card-title">Offers</div><Badge tone="lav">{pendingOffers.length}</Badge></div>
        {pendingOffers.length === 0 && <Empty icon="award" title="No offers waiting for you" />}
        {pendingOffers.map((o) => (
          <div key={o.id} className="list-item">
            <div className="grow">
              <b>{o.candidateName}</b>
              <div className="small muted">{o.jobTitle} · {money(o.salary, o.currency)}</div>
            </div>
            <Badge tone={OFFER_TONE[o.status]}>{OFFER_LABEL[o.status]}</Badge>
            <OfferActions offer={o} requesterId={o.requesterId} />
          </div>
        ))}
      </Card>
      {decide && (
        <ReasonModal
          title={decide.action === 'approve' ? 'Approve request' : decide.action === 'send_back' ? 'Send back' : 'Reject request'}
          label="Reason"
          confirmLabel={decide.action === 'approve' ? 'Approve' : decide.action === 'send_back' ? 'Send back' : 'Reject'}
          danger={decide.action === 'reject'}
          required={decide.action !== 'approve'}
          busy={act.isPending}
          error={act.error}
          onClose={() => setDecide(null)}
          onConfirm={(reason) => act.mutate(reason)}
        />
      )}
    </div>
  );
}
