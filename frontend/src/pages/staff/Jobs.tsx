import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { api, patch, post, useAct, useGet } from '../../api/client';
import type { ApplicationRow, Job } from '../../api/types';
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, StageBadge, Tabs } from '../../components/ui';
import { ResumePicker } from '../../components/ResumeFile';
import { EMPTY_PROFILE, ProfileFields, fillDraft, type ProfileDraft } from '../../components/CandidateFields';
import { Icon } from '../../components/Icon';
import { EMPLOYMENT_LABEL, SOURCE_LABEL, dateOnly, money, timeAgo } from '../../lib/format';
import { useToast } from '../../components/Toast';

const JOB_TONE = { draft: 'gray', active: 'mint', paused: 'butter', closed: 'rose' } as const;
type Filter = 'all' | Job['status'];

export function Jobs() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { data, isLoading, error } = useGet<{ jobs: Job[] }>('/jobs?scope=manage');
  const [filter, setFilter] = useState<Filter>('all');
  const all = data?.jobs ?? [];
  const rows = filter === 'all' ? all : all.filter((j) => j.status === filter);
  const count = (s: Filter) => (s === 'all' ? all.length : all.filter((j) => j.status === s).length);

  return (
    <div className="section-gap">
      <PageHeader title={user?.role === 'manager' ? 'My job openings' : 'Jobs'} sub="Every job started as an approved request." />
      <Tabs<Filter>
        value={filter} onChange={setFilter}
        tabs={(['all', 'active', 'draft', 'paused', 'closed'] as Filter[]).map((s) => ({ id: s, label: s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1), count: count(s) }))}
      />
      <Card>
        {isLoading && <Loading />}
        <ErrorNote error={error} />
        {!isLoading && rows.length === 0 && (
          <Empty icon="globe" title="No jobs here">Approve a hiring request, then create the job from it.</Empty>
        )}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Job</th><th>Visibility</th><th>Seats</th><th>Candidates</th><th>Status</th><th>Published</th></tr></thead>
              <tbody>
                {rows.map((j) => (
                  <tr key={j.id} className="click" onClick={() => nav(`/jobs/${j.id}`)}>
                    <td><div className="cell-title">{j.title}</div><div className="cell-sub">{j.department}{j.location ? ` · ${j.location}` : ''}</div></td>
                    <td><Badge tone={j.visibility === 'public' ? 'sky' : 'lav'}>{j.visibility === 'public' ? 'Public' : 'Internal'}</Badge></td>
                    <td>{j.filled}/{j.openings}</td>
                    <td>{j.activeApplicationCount ?? 0} <span className="muted">of {j.applicationCount ?? 0}</span></td>
                    <td><Badge tone={JOB_TONE[j.status]}>{j.status}</Badge></td>
                    <td className="muted">{dateOnly(j.publishedAt)}</td>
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

export function JobManage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const isHr = user?.role === 'hr_admin';
  const job = useGet<{ job: Job }>(`/jobs/${id}`);
  const apps = useGet<{ applications: ApplicationRow[] }>(`/applications?jobId=${id}`);
  const [editing, setEditing] = useState(false);
  const [sourcing, setSourcing] = useState(false);
  const setStatus = useAct((status: string) => post(`/jobs/${id}/status`, { status }), () => toast('Job updated'));
  const j = job.data?.job;

  return (
    <div className="section-gap">
      <Link to="/jobs" className="small row" style={{ gap: 6 }}><Icon name="chevL" size={16} /> All jobs</Link>
      {job.isLoading && <Loading />}
      <ErrorNote error={job.error} />
      {j && (
        <>
          <PageHeader
            title={j.title}
            sub={<span className="row"><Badge tone={JOB_TONE[j.status]}>{j.status}</Badge><span>{j.department}{j.location ? ` · ${j.location}` : ''} · {EMPLOYMENT_LABEL[j.employmentType]}</span></span>}
            actions={isHr && (
              <>
                {j.status !== 'closed' && <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>}
                {['active', 'paused'].includes(j.status) && <Button variant="secondary" icon="plus" onClick={() => setSourcing(true)}>Add candidate</Button>}
                {j.status === 'draft' && <Button icon="globe" busy={setStatus.isPending} onClick={() => setStatus.mutate('active')}>Publish</Button>}
                {j.status === 'active' && <Button variant="secondary" busy={setStatus.isPending} onClick={() => setStatus.mutate('paused')}>Pause</Button>}
                {j.status === 'paused' && <Button busy={setStatus.isPending} onClick={() => setStatus.mutate('active')}>Resume</Button>}
                {j.status !== 'closed' && <Button variant="danger" onClick={() => confirm('Close this job? This cannot be undone.') && setStatus.mutate('closed')}>Close</Button>}
              </>
            )}
          />
          <ErrorNote error={setStatus.error} />
          <div className="grid cols-2">
            <Card className="card-pad">
              <h3 className="card-title" style={{ marginBottom: 12 }}>About the role</h3>
              <p className="pre muted">{j.description || 'No description yet.'}</p>
              {j.status === 'active' && j.visibility === 'public' && <p style={{ marginTop: 16 }}><Link to={`/careers/${j.id}`}>View on the careers site →</Link></p>}
            </Card>
            <Card className="card-pad">
              <h3 className="card-title" style={{ marginBottom: 12 }}>From the approved request</h3>
              <dl className="kv">
                <dt>Requested by</dt><dd>{j.requesterName}</dd>
                <dt>Seats</dt><dd>{j.filled} filled of {j.openings}</dd>
                <dt>Salary range</dt><dd>{j.salaryMin != null ? `${money(j.salaryMin, j.currency)} – ${money(j.salaryMax, j.currency)}` : '–'}</dd>
                <dt>Visibility</dt><dd>{j.visibility === 'public' ? 'Public careers site + referral board' : 'Internal only (employees)'}</dd>
                <dt>Published</dt><dd>{dateOnly(j.publishedAt)}</dd>
              </dl>
            </Card>
          </div>
          <Card>
            <div className="card-pad" style={{ paddingBottom: 0 }}><h3 className="card-title">Candidates</h3></div>
            {apps.isLoading && <Loading />}
            {apps.data?.applications.length === 0 && <Empty icon="inbox" title="No candidates yet">Applications, referrals and sourced resumes will land here.</Empty>}
            {(apps.data?.applications.length ?? 0) > 0 && (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Candidate</th><th>Source</th><th>Stage</th><th>Applied</th></tr></thead>
                  <tbody>
                    {apps.data?.applications.map((a) => (
                      <tr key={a.id} className="click" onClick={() => nav(`/pipeline/${a.id}`)}>
                        <td><div className="cell-title">{a.candidateName}</div><div className="cell-sub">{a.headline ?? a.candidateEmail}</div></td>
                        <td>{SOURCE_LABEL[a.source]}{a.referrerName ? <div className="cell-sub">by {a.referrerName}</div> : null}</td>
                        <td><StageBadge stage={a.stage} /></td>
                        <td className="muted">{timeAgo(a.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {editing && <EditJob job={j} onClose={() => setEditing(false)} />}
          {sourcing && <SourceCandidate jobId={j.id} onClose={() => setSourcing(false)} />}
        </>
      )}
    </div>
  );
}

function EditJob({ job, onClose }: { job: Job; onClose: () => void }) {
  const toast = useToast();
  const save = useAct((b: Record<string, unknown>) => patch(`/jobs/${job.id}`, b), () => { toast('Job saved'); onClose(); });
  return (
    <Modal title="Edit job" onClose={onClose} wide>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save.mutate({
            title: String(f.get('title')), description: String(f.get('description')), location: String(f.get('location')) || undefined,
            employmentType: String(f.get('employmentType')), visibility: String(f.get('visibility')), openings: Number(f.get('openings')),
          });
        }}
      >
        <Field label="Title"><input name="title" defaultValue={job.title} required /></Field>
        <div className="form-row">
          <Field label="Location"><input name="location" defaultValue={job.location ?? ''} /></Field>
          <Field label="Type">
            <select name="employmentType" defaultValue={job.employmentType}>
              <option value="full_time">Full-time</option><option value="part_time">Part-time</option>
              <option value="contract">Contract</option><option value="internship">Internship</option>
            </select>
          </Field>
          <Field label="Visibility"><select name="visibility" defaultValue={job.visibility}><option value="public">Public</option><option value="internal">Internal only</option></select></Field>
          <Field label="Openings"><input name="openings" type="number" min={Math.max(1, job.filled)} defaultValue={job.openings} /></Field>
        </div>
        <Field label="Description"><textarea name="description" rows={8} defaultValue={job.description ?? ''} /></Field>
        <ErrorNote error={save.error} />
        <div className="modal-actions"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Save</Button></div>
      </form>
    </Modal>
  );
}

function SourceCandidate({ jobId, onClose }: { jobId: string; onClose: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<ProfileDraft>(EMPTY_PROFILE);
  const [resumeFileId, setResumeFileId] = useState<string | undefined>();
  const [note, setNote] = useState('');
  const add = useAct(
    (b: Record<string, unknown>) => api<{ duplicateProfile: boolean }>('/applications', { method: 'POST', body: b }),
    (r) => { toast(r.duplicateProfile ? 'Added. This person already had a profile, so it was reused.' : 'Candidate added to the pipeline'); onClose(); },
  );
  return (
    <Modal title="Add a sourced candidate" onClose={onClose} wide>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate({
            jobId, ...draft, resumeFileId,
          });
        }}
      >
        <ResumePicker onParsed={(id, extracted) => { setResumeFileId(id); setDraft((d) => fillDraft(d, extracted)); setNote('Filled from the resume. Correct anything that looks wrong.'); }} />
        {note && <p className="small muted">{note}</p>}
        <ProfileFields draft={draft} onChange={(key, value) => setDraft({ ...draft, [key]: value })} />
        <p className="small muted">Profiles are merged when the email already exists. Clear a box if the resume got it wrong.</p>
        <ErrorNote error={add.error} />
        <div className="modal-actions"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={add.isPending}>Add to pipeline</Button></div>
      </form>
    </Modal>
  );
}
