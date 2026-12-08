import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { post, useAct } from '../api/client';
import type { Offer } from '../api/types';
import { Button, ErrorNote, ReasonModal } from './ui';
import { useToast } from './Toast';

/** Two keys: the hiring manager approves, then a different HR Admin signs off the budget. */
export function OfferActions({ offer, requesterId }: { offer: Offer; requesterId?: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const [returning, setReturning] = useState(false);
  const managerKey = offer.status === 'pending_manager' && !!user && user.id === requesterId;
  const hrKey = offer.status === 'pending_hr' && user?.role === 'hr_admin' && offer.managerApprovedBy !== user.id;
  const canWithdraw = user?.role === 'hr_admin' && ['pending_manager', 'pending_hr', 'sent'].includes(offer.status);

  const decide = useAct(
    (b: { decision: 'approve' | 'reject'; reason?: string }) =>
      post(`/offers/${offer.id}/${managerKey ? 'manager-approval' : 'hr-approval'}`, b),
    (_r) => { setReturning(false); toast(hrKey ? 'Offer approved and sent to the candidate' : 'Approved'); },
  );
  const withdraw = useAct(() => post(`/offers/${offer.id}/withdraw`), () => toast('Offer withdrawn'));

  if (!managerKey && !hrKey && !canWithdraw) return null;
  return (
    <div className="stack">
      <ErrorNote error={decide.error ?? withdraw.error} />
      <div className="row">
        {(managerKey || hrKey) && (
          <>
            <Button size="sm" icon="check" busy={decide.isPending} onClick={() => decide.mutate({ decision: 'approve' })}>
              {hrKey ? 'Approve budget & send' : 'Approve offer'}
            </Button>
            <Button size="sm" variant="danger" onClick={() => setReturning(true)}>Return</Button>
          </>
        )}
        {canWithdraw && <Button size="sm" variant="ghost" onClick={() => confirm('Withdraw this offer?') && withdraw.mutate()}>Withdraw</Button>}
      </div>
      {returning && (
        <ReasonModal
          title="Return offer" label="Reason" confirmLabel="Return offer" danger busy={decide.isPending} error={decide.error}
          onConfirm={(reason) => decide.mutate({ decision: 'reject', reason })} onClose={() => setReturning(false)}
        />
      )}
    </div>
  );
}
