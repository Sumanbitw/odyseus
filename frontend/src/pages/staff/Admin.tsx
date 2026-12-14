import { useState } from 'react';
import { patch, post, useAct, useGet } from '../../api/client';
import type { AuditEntry, Role, Settings } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { SETTINGS_TABS, ModuleTabs } from '../../components/ModuleTabs';
import { Avatar, Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Tabs } from '../../components/ui';
import { ROLE_LABEL, actionLabel, dateTime } from '../../lib/format';
import { useToast } from '../../components/Toast';

interface Member { id: string; name: string; email: string; role: Role; department: string | null; active: boolean; createdAt: string }

export function Team() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<'staff' | 'candidate'>('staff');
  const [adding, setAdding] = useState(false);
  const { data, isLoading, error } = useGet<{ users: Member[] }>('/users');
  const update = useAct((v: { id: string; body: Record<string, unknown> }) => patch(`/users/${v.id}`, v.body), () => toast('Saved'));
  const rows = (data?.users ?? []).filter((u) => (tab === 'candidate' ? u.role === 'candidate' : u.role !== 'candidate'));

  return (
    <div className="section-gap">
      <PageHeader title="Team" sub="Everyone sees exactly what they need, and nothing more." actions={<Button icon="plus" onClick={() => setAdding(true)}>Add team member</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'staff', label: 'Staff' }, { id: 'candidate', label: 'Candidates' }]} />
      <Card>
        {isLoading && <Loading />}
        <ErrorNote error={error ?? update.error} />
        {!isLoading && rows.length === 0 && <Empty icon="users" title="No one here yet" />}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Person</th><th>Role</th><th>Department</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td><div className="row"><Avatar name={u.name} /><div><div className="cell-title">{u.name}</div><div className="cell-sub">{u.email}</div></div></div></td>
                    <td>
                      {u.role === 'candidate' || u.id === user?.id ? <Badge tone="sky">{ROLE_LABEL[u.role]}</Badge> : (
                        <select value={u.role} style={{ width: 150 }} onChange={(e) => update.mutate({ id: u.id, body: { role: e.target.value } })} aria-label={`Role for ${u.name}`}>
                          <option value="hr_admin">HR Admin</option><option value="manager">Manager</option><option value="employee">Employee</option>
                        </select>
                      )}
                    </td>
                    <td>{u.department ?? '–'}</td>
                    <td>
                      {u.role !== 'candidate' && u.id !== user?.id
                        ? <Button size="sm" variant={u.active ? 'ghost' : 'secondary'} onClick={() => update.mutate({ id: u.id, body: { active: !u.active } })}>{u.active ? 'Deactivate' : 'Reactivate'}</Button>
                        : <Badge tone={u.active ? 'mint' : 'gray'}>{u.active ? 'Active' : 'Inactive'}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {adding && <AddMember onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddMember({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const add = useAct((b: Record<string, unknown>) => post('/users', b), () => { toast('Team member added'); onClose(); });
  return (
    <Modal title="Add team member" onClose={onClose}>
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        add.mutate({ name: String(f.get('name')), email: String(f.get('email')), password: String(f.get('password')), role: String(f.get('role')), department: String(f.get('department')) || undefined });
      }}>
        <Field label="Full name"><input name="name" required /></Field>
        <Field label="Work email"><input name="email" type="email" required /></Field>
        <div className="form-row">
          <Field label="Role"><select name="role" defaultValue="employee"><option value="employee">Employee</option><option value="manager">Manager</option><option value="hr_admin">HR Admin</option></select></Field>
          <Field label="Department"><input name="department" /></Field>
        </div>
        <Field label="Temporary password" hint="At least 8 characters. Share it securely."><input name="password" type="password" minLength={8} required autoComplete="new-password" /></Field>
        <ErrorNote error={add.error} />
        <div className="modal-actions"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={add.isPending}>Add</Button></div>
      </form>
    </Modal>
  );
}

export function SettingsPage() {
  const toast = useToast();
  const { data, isLoading } = useGet<{ settings: Settings }>('/settings');
  const save = useAct((b: Partial<Settings>) => patch('/settings', b), () => toast('Settings saved'));
  return (
    <div className="section-gap">
      <ModuleTabs label="Settings" tabs={SETTINGS_TABS} />
      <PageHeader title="Settings" sub="Policies that apply across every hire." />
      {isLoading && <Loading />}
      {data && (
        <Card className="card-pad" style={{ maxWidth: 640 }}>
          <form className="form" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({
              referralRetentionDays: Number(f.get('days')),
              referralRewardAmount: Number(f.get('amount')),
              offerExpiryDays: Number(f.get('expiry')),
              compassEnabled: f.get('compass') === 'on',
            });
          }}>
            <Field label="Referral retention period (days)" hint="The countdown starts when the referred hire joins. Default 90."><input name="days" type="number" min={0} max={730} defaultValue={data.settings.referralRetentionDays} required /></Field>
            <Field label="Referral reward amount (₹)" hint="Indian rupees. Applies to new hires. Existing rewards keep the amount they were created with."><input name="amount" type="number" min={0} defaultValue={data.settings.referralRewardAmount} required /></Field>
            <Field label="Offer validity (days)" hint="Offers expire after this long without a response. Default 7."><input name="expiry" type="number" min={1} max={60} defaultValue={data.settings.offerExpiryDays} required /></Field>
            <label className="row small" style={{ gap: 8 }}>
              <input name="compass" type="checkbox" value="on" defaultChecked={data.settings.compassEnabled !== false} style={{ width: 'auto' }} />
              Ask Compass is available to HR and managers
            </label>
            <ErrorNote error={save.error} />
            <div><Button type="submit" busy={save.isPending}>Save settings</Button></div>
          </form>
        </Card>
      )}
    </div>
  );
}

export function AuditPage() {
  const [type, setType] = useState('');
  const { data, isLoading, error } = useGet<{ entries: AuditEntry[] }>(`/audit?limit=200${type ? `&entityType=${type}` : ''}`);
  return (
    <div className="section-gap">
      <ModuleTabs label="Settings" tabs={SETTINGS_TABS} />
      <PageHeader title="Audit log" sub="A full trail of who did what, and when." actions={
        <select style={{ width: 200 }} value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by record type">
          <option value="">All records</option><option value="hiring_request">Requests</option><option value="job">Jobs</option>
          <option value="application">Candidates</option><option value="referral">Referrals</option><option value="user">Users</option>
        </select>} />
      <Card>
        {isLoading && <Loading />}
        <ErrorNote error={error} />
        {data && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Who</th><th>What</th><th>Record</th><th>Details</th></tr></thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap muted">{dateTime(e.createdAt)}</td>
                    <td>{e.actorName}</td>
                    <td className="cell-title">{actionLabel(e.action)}</td>
                    <td><Badge tone="gray">{e.entityType}</Badge></td>
                    <td className="small muted">{Object.entries(e.details).filter(([, v]) => v != null && typeof v !== 'object').map(([k, v]) => `${k}: ${v}`).join(' · ')}</td>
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
