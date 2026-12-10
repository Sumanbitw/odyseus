import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { del, post, useAct, useGet } from '../../api/client';
import type { ApplicationRow } from '../../api/types';
import { useToast } from '../../components/Toast';
import { Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, StageBadge } from '../../components/ui';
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

interface PoolRow { id: string; name: string; description: string; ownerName: string; memberCount: number; lastContactAt: string | null }
interface PoolMember { id: string; name: string; email: string; headline: string | null }

export function TalentPools() {
  const { user } = useAuth();
  const hr = user?.role === 'hr_admin';
  const toast = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useGet<{ pools: PoolRow[] }>('/pools');
  const detail = useGet<{ pool: PoolRow; members: PoolMember[] }>(openId ? `/pools/${openId}` : null);
  const people = useGet<{ applications: ApplicationRow[] }>(hr ? '/applications' : null);
  const create = useAct((b: { name: string; description: string }) => post('/pools', b), () => { toast('Pool created'); setCreating(false); });
  const add = useAct((candidateId: string) => post(`/pools/${openId}/members`, { candidateId }), () => toast('Added to the pool'));
  const remove = useAct((candidateId: string) => del(`/pools/${openId}/members/${candidateId}`), () => toast('Removed'));
  const contact = useAct(() => post(`/pools/${openId}/contact`), () => toast('Contact logged'));
  const options = [...new Map((people.data?.applications ?? []).map((a) => [a.candidateId, a])).values()];
  const memberIds = new Set((detail.data?.members ?? []).map((m) => m.id));

  return (
    <div>
      <ModuleTabs label="Candidates" tabs={CANDIDATE_TABS} />
      <PageHeader
        title="Talent pools"
        sub="Keep good people within reach. When a role opens, start with people you already know."
        actions={hr ? <Button icon="plus" onClick={() => setCreating(true)}>New pool</Button> : undefined}
      />
      <ErrorNote error={list.error || detail.error} />
      {list.isLoading && <Loading />}
      <div className="grid cols-2">
        {(list.data?.pools ?? []).map((p) => (
          <button key={p.id} className="card card-pad" style={{ textAlign: 'left', border: 0, cursor: 'pointer', width: '100%' }} onClick={() => setOpenId(p.id)}>
            <div className="card-title">{p.name}</div>
            <div className="card-sub">{p.description}</div>
            <div className="small muted" style={{ marginTop: 8 }}>{p.memberCount} people · {p.ownerName}</div>
          </button>
        ))}
      </div>
      {list.data && list.data.pools.length === 0 && <Card><Empty icon="users" title="No pools yet">Create a pool when you want to keep a group of people warm.</Empty></Card>}
      {openId && detail.data && (
        <Card style={{ marginTop: 16 }}>
          <div className="card-head">
            <div><div className="card-title">{detail.data.pool.name}</div><div className="card-sub">{detail.data.pool.description}</div></div>
            <div className="row">
              {hr && <Button size="sm" variant="secondary" onClick={() => contact.mutate()}>Log a contact</Button>}
              <Button size="sm" variant="ghost" onClick={() => setOpenId(null)}>Close</Button>
            </div>
          </div>
          {detail.data.members.map((m) => (
            <div key={m.id} className="list-item">
              <span className="grow"><b style={{ display: 'block' }}>{m.name}</b><span className="small muted">{m.headline || m.email}</span></span>
              {hr && <Button size="sm" variant="ghost" onClick={() => remove.mutate(m.id)}>Remove</Button>}
            </div>
          ))}
          {detail.data.members.length === 0 && <Empty icon="users" title="This pool is empty" />}
          {hr && (
            <form className="card-pad row" onSubmit={(e) => { e.preventDefault(); const id = String(new FormData(e.currentTarget).get('candidateId') || ''); if (id) add.mutate(id); }}>
              <select name="candidateId" aria-label="Add a person" style={{ maxWidth: 360 }}>
                <option value="">Add someone from the pipeline…</option>
                {options.filter((a) => !memberIds.has(a.candidateId)).map((a) => <option key={a.candidateId} value={a.candidateId}>{a.candidateName}</option>)}
              </select>
              <Button type="submit" size="sm" busy={add.isPending}>Add</Button>
            </form>
          )}
        </Card>
      )}
      {creating && (
        <Modal title="New talent pool" onClose={() => setCreating(false)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); create.mutate({ name: String(f.get('name') || ''), description: String(f.get('description') || '') }); }}>
            <Field label="Pool name"><input name="name" required minLength={2} /></Field>
            <Field label="What is it for?"><textarea name="description" rows={3} required minLength={2} /></Field>
            <ErrorNote error={create.error} />
            <div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button><Button type="submit" busy={create.isPending}>Create pool</Button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
