import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { api, del, patch, post, useAct, useGet } from '../../api/client';
import type { AuditEntry, HiringRequest } from '../../api/types';
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, ReasonModal, Tabs } from '../../components/ui';
import { REQUEST_LABEL, REQUEST_TONE, actionLabel, dateOnly, money, timeAgo } from '../../lib/format';
import { useToast } from '../../components/Toast';

type Filter = 'all' | HiringRequest['status'];

export function Requests() {
  const { user } = useAuth();
  const isHr = user?.role === 'hr_admin';
  const { data, isLoading, error } = useGet<{ requests: HiringRequest[] }>('/requests');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<HiringRequest | 'new' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const all = data?.requests ?? [];
  const count = (s: Filter) => (s === 'all' ? all.length : all.filter((r) => r.status === s).length);
  const rows = filter === 'all' ? all : all.filter((r) => r.status === filter);

  return (
    <div className="section-gap">
      <PageHeader
        title={isHr ? 'Hiring requests' : 'My requests'}
        sub={isHr ? 'Talent and budget approved together, in one place.' : 'Raise a request with headcount, salary range and budget.'}
        actions={<Button icon="plus" onClick={() => setEditing('new')}>New request</Button>}
      />
      <Tabs<Filter>
        value={filter} onChange={setFilter}
        tabs={[
          { id: 'all', label: 'All', count: count('all') },
          { id: 'pending_approval', label: 'Pending', count: count('pending_approval') },
          { id: 'approved', label: 'Approved', count: count('approved') },
          { id: 'draft', label: 'Drafts', count: count('draft') },
          { id: 'sent_back', label: 'Sent back', count: count('sent_back') },
          { id: 'rejected', label: 'Rejected', count: count('rejected') },
        ]}
      />
      <Card>
        {isLoading && <Loading />}
        <ErrorNote error={error} />
        {!isLoading && rows.length === 0 && <Empty icon="file" title="No requests here">Requests you create or that need your attention appear here.</Empty>}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Role</th>{isHr && <th>Requested by</th>}<th>Headcount</th><th>Salary range</th><th>Budget</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="click" onClick={() => setOpenId(r.id)}>
                    <td><div className="cell-title">{r.title}</div><div className="cell-sub">{r.department}{r.team ? ` · ${r.team}` : ''}</div></td>
                    {isHr && <td>{r.requesterName}</td>}
                    <td>{r.headcount}</td>
                    <td>{r.salaryMin != null ? `${money(r.salaryMin, r.currency)} – ${money(r.salaryMax, r.currency)}` : '–'}</td>
                    <td>{money(r.budget, r.currency)}</td>
                    <td><Badge tone={REQUEST_TONE[r.status]}>{REQUEST_LABEL[r.status]}</Badge></td>
                    <td className="muted nowrap">{timeAgo(r.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && <RequestForm initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {openId && <RequestDetail id={openId} onClose={() => setOpenId(null)} onEdit={(r) => { setOpenId(null); setEditing(r); }} />}
    </div>
  );
}

function RequestForm({ initial, onClose }: { initial: HiringRequest | null; onClose: () => void }) {
  const toast = useToast();
  const save = useAct(
    (b: Record<string, unknown>) => (initial ? patch(`/requests/${initial.id}`, b) : post('/requests', b)),
    () => { toast(initial ? 'Request updated' : 'Draft saved. Submit when ready.'); onClose(); },
  );
  const num = (v: FormDataEntryValue | null) => (v === null || v === '' ? null : Number(v));
  return (
    <Modal title={initial ? 'Edit request' : 'New hiring request'} onClose={onClose} wide>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save.mutate({
            title: String(f.get('title')), department: String(f.get('department')), team: String(f.get('team') || '') || null,
            headcount: Number(f.get('headcount')), salaryMin: num(f.get('salaryMin')), salaryMax: num(f.get('salaryMax')),
            currency: String(f.get('currency') || 'INR'), budget: num(f.get('budget')),
            targetJoinDate: String(f.get('targetJoinDate') || '') || null, justification: String(f.get('justification') || '') || null,
          });
        }}
      >
        <div className="form-row">
          <Field label="Role title"><input name="title" defaultValue={initial?.title} required /></Field>
          <Field label="Department"><input name="department" defaultValue={initial?.department} required /></Field>
          <Field label="Team"><input name="team" defaultValue={initial?.team ?? ''} /></Field>
        </div>
        <div className="form-row">
          <Field label="Headcount"><input name="headcount" type="number" min={1} defaultValue={initial?.headcount ?? 1} required /></Field>
          <Field label="Salary min"><input name="salaryMin" type="number" min={0} defaultValue={initial?.salaryMin ?? ''} /></Field>
          <Field label="Salary max"><input name="salaryMax" type="number" min={0} defaultValue={initial?.salaryMax ?? ''} /></Field>
          <Field label="Currency">
            <select name="currency" defaultValue={initial?.currency ?? 'INR'}>
              {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD']
                .concat(initial?.currency && !['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'].includes(initial.currency) ? [initial.currency] : [])
                .map((c) => <option key={c} value={c}>{c === 'INR' ? 'INR (₹)' : c}</option>)}
            </select>
          </Field>
        </div>
        <div className="form-row">
          <Field label="Total budget" hint="Required to submit. Defaults to Indian rupees."><input name="budget" type="number" min={0} defaultValue={initial?.budget ?? ''} /></Field>
          <Field label="Target joining date"><input name="targetJoinDate" type="date" defaultValue={initial?.targetJoinDate ?? ''} /></Field>
        </div>
        <Field label="Business justification" hint="Why now? Required to submit.">
          <textarea name="justification" rows={4} defaultValue={initial?.justification ?? ''} />
        </Field>
        <ErrorNote error={save.error} />
        <div className="modal-actions">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending}>{initial ? 'Save changes' : 'Save draft'}</Button>
        </div>
      </form>
    </Modal>
  );
}

function RequestDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (r: HiringRequest) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const { data, isLoading } = useGet<{ request: HiringRequest; history: AuditEntry[] }>(`/requests/${id}`);
  const [reasonFor, setReasonFor] = useState<'reject' | 'send_back' | null>(null);
  const [creatingJob, setCreatingJob] = useState(false);
  const isHr = user?.role === 'hr_admin';

  const submit = useAct(() => post(`/requests/${id}/submit`), () => toast('Submitted. HR Admin has been notified.'));
  const remove = useAct(() => del(`/requests/${id}`), () => { toast('Draft deleted'); onClose(); });
  const decide = useAct(
    (b: { decision: string; reason?: string }) => post(`/requests/${id}/decision`, b),
    () => { setReasonFor(null); toast('Decision recorded. The requester has been told.'); },
  );

  const r = data?.request;
  const editable = r && ['draft', 'sent_back'].includes(r.status) && (r.requesterId === user?.id || isHr);

  return (
    <Modal title={r?.title ?? 'Request'} onClose={onClose} wide>
      {isLoading && <Loading />}
      {r && (
        <div className="stack" style={{ gap: 18 }}>
          <div className="row"><Badge tone={REQUEST_TONE[r.status]}>{REQUEST_LABEL[r.status]}</Badge><span className="muted">Requested by {r.requesterName}</span></div>
          {r.decisionReason && r.status !== 'approved' && <div className="hidden-note"><span>Reason from {r.decidedByName ?? 'HR'}: {r.decisionReason}</span></div>}
          <dl className="kv">
            <dt>Department</dt><dd>{r.department}{r.team ? ` · ${r.team}` : ''}</dd>
            <dt>Headcount</dt><dd>{r.headcount}</dd>
            <dt>Salary range</dt><dd>{r.salaryMin != null ? `${money(r.salaryMin, r.currency)} – ${money(r.salaryMax, r.currency)}` : '–'}</dd>
            <dt>Budget</dt><dd>{money(r.budget, r.currency)}</dd>
            <dt>Target joining</dt><dd>{dateOnly(r.targetJoinDate)}</dd>
            <dt>Justification</dt><dd className="pre">{r.justification || '–'}</dd>
          </dl>
          <div>
            <h4 style={{ marginBottom: 10 }}>Decision history</h4>
            <div className="timeline">
              {data?.history.map((h) => (
                <div className="tl-item" key={h.id}>
                  <span className="tl-dot" />
                  <div>
                    <div className="tl-title">{actionLabel(h.action)}</div>
                    <div className="tl-sub">{h.actorName} · {timeAgo(h.createdAt)}{(h.details as { reason?: string }).reason ? ` · “${(h.details as { reason?: string }).reason}”` : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <ErrorNote error={submit.error ?? remove.error ?? decide.error} />
          <div className="modal-actions" style={{ flexWrap: 'wrap' }}>
            {r.status === 'draft' && r.requesterId === user?.id && <Button variant="ghost" onClick={() => confirm('Delete this draft?') && remove.mutate()}>Delete</Button>}
            {editable && <Button variant="secondary" onClick={() => onEdit(r)}>Edit</Button>}
            {editable && r.requesterId === user?.id && <Button icon="send" busy={submit.isPending} onClick={() => submit.mutate()}>Submit for approval</Button>}
            {isHr && r.status === 'pending_approval' && (
              <>
                <Button variant="danger" onClick={() => setReasonFor('reject')}>Reject</Button>
                <Button variant="secondary" onClick={() => setReasonFor('send_back')}>Send back</Button>
                <Button icon="check" busy={decide.isPending} onClick={() => decide.mutate({ decision: 'approve' })}>Approve talent &amp; budget</Button>
              </>
            )}
            {isHr && r.status === 'approved' && !r.jobId && <Button icon="globe" onClick={() => setCreatingJob(true)}>Create job</Button>}
            {r.jobId && <Button variant="secondary" onClick={() => nav(`/jobs/${r.jobId}`)}>Open job</Button>}
          </div>
        </div>
      )}
      {reasonFor && (
        <ReasonModal
          title={reasonFor === 'reject' ? 'Reject request' : 'Send back for changes'}
          label="Reason (the requester will see this)"
          confirmLabel={reasonFor === 'reject' ? 'Reject' : 'Send back'} danger={reasonFor === 'reject'}
          busy={decide.isPending} error={decide.error}
          onConfirm={(reason) => decide.mutate({ decision: reasonFor, reason })} onClose={() => setReasonFor(null)}
        />
      )}
      {creatingJob && r && <CreateJob request={r} onClose={() => setCreatingJob(false)} onDone={(jobId) => nav(`/jobs/${jobId}`)} />}
    </Modal>
  );
}

function CreateJob({ request, onClose, onDone }: { request: HiringRequest; onClose: () => void; onDone: (jobId: string) => void }) {
  const toast = useToast();
  const create = useAct(
    (b: Record<string, unknown>) => api<{ job: { id: string } }>('/jobs', { method: 'POST', body: b }),
    (res) => { toast('Job created as a draft. Publish when ready.'); onDone(res.job.id); },
  );
  return (
    <Modal title="Create job from request" onClose={onClose} wide>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          create.mutate({
            requestId: request.id, title: String(f.get('title')), description: String(f.get('description')),
            location: String(f.get('location')) || undefined, employmentType: String(f.get('employmentType')),
            visibility: String(f.get('visibility')), openings: Number(f.get('openings')),
          });
        }}
      >
        <Field label="Job title"><input name="title" defaultValue={request.title} required /></Field>
        <div className="form-row">
          <Field label="Location"><input name="location" placeholder="Bengaluru / Remote" /></Field>
          <Field label="Type">
            <select name="employmentType" defaultValue="full_time">
              <option value="full_time">Full-time</option><option value="part_time">Part-time</option>
              <option value="contract">Contract</option><option value="internship">Internship</option>
            </select>
          </Field>
          <Field label="Visibility" hint="Internal jobs show only to employees">
            <select name="visibility" defaultValue="public"><option value="public">Public careers site</option><option value="internal">Internal only</option></select>
          </Field>
          <Field label="Openings"><input name="openings" type="number" min={1} defaultValue={request.headcount} /></Field>
        </div>
        <Field label="Description"><textarea name="description" rows={7} placeholder="What will this person own? What do they need?" /></Field>
        <ErrorNote error={create.error} />
        <div className="modal-actions">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={create.isPending}>Create job</Button>
        </div>
      </form>
    </Modal>
  );
}
