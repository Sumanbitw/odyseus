import { useState } from 'react';
import { Link } from 'react-router-dom';
import { post, useAct, useGet } from '../../api/client';
import type { AdminReferral, RewardStatus } from '../../api/types';
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, ReasonModal, Tabs } from '../../components/ui';
import { Icon, type IconName } from '../../components/Icon';
import { REWARD_LABEL, REWARD_TONE, dateOnly, money } from '../../lib/format';
import { useToast } from '../../components/Toast';

const LIFECYCLE: [RewardStatus, IconName, string][] = [
  ['retention_pending', 'clock', 'Retention pending'], ['eligible', 'check', 'Eligible'], ['approved', 'shield', 'Approved'],
  ['sent_to_payroll', 'wallet', 'Sent to payroll'], ['paid', 'star', 'Paid'],
];

type Filter = 'all' | RewardStatus;

export function ReferralRewards() {
  const toast = useToast();
  const { data, isLoading, error } = useGet<{ referrals: AdminReferral[] }>('/referrals');
  const [filter, setFilter] = useState<Filter>('eligible');
  const [paying, setPaying] = useState<AdminReferral | null>(null);
  const [voiding, setVoiding] = useState<AdminReferral | null>(null);
  const act = useAct((v: { id: string; action: string; reference?: string; reason?: string }) => post(`/referrals/${v.id}/reward`, { action: v.action, reference: v.reference, reason: v.reason }),
    () => { setPaying(null); setVoiding(null); toast('Reward updated'); });

  const all = data?.referrals ?? [];
  const count = (f: Filter) => (f === 'all' ? all.length : all.filter((r) => r.rewardStatus === f).length);
  const rows = filter === 'all' ? all : all.filter((r) => r.rewardStatus === filter);

  return (
    <div className="section-gap">
      <PageHeader title="Referral rewards" sub="Paid exactly once. Every payout is approved and audited." />
      <Card className="card-pad">
        <div className="life">
          {LIFECYCLE.map(([s, ic, label]) => (
            <div key={s} className={filter === s ? 'cur' : count(s) ? 'done' : ''}>
              <i><Icon name={ic} size={18} /></i>{label}<div className="small">{count(s)}</div>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ textAlign: 'center', marginTop: 14 }}>The retention countdown starts on joining. Change the length under Settings.</p>
      </Card>
      <Tabs<Filter> value={filter} onChange={setFilter}
        tabs={[
          { id: 'eligible', label: 'To approve', count: count('eligible') }, { id: 'approved', label: 'Approved', count: count('approved') },
          { id: 'sent_to_payroll', label: 'In payroll', count: count('sent_to_payroll') }, { id: 'retention_pending', label: 'Retention', count: count('retention_pending') },
          { id: 'paid', label: 'Paid', count: count('paid') }, { id: 'all', label: 'All referrals', count: count('all') },
        ]} />
      <Card>
        {isLoading && <Loading />}
        <ErrorNote error={error ?? act.error} />
        {!isLoading && rows.length === 0 && <Empty icon="gift" title="Nothing here">Rewards appear after a referred candidate joins.</Empty>}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Referrer</th><th>Candidate</th><th>Status</th><th>Reward</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="cell-title">{r.referrerName}</td>
                    <td>{r.applicationId ? <Link to={`/pipeline/${r.applicationId}`}>{r.candidateName}</Link> : r.candidateName}<div className="cell-sub">{r.jobTitle}{r.applicationStage ? ` · ${r.applicationStage.replace('_', ' ')}` : ''}</div></td>
                    <td>
                      {r.status === 'duplicate' ? <Badge tone="gray">Duplicate · no credit</Badge> : <Badge tone={REWARD_TONE[r.rewardStatus]}>{REWARD_LABEL[r.rewardStatus]}</Badge>}
                      {r.rewardStatus === 'retention_pending' && <div className="cell-sub">{r.retentionDaysLeft} days left · ends {dateOnly(r.retentionEndsAt)}</div>}
                      {r.payoutReference && <div className="cell-sub">Ref {r.payoutReference}</div>}
                    </td>
                    <td>{money(r.rewardAmount)}</td>
                    <td className="right nowrap">
                      {r.rewardStatus === 'eligible' && <Button size="sm" busy={act.isPending} onClick={() => act.mutate({ id: r.id, action: 'approve' })}>Approve</Button>}
                      {r.rewardStatus === 'approved' && <Button size="sm" busy={act.isPending} onClick={() => act.mutate({ id: r.id, action: 'send_to_payroll' })}>Send to payroll</Button>}
                      {r.rewardStatus === 'sent_to_payroll' && <Button size="sm" onClick={() => setPaying(r)}>Mark paid</Button>}
                      {['retention_pending', 'eligible', 'approved'].includes(r.rewardStatus) && <Button size="sm" variant="ghost" onClick={() => setVoiding(r)}>Void</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {paying && (
        <Modal title={`Mark ${money(paying.rewardAmount)} as paid`} onClose={() => setPaying(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); act.mutate({ id: paying.id, action: 'mark_paid', reference: String(new FormData(e.currentTarget).get('reference')) }); }}>
            <p>{paying.referrerName} for referring {paying.candidateName}. A reward can be paid only once.</p>
            <Field label="Payroll reference"><input name="reference" required autoFocus /></Field>
            <ErrorNote error={act.error} />
            <div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setPaying(null)}>Cancel</Button><Button type="submit" busy={act.isPending}>Confirm payment</Button></div>
          </form>
        </Modal>
      )}
      {voiding && (
        <ReasonModal title="Void reward" label="Reason" confirmLabel="Void reward" danger busy={act.isPending} error={act.error}
          onConfirm={(reason) => act.mutate({ id: voiding.id, action: 'void', reason })} onClose={() => setVoiding(null)} />
      )}
    </div>
  );
}
