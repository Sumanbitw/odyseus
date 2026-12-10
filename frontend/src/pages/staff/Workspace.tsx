import { useState, type ReactNode } from 'react';
import { del, patch, post, useAct, useGet } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader } from '../../components/ui';
import { SETTINGS_TABS, ModuleTabs } from '../../components/ModuleTabs';
import { dateTime, money, timeAgo } from '../../lib/format';

const TRIGGERS = [
  'Application received', 'Referral received', 'Hiring request submitted', 'Candidate shortlisted',
  'Interview completed', 'Offer released', 'Offer accepted', 'Joining verified', 'All vacancies filled',
];
const CONDITIONS = [
  'Always', 'Feedback not submitted in 24 hours', 'No decision in 3 working days',
  '2 days before expiry with no response', 'Candidate came through a referral',
  'Time in step is over the target',
];
const ACTIONS = [
  'Send “Application received” to the candidate', 'Remind the interviewer', 'Remind the approver',
  'Remind the candidate', 'Tell HR Admin',
  'Create the pre-boarding checklist and send the welcome note',
  'Start the retention countdown for the reward',
  'Close the job to new applications and tell HR Admin',
];

interface Template {
  id: string; key: string; groupName: string; name: string; subject: string; body: string; active: boolean; version: number;
}
interface Outbound {
  id: string; toName: string; toEmail: string; subject: string; status: 'delivered' | 'opened' | 'failed';
  templateName: string | null; error: string | null; tries: number; sentAt: string;
}
interface Automation {
  id: string; name: string; trigger: string; condition: string; action: string; escalate: string;
  enabled: boolean; runs: number; lastRunAt: string | null;
}
interface Integration {
  id: string; slug: string; name: string; category: string; status: 'available' | 'connected' | 'needs_attention';
  note: string; lastSyncAt: string | null;
}
interface PlanRow {
  id: string; department: string; fiscalYear: number; plannedHeadcount: number; occupied: number;
  budget: number; notes: string; openSeats: number; committedBudget: number;
}
interface CompassMsg { id: string; role: 'user' | 'assistant'; content: string; sources: string[]; createdAt: string }

function SettingsFrame({ title, sub, children, actions }: { title: string; sub: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div>
      <ModuleTabs label="Settings" tabs={SETTINGS_TABS} />
      <PageHeader title={title} sub={sub} actions={actions} />
      {children}
    </div>
  );
}

export function Templates() {
  const toast = useToast();
  const { data, isLoading, error } = useGet<{ templates: Template[] }>('/templates');
  const log = useGet<{ messages: Outbound[] }>('/messages');
  const [edit, setEdit] = useState<Template | null>(null);
  const save = useAct((b: { id: string; subject: string; body: string; active: boolean }) =>
    patch(`/templates/${b.id}`, { subject: b.subject, body: b.body, active: b.active }), () => { toast('Template saved'); setEdit(null); });
  const retry = useAct((id: string) => post(`/messages/${id}/retry`), () => toast('Marked as delivered'));
  const groups = [...new Set((data?.templates ?? []).map((t) => t.groupName))];

  return (
    <SettingsFrame title="Email templates" sub="The notes Odyssey sends. Placeholders such as {{candidate_name}} are filled in when a message goes out.">
      {isLoading && <Loading />}
      <ErrorNote error={error || log.error} />
      {groups.map((g) => (
        <Card key={g} style={{ marginBottom: 16 }}>
          <div className="card-head"><div className="card-title">{g}</div></div>
          {(data?.templates ?? []).filter((t) => t.groupName === g).map((t) => (
            <button key={t.id} className="list-item" onClick={() => setEdit(t)}>
              <span className="grow"><b style={{ display: 'block' }}>{t.name}</b><span className="small muted">{t.subject}</span></span>
              <Badge tone={t.active ? 'mint' : 'gray'}>{t.active ? `v${t.version}` : 'Off'}</Badge>
            </button>
          ))}
        </Card>
      ))}
      <Card>
        <div className="card-head"><div><div className="card-title">Recent messages</div><div className="card-sub">A record of what was sent. Retry only marks a failed note as delivered.</div></div></div>
        {(log.data?.messages ?? []).map((m) => (
          <div key={m.id} className="list-item">
            <span className="grow">
              <b style={{ display: 'block' }}>{m.toName}</b>
              <span className="small muted">{m.subject} · {timeAgo(m.sentAt)}{m.error ? ` · ${m.error}` : ''}</span>
            </span>
            <Badge tone={m.status === 'failed' ? 'rose' : 'mint'}>{m.status}</Badge>
            {m.status === 'failed' && <Button size="sm" variant="secondary" busy={retry.isPending} onClick={() => retry.mutate(m.id)}>Retry</Button>}
          </div>
        ))}
        {log.data && log.data.messages.length === 0 && <Empty icon="mail" title="No messages yet" />}
      </Card>
      {edit && (
        <Modal title={edit.name} onClose={() => setEdit(null)} wide>
          <form className="form" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({ id: edit.id, subject: String(f.get('subject') || ''), body: String(f.get('body') || ''), active: f.get('active') === 'on' });
          }}>
            <Field label="Subject"><input name="subject" defaultValue={edit.subject} required /></Field>
            <Field label="Body"><textarea name="body" rows={10} defaultValue={edit.body} required /></Field>
            <label className="row small" style={{ gap: 8 }}>
              <input name="active" type="checkbox" value="on" defaultChecked={edit.active} style={{ width: 'auto' }} /> Template is active
            </label>
            <ErrorNote error={save.error} />
            <div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button type="submit" busy={save.isPending}>Save</Button></div>
          </form>
        </Modal>
      )}
    </SettingsFrame>
  );
}

export function Automations() {
  const toast = useToast();
  const { data, isLoading, error } = useGet<{ automations: Automation[] }>('/automations');
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<{ name: string; matches: string[]; note: string } | null>(null);
  const create = useAct((b: Record<string, string>) => post('/automations', b), () => { toast('Automation saved, switched off'); setCreating(false); });
  const toggle = useAct((id: string) => post(`/automations/${id}/toggle`), () => toast('Updated'));
  const test = useAct(async (a: Automation) => {
    const res = await post<{ matches: string[]; note: string }>(`/automations/${a.id}/test`);
    setPreview({ name: a.name, ...res });
  });

  return (
    <SettingsFrame
      title="Automations"
      sub="Rules that remind people or send a template. A test only shows who would match. It does not send anything."
      actions={<Button icon="plus" onClick={() => setCreating(true)}>New automation</Button>}
    >
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      <Card>
        {(data?.automations ?? []).map((a) => (
          <div key={a.id} className="list-item">
            <span className="grow">
              <b style={{ display: 'block' }}>{a.name}</b>
              <span className="small muted">When {a.trigger.toLowerCase()} · {a.condition} · {a.runs} runs{a.lastRunAt ? ` · last ${timeAgo(a.lastRunAt)}` : ''}</span>
            </span>
            <Badge tone={a.enabled ? 'mint' : 'gray'}>{a.enabled ? 'On' : 'Off'}</Badge>
            <Button size="sm" variant="ghost" onClick={() => test.mutate(a)}>Test</Button>
            <Button size="sm" variant="secondary" onClick={() => toggle.mutate(a.id)}>{a.enabled ? 'Turn off' : 'Turn on'}</Button>
          </div>
        ))}
        {data && data.automations.length === 0 && <Empty icon="sparkle" title="No automations yet" />}
      </Card>
      {creating && (
        <Modal title="New automation" onClose={() => setCreating(false)}>
          <form className="form" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            create.mutate({
              name: String(f.get('name') || ''),
              trigger: String(f.get('trigger') || ''),
              condition: String(f.get('condition') || ''),
              action: String(f.get('action') || ''),
              escalate: String(f.get('escalate') || ''),
            });
          }}>
            <Field label="Name"><input name="name" required minLength={2} /></Field>
            <Field label="When"><select name="trigger">{TRIGGERS.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Only if"><select name="condition">{CONDITIONS.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Then"><select name="action">{ACTIONS.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="If nothing happens" hint="Optional. Who to tell if the first step is ignored."><input name="escalate" /></Field>
            <ErrorNote error={create.error} />
            <div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button><Button type="submit" busy={create.isPending}>Save, switched off</Button></div>
          </form>
        </Modal>
      )}
      {preview && (
        <Modal title={`Test · ${preview.name}`} onClose={() => setPreview(null)}>
          <p className="small muted" style={{ marginBottom: 12 }}>{preview.note}</p>
          {preview.matches.length === 0 && <Empty icon="check" title="Nobody matches right now" />}
          {preview.matches.map((m) => <div key={m} className="list-item"><span>{m}</span></div>)}
        </Modal>
      )}
    </SettingsFrame>
  );
}

const STATUS_TONE = { connected: 'mint', available: 'gray', needs_attention: 'peach' } as const;
const STATUS_LABEL = { connected: 'Connected', available: 'Available', needs_attention: 'Needs attention' } as const;

export function IntegrationsPage() {
  const toast = useToast();
  const { data, isLoading, error } = useGet<{ integrations: Integration[]; notes: Record<string, string> }>('/integrations');
  const connect = useAct((id: string) => post(`/integrations/${id}/connect`), () => toast('Connected'));
  const disconnect = useAct((id: string) => post(`/integrations/${id}/disconnect`), () => toast('Disconnected'));
  const cats = [...new Set((data?.integrations ?? []).map((i) => i.category))];

  return (
    <SettingsFrame title="Integrations" sub="Connections Odyssey can use. Connecting here records the choice. It does not call the other product.">
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {cats.map((cat) => (
        <Card key={cat} style={{ marginBottom: 16 }}>
          <div className="card-head"><div><div className="card-title">{cat}</div><div className="card-sub">{data?.notes[cat]}</div></div></div>
          {(data?.integrations ?? []).filter((i) => i.category === cat).map((i) => (
            <div key={i.id} className="list-item">
              <span className="grow">
                <b style={{ display: 'block' }}>{i.name}</b>
                <span className="small muted">{i.note || (i.lastSyncAt ? `Last sync ${timeAgo(i.lastSyncAt)}` : 'Not connected')}</span>
              </span>
              <Badge tone={STATUS_TONE[i.status]}>{STATUS_LABEL[i.status]}</Badge>
              {i.status === 'connected' || i.status === 'needs_attention'
                ? <Button size="sm" variant="ghost" onClick={() => disconnect.mutate(i.id)}>Disconnect</Button>
                : <Button size="sm" variant="secondary" onClick={() => connect.mutate(i.id)}>Connect</Button>}
            </div>
          ))}
        </Card>
      ))}
    </SettingsFrame>
  );
}

export function WorkforcePlan() {
  const toast = useToast();
  const { data, isLoading, error } = useGet<{ year: number; rows: PlanRow[] }>(`/plan?year=${new Date().getFullYear()}`);
  const [edit, setEdit] = useState<PlanRow | null>(null);
  const save = useAct((b: { id: string; plannedHeadcount: number; occupied: number; budget: number; notes: string }) =>
    patch(`/plan/${b.id}`, { plannedHeadcount: b.plannedHeadcount, occupied: b.occupied, budget: b.budget, notes: b.notes }),
  () => { toast('Plan updated'); setEdit(null); });

  return (
    <div>
      <PageHeader title="Workforce plan" sub={data ? `Headcount and budget for ${data.year}. Open seats come from live jobs. Committed budget comes from approved requests.` : 'Headcount and budget for the year.'} />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      <Card>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Department</th><th>Planned</th><th>Occupied</th><th>Open seats</th><th>Budget</th><th>Committed</th><th /></tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((r) => (
                <tr key={r.id}>
                  <td><b>{r.department}</b></td>
                  <td>{r.plannedHeadcount}</td>
                  <td>{r.occupied}</td>
                  <td>{r.openSeats}</td>
                  <td>{money(Number(r.budget))}</td>
                  <td>{money(Number(r.committedBudget))}</td>
                  <td><Button size="sm" variant="ghost" onClick={() => setEdit(r)}>Edit</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && data.rows.length === 0 && <Empty icon="chart" title="No plan for this year" />}
      </Card>
      {edit && (
        <Modal title={edit.department} onClose={() => setEdit(null)}>
          <form className="form" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({
              id: edit.id,
              plannedHeadcount: Number(f.get('planned')),
              occupied: Number(f.get('occupied')),
              budget: Number(f.get('budget')),
              notes: String(f.get('notes') || ''),
            });
          }}>
            <Field label="Planned headcount"><input name="planned" type="number" min={0} defaultValue={edit.plannedHeadcount} required /></Field>
            <Field label="Occupied"><input name="occupied" type="number" min={0} defaultValue={edit.occupied} required /></Field>
            <Field label="Budget"><input name="budget" type="number" min={0} defaultValue={edit.budget} required /></Field>
            <Field label="Notes"><textarea name="notes" rows={3} defaultValue={edit.notes} /></Field>
            <ErrorNote error={save.error} />
            <div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button type="submit" busy={save.isPending}>Save</Button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function CompassPage() {
  const toast = useToast();
  const { data, isLoading, error } = useGet<{ enabled: boolean; messages: CompassMsg[]; prompts: string[] }>('/compass');
  const [text, setText] = useState('');
  const ask = useAct((q: string) => post('/compass', { text: q }), () => setText(''));
  const clear = useAct(() => del('/compass'), () => toast('Conversation cleared'));
  const messages = data?.messages ?? [];

  return (
    <div>
      <PageHeader
        title="Ask Compass"
        sub="Answers come from the records you can already see. Compass does not invent candidates or send messages."
        actions={messages.length > 0 ? <Button variant="ghost" size="sm" onClick={() => clear.mutate()}>Clear</Button> : undefined}
      />
      {isLoading && <Loading />}
      <ErrorNote error={error || ask.error} />
      {data && !data.enabled && (
        <Card className="card-pad"><Empty icon="sparkle" title="Compass is switched off">An HR Admin can turn it on in Settings.</Empty></Card>
      )}
      {data?.enabled && (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 280px', gap: 16 }}>
          <Card className="card-pad">
            <div className="compass-log">
              {messages.length === 0 && <Empty icon="sparkle" title="Ask about the pipeline">Try one of the prompts, or write your own question.</Empty>}
              {messages.map((m) => (
                <div key={m.id} className={`compass-bubble ${m.role}`}>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
                  {m.sources?.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>From {m.sources.join(', ')} · {dateTime(m.createdAt)}</div>}
                </div>
              ))}
            </div>
            <form className="row" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); if (text.trim()) ask.mutate(text.trim()); }}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about candidates, stages, or a rejection note" aria-label="Question" />
              <Button type="submit" busy={ask.isPending}>Ask</Button>
            </form>
          </Card>
          <Card>
            <div className="card-head"><div className="card-title">Try asking</div></div>
            {(data.prompts ?? []).map((p) => (
              <button key={p} className="list-item" onClick={() => ask.mutate(p)}><span>{p}</span></button>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}
