import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { ApiError, api, patch, post, uploadApplicationResume, useAct, useGet } from '../../api/client';
import type { ApplicationDetail, Interview, OnboardingItem, Stage, User } from '../../api/types';
import { Badge, Button, Card, ErrorNote, Field, Loading, Modal, PageHeader, ReasonModal, StageBadge } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { OfferActions } from '../../components/OfferActions';
import { OpenResume, localResumeName, webResumeUrl } from '../../components/ResumeFile';
import { LinkedInValue, ProfileFields, type ProfileDraft } from '../../components/CandidateFields';
import { useToast } from '../../components/Toast';
import {
  MODE_LABEL, OFFER_LABEL, OFFER_TONE, RECOMMENDATION_LABEL, REWARD_LABEL, SOURCE_LABEL, STAGE_LABEL, actionLabel, dateOnly,
  dateTime, money, timeAgo, toLocalInput,
} from '../../lib/format';

const JOURNEY: Stage[] = ['applied', 'screening', 'shortlisted', 'interview', 'selected', 'offered', 'accepted', 'pre_boarding', 'joined'];

export function ApplicationPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data, isLoading, error } = useGet<{ application: ApplicationDetail; canManage: boolean; canAdmin?: boolean }>(`/applications/${id}`);
  const a = data?.application;
  const isHr = user?.role === 'hr_admin';
  const canManage = !!data?.canManage;

  return (
    <div className="section-gap">
      <Link to="/pipeline" className="small row" style={{ gap: 6 }}><Icon name="chevL" size={16} /> Pipeline</Link>
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {a && (
        <>
          <PageHeader
            title={a.candidate.name}
            sub={<span className="row"><StageBadge stage={a.stage} /><span>{a.jobTitle}</span><span className="muted">· {SOURCE_LABEL[a.source]}</span></span>}
          />
          {!['rejected', 'withdrawn'].includes(a.stage) ? (
            <Card className="card-pad">
              <div className="stepper">
                {JOURNEY.map((s, i) => {
                  const cur = JOURNEY.indexOf(a.stage);
                  return (
                    <div key={s} className={`step ${i < cur ? 'done' : ''} ${i === cur ? 'cur' : ''}`}>
                      <i>{i < cur ? <Icon name="check" size={14} /> : i + 1}</i>{STAGE_LABEL[s]}
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : (
            <div className="hidden-note" style={{ background: 'var(--rose)', color: 'var(--rose-ink)' }}>
              <Icon name="alert" size={18} />{STAGE_LABEL[a.stage]}{a.rejectionReason ? `: ${a.rejectionReason}` : ''}
            </div>
          )}

          <div className="detail-grid">
            <div className="section-gap">
              <CandidateCard a={a} canManage={canManage} />
              <InterviewsCard a={a} isHr={isHr} />
              {canManage && <OffersCard a={a} />}
              {canManage && (a.onboarding?.length ?? 0) > 0 && <OnboardingCard a={a} isHr={isHr} />}
              {canManage && <HistoryCard a={a} />}
            </div>
            {canManage && <ActionsPanel a={a} isHr={isHr} user={user!} />}
          </div>
        </>
      )}
    </div>
  );
}

const FILLED_LABEL: Record<string, string> = {
  phone: 'phone', linkedinUrl: 'LinkedIn', currentCtc: 'current CTC', expectedCtc: 'expected CTC',
  noticePeriod: 'notice period', currentLocation: 'location', headline: 'headline',
};

function CandidateCard({ a, canManage }: { a: ApplicationDetail; canManage: boolean }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const upload = useAct(
    (file: File) => uploadApplicationResume(a.id, file),
    (r) => {
      const names = r.filled.map((key) => FILLED_LABEL[key] || key);
      toast(names.length
        ? `Resume saved. Filled ${names.join(', ')} from the CV.`
        : 'Resume saved. Nothing new could be read from it, so enter the missing details.');
    },
  );
  const c = a.candidate;
  const fileId = a.resumeFileId || c.resumeFileId;
  const resumeUrl = a.resumeUrl || c.resumeUrl;
  const localName = !fileId ? localResumeName(resumeUrl) : null;
  const webLink = webResumeUrl(resumeUrl);
  return (
    <Card className="card-pad">
      <div className="spread" style={{ marginBottom: 16 }}>
        <h3 className="card-title">Candidate</h3>
        {canManage && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit details</Button>}
      </div>
      <div className="profile-facts">
        <Fact label="Email"><a href={`mailto:${c.email}`}>{c.email}</a></Fact>
        <Fact label="Phone" empty={!c.phone}>{c.phone || 'Not added'}</Fact>
        <Fact label="LinkedIn" empty={!c.linkedinUrl}>{c.linkedinUrl ? <LinkedInValue value={c.linkedinUrl} /> : 'Not added'}</Fact>
        <Fact label="Location" empty={!c.currentLocation}>{c.currentLocation || 'Not added'}</Fact>
        <Fact label="Headline" empty={!c.headline}>{c.headline || 'Not added'}</Fact>
        <Fact label="Applied">{dateOnly(a.createdAt)}</Fact>
        {canManage && (
          <>
            <Fact label="Current CTC" empty={!c.currentCtc}>{c.currentCtc || 'Not added'}</Fact>
            <Fact label="Expected CTC" empty={!c.expectedCtc}>{c.expectedCtc || 'Not added'}</Fact>
            <Fact label="Notice period" empty={!c.noticePeriod}>{c.noticePeriod || 'Not added'}</Fact>
          </>
        )}
        {canManage && a.referral && <Fact label="Referred by">{a.referral.referrerName}</Fact>}
        {a.coverNote && <div className="span-2"><Fact label="Cover note"><span className="pre">{a.coverNote}</span></Fact></div>}
        {canManage && a.selectionExceptionReason && <div className="span-2"><Fact label="Selection exception">{a.selectionExceptionReason}</Fact></div>}
      </div>
      <div className="resume-row">
        <div>
          <span className="k">Resume</span>
          {localName ? <div className="v">{localName}</div> : <div className={`v ${fileId || webLink ? '' : 'muted'}`}>{fileId ? 'Saved on this profile' : webLink ? 'Web link' : 'Not uploaded'}</div>}
          {localName && <p className="small muted" style={{ margin: '4px 0 0', maxWidth: 420 }}>This file is on another computer, so it cannot be opened here. Upload the PDF to view it.</p>}
        </div>
        <div className="row">
          <OpenResume resumeFileId={fileId} resumeUrl={resumeUrl} />
          {canManage && (
            <label className="btn btn-secondary btn-sm">
              {upload.isPending ? 'Reading…' : fileId ? 'Replace resume' : 'Upload resume'}
              <input
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                style={{ display: 'none' }}
                disabled={upload.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) upload.mutate(file);
                }}
              />
            </label>
          )}
        </div>
      </div>
      <ErrorNote error={upload.error} />
      {editing && <EditCandidate a={a} onClose={() => setEditing(false)} />}
    </Card>
  );
}

function Fact({ label, children, empty }: { label: string; children: ReactNode; empty?: boolean }) {
  return (
    <div>
      <span className="k">{label}</span>
      <div className={empty ? 'v muted' : 'v'}>{children}</div>
    </div>
  );
}

function EditCandidate({ a, onClose }: { a: ApplicationDetail; onClose: () => void }) {
  const toast = useToast();
  const c = a.candidate;
  const [draft, setDraft] = useState<ProfileDraft>({
    name: c.name, email: c.email, phone: c.phone ?? '', linkedinUrl: c.linkedinUrl ?? '',
    headline: c.headline ?? '', currentCtc: c.currentCtc ?? '', expectedCtc: c.expectedCtc ?? '',
    noticePeriod: c.noticePeriod ?? '', currentLocation: c.currentLocation ?? '',
  });
  const save = useAct(
    () => patch(`/applications/${a.id}/profile`, draft),
    () => { toast('Candidate details saved'); onClose(); },
  );
  return (
    <Modal title="Candidate details" onClose={onClose} wide>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <ProfileFields draft={draft} onChange={(key, value) => setDraft({ ...draft, [key]: value })} />
        <p className="small muted">Leave a box empty when that detail is not known yet.</p>
        <ErrorNote error={save.error} />
        <div className="modal-actions">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

function InterviewsCard({ a, isHr }: { a: ApplicationDetail; isHr: boolean }) {
  const toast = useToast();
  const cancel = useAct((id: string) => patch(`/interviews/${id}`, { status: 'cancelled' }), () => toast('Interview cancelled'));
  return (
    <Card className="card-pad">
      <h3 className="card-title" style={{ marginBottom: 14 }}>Interviews</h3>
      {a.interviews.length === 0 && <p className="muted">No interviews booked yet.</p>}
      <div className="stack" style={{ gap: 14 }}>
        {a.interviews.map((iv) => (
          <div className="iv-card" key={iv.id}>
            <div className="spread">
              <div>
                <b>{iv.roundName}</b>
                <div className="small muted">{dateTime(iv.scheduledAt)} · {iv.durationMin} min · {MODE_LABEL[iv.mode]}{iv.location ? ` · ${iv.location}` : ''}</div>
              </div>
              <Badge tone={iv.status === 'completed' ? 'mint' : iv.status === 'cancelled' ? 'gray' : 'sky'}>{iv.status}</Badge>
            </div>
            <div className="row" style={{ gap: 6 }}>
              {iv.panel.map((p) => (
                <Badge key={p.userId} tone={p.submitted ? 'mint' : 'gray'}>{p.submitted ? <Icon name="check" size={12} /> : <Icon name="clock" size={12} />}{p.name}</Badge>
              ))}
            </div>
            <Scorecards iv={iv} />
            <div className="row">
              {iv.isPanelist && !iv.mySubmitted && iv.status !== 'cancelled' && (
                <Link className="btn btn-primary btn-sm" to={`/my-interviews/${iv.id}`}>Submit your scorecard</Link>
              )}
              {isHr && iv.status === 'scheduled' && (
                <Button size="sm" variant="ghost" onClick={() => confirm('Cancel this interview?') && cancel.mutate(iv.id)}>Cancel interview</Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function Scorecards({ iv }: { iv: Interview }) {
  if (iv.scorecards.length > 0) {
    return (
      <div className="stack">
        {iv.scorecards.map((s) => (
          <div className="scorecard" key={s.id}>
            <div className="spread">
              <b>{s.interviewerName}</b>
              <span className="row" style={{ gap: 10 }}>
                <span className="rating" role="img" aria-label={`${s.rating} of 5`}>
                  {[0, 1, 2, 3, 4].map((i) => <span key={i} style={{ opacity: i < s.rating ? 1 : 0.2 }}><Icon name="star" size={15} /></span>)}
                </span>
                <Badge tone={s.recommendation.includes('yes') ? 'mint' : 'rose'}>{RECOMMENDATION_LABEL[s.recommendation]}</Badge>
              </span>
            </div>
            {s.strengths && <p className="small"><b>Strengths:</b> {s.strengths}</p>}
            {s.concerns && <p className="small"><b>Concerns:</b> {s.concerns}</p>}
          </div>
        ))}
      </div>
    );
  }
  if (iv.status === 'cancelled') return null;
  return (
    <div className="hidden-note">
      <Icon name="eyeoff" size={18} />
      {iv.isPanelist && !iv.mySubmitted
        ? 'Scorecards stay hidden until you submit your own.'
        : `Feedback is hidden until the whole panel has submitted (${iv.submittedCount}/${iv.panelSize} in).`}
    </div>
  );
}

function OffersCard({ a }: { a: ApplicationDetail }) {
  const offers = a.offers ?? [];
  if (offers.length === 0) return null;
  return (
    <Card className="card-pad">
      <h3 className="card-title" style={{ marginBottom: 14 }}>Offer</h3>
      <div className="stack" style={{ gap: 14 }}>
        {offers.map((o) => (
          <div className="iv-card" key={o.id}>
            <div className="spread">
              <b>{money(o.salary, o.currency)}</b>
              <Badge tone={OFFER_TONE[o.status]}>{OFFER_LABEL[o.status]}</Badge>
            </div>
            <dl className="kv">
              <dt>Joining date</dt><dd>{dateOnly(o.joiningDate)}</dd>
              <dt>Expires</dt><dd>{o.expiresAt ? dateTime(o.expiresAt) : '–'}</dd>
              {o.exceptionReason && (<><dt>Exception</dt><dd>{o.exceptionReason}</dd></>)}
              {o.rejectedReason && (<><dt>Returned because</dt><dd>{o.rejectedReason}</dd></>)}
            </dl>
            <OfferActions offer={o} requesterId={a.job?.requesterId} />
          </div>
        ))}
      </div>
    </Card>
  );
}

function OnboardingCard({ a, isHr }: { a: ApplicationDetail; isHr: boolean }) {
  const toast = useToast();
  const setStatus = useAct(({ id, status }: { id: string; status: OnboardingItem['status'] }) => patch(`/onboarding/${id}`, { status }), () => toast('Checklist updated'));
  const items = a.onboarding ?? [];
  const done = items.filter((i) => i.status === 'done').length;
  return (
    <Card className="card-pad">
      <div className="spread" style={{ marginBottom: 14 }}>
        <h3 className="card-title">Pre-boarding</h3>
        <span className="small muted">{done}/{items.length} done</span>
      </div>
      <div className="checklist">
        {items.map((i) => (
          <div className="check-item" key={i.id}>
            <span className={`check-box ${i.status}`}>{i.status === 'done' ? <Icon name="check" size={15} /> : i.status === 'submitted' ? <Icon name="upload" size={13} /> : null}</span>
            <div>
              <div className="cell-title">{i.title}</div>
              <div className="cell-sub">{i.category}{i.documentName ? ` · ${i.documentName}` : ''}{i.status === 'submitted' ? ' · awaiting review' : ''}</div>
            </div>
            {isHr && a.stage !== 'joined' && (
              <Button size="sm" variant={i.status === 'done' ? 'ghost' : 'secondary'} busy={setStatus.isPending}
                onClick={() => setStatus.mutate({ id: i.id, status: i.status === 'done' ? 'pending' : 'done' })}>
                {i.status === 'done' ? 'Undo' : i.category === 'document' ? 'Verify' : 'Mark done'}
              </Button>
            )}
          </div>
        ))}
      </div>
      <ErrorNote error={setStatus.error} />
    </Card>
  );
}

function HistoryCard({ a }: { a: ApplicationDetail }) {
  return (
    <Card className="card-pad">
      <h3 className="card-title" style={{ marginBottom: 14 }}>Audit trail</h3>
      {(a.history ?? []).length === 0 && <p className="muted">No activity recorded yet.</p>}
      <div className="timeline">
        {[...(a.history ?? [])].reverse().map((h) => (
          <div className="tl-item" key={h.id}>
            <span className="tl-dot"><Icon name="check" size={13} /></span>
            <div>
              <div className="tl-title">{actionLabel(h.action)}</div>
              <div className="tl-sub">{h.actorName} · {timeAgo(h.createdAt)}{(h.details as { reason?: string }).reason ? ` · “${(h.details as { reason?: string }).reason}”` : ''}</div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ActionsPanel({ a, isHr, user }: { a: ApplicationDetail; isHr: boolean; user: User }) {
  const toast = useToast();
  const [rejecting, setRejecting] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [offering, setOffering] = useState(false);
  const [joining, setJoining] = useState(false);

  const move = useAct((b: { stage: Stage; reason?: string }) => post(`/applications/${a.id}/stage`, b), () => { setRejecting(false); toast('Updated. The candidate has been notified.'); });

  const s = a.stage;
  const managerOnly = !isHr;
  return (
    <Card className="card-pad apply-panel" style={{ position: 'sticky', top: 24 }}>
      <h3 className="card-title" style={{ marginBottom: 14 }}>Next steps</h3>
      <div className="stack">
        <ErrorNote error={move.error} />
        {isHr && s === 'applied' && (<><Button icon="search" onClick={() => move.mutate({ stage: 'screening' })} busy={move.isPending}>Start screening</Button><Button variant="secondary" icon="star" onClick={() => move.mutate({ stage: 'shortlisted' })}>Shortlist now</Button></>)}
        {isHr && s === 'screening' && <Button icon="star" onClick={() => move.mutate({ stage: 'shortlisted' })} busy={move.isPending}>Shortlist</Button>}
        {isHr && ['shortlisted', 'interview'].includes(s) && <Button icon="video" onClick={() => setScheduling(true)}>{s === 'interview' ? 'Book another round' : 'Schedule interview'}</Button>}
        {s === 'interview' && (
          <>
            <Button icon="check" onClick={() => setSelecting(true)}>Select candidate</Button>
            <p className="small muted">{a.feedback?.complete ? 'All feedback is in.' : a.feedback && a.feedback.interviews > 0 ? `${a.feedback.pending} interview(s) are still waiting on feedback.` : 'No interviews have taken place yet.'}</p>
          </>
        )}
        {s === 'selected' && <Button icon="award" onClick={() => setOffering(true)}>Draft offer</Button>}
        {s === 'offered' && <p className="muted small">The offer is moving through approval. Track it in the Offer card.</p>}
        {isHr && s === 'accepted' && <Button icon="flag" onClick={() => move.mutate({ stage: 'pre_boarding' })} busy={move.isPending}>Start pre-boarding</Button>}
        {isHr && s === 'pre_boarding' && <Button icon="flag" onClick={() => setJoining(true)}>Confirm joining</Button>}
        {s === 'joined' && <p className="muted small">Joined {dateOnly(a.joinedAt)}. The vacancy has been filled.</p>}
        {(isHr ? ['applied', 'screening', 'shortlisted', 'interview', 'selected'] : ['interview', 'selected']).includes(s) && (
          <Button variant="danger" onClick={() => setRejecting(true)}>Decline candidate</Button>
        )}
        {managerOnly && ['applied', 'screening', 'shortlisted'].includes(s) && <p className="small muted">HR Admin is screening this candidate.</p>}
      </div>

      {a.job && (
        <dl className="kv" style={{ marginTop: 20 }}>
          <dt>Seats</dt><dd>{a.job.filled}/{a.job.openings} filled</dd>
          {a.salaryRange?.max != null && (<><dt>Salary range</dt><dd>{money(a.salaryRange.min, a.salaryRange.currency)} – {money(a.salaryRange.max, a.salaryRange.currency)}</dd></>)}
          {a.referral && (<><dt>Referral</dt><dd>{a.referral.status === 'duplicate' ? 'Duplicate' : REWARD_LABEL[a.referral.rewardStatus as keyof typeof REWARD_LABEL]}</dd></>)}
        </dl>
      )}

      {rejecting && (
        <ReasonModal title="Decline candidate" label="Reason (kept internal)" confirmLabel="Decline" danger busy={move.isPending} error={move.error}
          onConfirm={(reason) => move.mutate({ stage: 'rejected', reason })} onClose={() => setRejecting(false)} />
      )}
      {scheduling && <ScheduleModal a={a} onClose={() => setScheduling(false)} />}
      {selecting && <SelectModal a={a} onClose={() => setSelecting(false)} />}
      {offering && <OfferModal a={a} onClose={() => setOffering(false)} isManager={user.role === 'manager'} />}
      {joining && <JoinModal a={a} onClose={() => setJoining(false)} />}
    </Card>
  );
}

function ScheduleModal({ a, onClose }: { a: ApplicationDetail; onClose: () => void }) {
  const toast = useToast();
  const people = useGet<{ users: User[] }>('/users/directory');
  const [panel, setPanel] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ invite: { subject: string; body: string }; to: string } | null>(null);
  const [form, setForm] = useState({
    roundName: a.interviews.length ? `Round ${a.interviews.length + 1}` : 'Technical round',
    mode: 'google_meet', scheduledAt: toLocalInput(new Date(Date.now() + 2 * 86400000 - ((Date.now() + 2 * 86400000) % 3600000) + 3600000)),
    durationMin: 45, location: '',
  });
  const payload = () => ({
    applicationId: a.id, roundName: form.roundName, mode: form.mode, scheduledAt: new Date(form.scheduledAt).toISOString(),
    durationMin: Number(form.durationMin), location: form.location || undefined, panelIds: panel,
  });
  const prev = useAct(() => api<{ invite: { subject: string; body: string }; to: string }>('/interviews/preview', { method: 'POST', body: payload() }), (r) => setPreview(r));
  const send = useAct(() => post('/interviews', payload()), () => { toast('Interview booked and invites sent'); onClose(); });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <Modal title={preview ? 'Preview invitation' : 'Schedule interview'} onClose={onClose} wide>
      {!preview ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); prev.mutate(); }}>
          <div className="form-row">
            <Field label="Round name"><input value={form.roundName} onChange={set('roundName')} required /></Field>
            <Field label="Format">
              <select value={form.mode} onChange={set('mode')}>
                <option value="google_meet">Google Meet</option><option value="zoom">Zoom</option><option value="in_person">In person</option>
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Date & time"><input type="datetime-local" value={form.scheduledAt} onChange={set('scheduledAt')} required /></Field>
            <Field label="Duration (min)"><input type="number" min={10} step={5} value={form.durationMin} onChange={set('durationMin')} /></Field>
            <Field label={form.mode === 'in_person' ? 'Room / address' : 'Meeting link'} hint={form.mode === 'in_person' ? undefined : 'Paste the link. It is included in the invitation.'}><input value={form.location} onChange={set('location')} placeholder={form.mode === 'google_meet' ? 'https://meet.google.com/…' : 'https://'} /></Field>
          </div>
          <Field label="Interview panel" hint="Every interviewer scores independently. Scorecards stay hidden until each submits.">
            <div className="row" style={{ gap: 8 }}>
              {people.data?.users.map((u) => {
                const on = panel.includes(u.id);
                return (
                  <button type="button" key={u.id} className={`btn btn-sm ${on ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setPanel(on ? panel.filter((x) => x !== u.id) : [...panel, u.id])} aria-pressed={on}>
                    {u.name}<span style={{ opacity: 0.7, fontWeight: 500 }}> · {u.department ?? u.role}</span>
                  </button>
                );
              })}
            </div>
          </Field>
          <ErrorNote error={prev.error} />
          <div className="modal-actions">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" busy={prev.isPending} disabled={panel.length === 0}>Preview invite</Button>
          </div>
        </form>
      ) : (
        <div className="stack">
          <p className="small muted">To: {preview.to}</p>
          <div className="scorecard"><b>{preview.invite.subject}</b><p className="pre small">{preview.invite.body}</p></div>
          <ErrorNote error={send.error} />
          <div className="modal-actions">
            <Button variant="ghost" onClick={() => setPreview(null)}>Back</Button>
            <Button icon="send" busy={send.isPending} onClick={() => send.mutate()}>Send invite</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function SelectModal({ a, onClose }: { a: ApplicationDetail; onClose: () => void }) {
  const toast = useToast();
  const incomplete = !a.feedback?.complete;
  const sel = useAct((exceptionReason?: string) => post(`/applications/${a.id}/select`, { exceptionReason }), () => { toast('Candidate selected'); onClose(); });
  return (
    <Modal title="Select candidate" onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); sel.mutate(String(new FormData(e.currentTarget).get('reason') || '') || undefined); }}>
        {incomplete ? (
          <>
            <div className="hidden-note"><Icon name="alert" size={18} />Not all interview feedback is in. Selecting now needs a recorded exception.</div>
            <Field label="Exception reason"><textarea name="reason" rows={3} required minLength={3} /></Field>
          </>
        ) : (
          <p>All feedback is in. Selecting {a.candidate.name} moves them to the offer stage.</p>
        )}
        <ErrorNote error={sel.error} />
        <div className="modal-actions"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={sel.isPending}>Select</Button></div>
      </form>
    </Modal>
  );
}

function OfferModal({ a, onClose, isManager }: { a: ApplicationDetail; onClose: () => void; isManager: boolean }) {
  const toast = useToast();
  const [salary, setSalary] = useState<number | ''>('');
  const range = a.salaryRange;
  const over = range?.max != null && salary !== '' && salary > range.max;
  const create = useAct(
    (b: Record<string, unknown>) => post('/offers', b),
    () => { toast(isManager ? 'Offer drafted. HR Admin signs off next.' : 'Offer drafted. The hiring manager approves first.'); onClose(); },
  );
  return (
    <Modal title="Draft offer" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          create.mutate({
            applicationId: a.id, salary: Number(salary), currency: range?.currency || 'INR', joiningDate: String(f.get('joiningDate') || '') || undefined,
            exceptionReason: over ? String(f.get('exceptionReason')) : undefined,
          });
        }}
      >
        {range?.max != null && <p className="small muted">Approved range: {money(range.min, range.currency)} – {money(range.max, range.currency)}</p>}
        <Field label="Annual salary" hint={`Currency: ${range?.currency || 'INR'}`}><input type="number" min={1} value={salary} onChange={(e) => setSalary(e.target.value === '' ? '' : Number(e.target.value))} required /></Field>
        <Field label="Joining date"><input name="joiningDate" type="date" /></Field>
        {over && (
          <Field label="This is above the approved range. Why?"><textarea name="exceptionReason" rows={3} required minLength={3} /></Field>
        )}
        <p className="small muted">Two keys: the hiring manager approves, then HR Admin signs off the budget. The candidate has 7 days (by default) to accept.</p>
        <ErrorNote error={create.error} />
        <div className="modal-actions"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={create.isPending}>Start approval</Button></div>
      </form>
    </Modal>
  );
}

function JoinModal({ a, onClose }: { a: ApplicationDetail; onClose: () => void }) {
  const toast = useToast();
  const open = (a.onboarding ?? []).filter((i) => i.status !== 'done').length;
  const join = useAct((force: boolean) => post(`/applications/${a.id}/join`, { force }), () => { toast('Welcome aboard! The vacancy has been updated.'); onClose(); });
  const err = join.error instanceof ApiError ? join.error : null;
  return (
    <Modal title="Confirm joining" onClose={onClose}>
      <div className="stack">
        <p>Confirm that {a.candidate.name} has joined. The vacancy fills itself and the job closes when every seat is filled.</p>
        {open > 0 && <div className="hidden-note"><Icon name="alert" size={18} />{open} pre-boarding item(s) are still open.</div>}
        <ErrorNote error={join.error} />
        <div className="modal-actions">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {open > 0 || err?.code === 'CHECKLIST_OPEN'
            ? <Button variant="secondary" busy={join.isPending} onClick={() => join.mutate(true)}>Confirm anyway</Button>
            : <Button busy={join.isPending} onClick={() => join.mutate(false)}>Confirm joining</Button>}
        </div>
      </div>
    </Modal>
  );
}
