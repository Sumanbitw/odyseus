import { useState } from 'react';
import { Link } from 'react-router-dom';
import { patch, post, useAct, useGet } from '../../api/client';
import type { MyApplication, OnboardingItem } from '../../api/types';
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, ReasonModal, StageBadge } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { MODE_LABEL, OFFER_LABEL, OFFER_TONE, STAGE_LABEL, dateOnly, dateTime, money, timeAgo } from '../../lib/format';
import { useToast } from '../../components/Toast';

const STEPS = ['applied', 'screening', 'shortlisted', 'interview', 'selected', 'offered', 'accepted', 'pre_boarding', 'joined'] as const;
const NEXT: Record<string, string> = {
  applied: 'We have your application. HR will review it shortly.',
  screening: 'HR is reviewing your profile.',
  shortlisted: "You're shortlisted! Interview invitations will follow.",
  interview: 'Interviews are in progress. Check the schedule below.',
  selected: 'You have been selected. An offer is being prepared.',
  offered: 'You have an offer. Review it below.',
  accepted: "You've accepted. Upload your documents to get ready for day one.",
  pre_boarding: 'Pre-boarding is in progress. Upload any documents still pending.',
  joined: 'Welcome to the team!',
  rejected: 'This application is closed. Thank you for your time.',
  withdrawn: 'You withdrew this application.',
};

export function MyApplications() {
  const { data, isLoading, error } = useGet<{ applications: MyApplication[] }>('/applications/mine');
  return (
    <div className="section-gap">
      <PageHeader title="My applications" sub="A clear view of your status, interviews, offer and what to bring on day one." actions={<Link to="/careers" className="btn btn-secondary btn-md">Browse open roles</Link>} />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {data?.applications.length === 0 && <Card><Empty icon="route" title="Your journey starts here">Find a role you love and apply in a minute.</Empty></Card>}
      {data?.applications.map((a) => <ApplicationCard key={a.id} a={a} />)}
    </div>
  );
}

function ApplicationCard({ a }: { a: MyApplication }) {
  const toast = useToast();
  const [declining, setDeclining] = useState(false);
  const [uploading, setUploading] = useState<OnboardingItem | null>(null);
  const respond = useAct((b: { decision: 'accept' | 'decline'; reason?: string }) => post(`/offers/${a.offer!.id}/respond`, b), (_r) => { setDeclining(false); toast('Response sent'); });
  const withdraw = useAct(() => post(`/applications/${a.id}/withdraw`), () => toast('Application withdrawn'));
  const cur = STEPS.indexOf(a.stage as (typeof STEPS)[number]);
  const closed = a.stage === 'rejected' || a.stage === 'withdrawn';
  const offerOpen = a.offer?.status === 'sent';
  const canWithdraw = ['applied', 'screening', 'shortlisted', 'interview', 'selected', 'offered'].includes(a.stage);

  return (
    <Card className="card-pad">
      <div className="spread">
        <div>
          <h3 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>{a.jobTitle}</h3>
          <div className="meta"><span>{a.department}</span>{a.location && <span><Icon name="pin" size={15} />{a.location}</span>}<span>Applied {timeAgo(a.createdAt)}</span></div>
        </div>
        <StageBadge stage={a.stage} />
      </div>

      {!closed && (
        <div className="stepper" style={{ marginTop: 16 }}>
          {STEPS.map((s, i) => (
            <div key={s} className={`step ${i < cur ? 'done' : ''} ${i === cur ? 'cur' : ''}`}>
              <i>{i < cur ? <Icon name="check" size={14} /> : i + 1}</i>{STAGE_LABEL[s]}
            </div>
          ))}
        </div>
      )}
      <p style={{ margin: '14px 0', color: 'var(--ink2)', fontWeight: 550 }}>{NEXT[a.stage]}</p>

      {a.interviews.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <h4 style={{ marginBottom: 8 }}>Interviews</h4>
          <div className="stack">
            {a.interviews.map((i) => (
              <div className="iv-card" key={i.id}>
                <div className="spread"><b>{i.roundName}</b><Badge tone={i.status === 'completed' ? 'mint' : 'sky'}>{i.status}</Badge></div>
                <div className="meta"><span><Icon name="calendar" size={15} />{dateTime(i.scheduledAt)}</span><span>{i.durationMin} min</span><span>{MODE_LABEL[i.mode]}</span></div>
                {i.location && <div className="small">{i.location.startsWith('http') ? <a href={i.location} target="_blank" rel="noreferrer">{i.location}</a> : i.location}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {a.offer && (
        <div className="iv-card" style={{ marginBottom: 16, borderColor: 'var(--sun2)', background: '#f6fbf9' }}>
          <div className="spread"><b style={{ fontSize: 17 }}>Your offer</b><Badge tone={OFFER_TONE[a.offer.status]}>{OFFER_LABEL[a.offer.status]}</Badge></div>
          <div className="row" style={{ gap: 32 }}>
            <div><div className="stat-value" style={{ fontSize: 24 }}>{money(a.offer.salary, a.offer.currency)}</div><div className="stat-label">Annual salary</div></div>
            <div><b>{dateOnly(a.offer.joiningDate)}</b><div className="stat-label">Joining date</div></div>
            {offerOpen && <div><b>{dateTime(a.offer.expiresAt)}</b><div className="stat-label">Respond by</div></div>}
          </div>
          {offerOpen && (
            <div className="row">
              <Button icon="check" busy={respond.isPending} onClick={() => confirm('Accept this offer?') && respond.mutate({ decision: 'accept' })}>Accept offer</Button>
              <Button variant="secondary" onClick={() => setDeclining(true)}>Decline</Button>
            </div>
          )}
          <ErrorNote error={respond.error} />
        </div>
      )}

      {a.onboarding.length > 0 && ['accepted', 'pre_boarding', 'joined'].includes(a.stage) && (
        <div style={{ marginBottom: 16 }}>
          <h4 style={{ marginBottom: 8 }}>Before day one</h4>
          <div className="checklist">
            {a.onboarding.map((i) => (
              <div className="check-item" key={i.id}>
                <span className={`check-box ${i.status}`}>{i.status === 'done' ? <Icon name="check" size={15} /> : i.status === 'submitted' ? <Icon name="upload" size={13} /> : null}</span>
                <div>
                  <div className="cell-title">{i.title}</div>
                  <div className="cell-sub">
                    {i.category === 'document' ? (i.status === 'pending' ? 'Please upload' : i.status === 'submitted' ? `Uploaded: ${i.documentName}. HR will verify it.` : 'Verified') : i.status === 'done' ? 'Done' : 'HR is taking care of this'}
                  </div>
                </div>
                {i.category === 'document' && i.status !== 'done' && a.stage !== 'joined' && (
                  <Button size="sm" variant="secondary" icon="upload" onClick={() => setUploading(i)}>{i.status === 'submitted' ? 'Replace' : 'Upload'}</Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {canWithdraw && <Button variant="ghost" size="sm" busy={withdraw.isPending} onClick={() => confirm('Withdraw your application?') && withdraw.mutate()}>Withdraw application</Button>}
      <ErrorNote error={withdraw.error} />

      {declining && (
        <ReasonModal title="Decline offer" label="Anything you would like to share? (optional)" confirmLabel="Decline offer" danger required={false}
          busy={respond.isPending} error={respond.error} onConfirm={(reason) => respond.mutate({ decision: 'decline', reason: reason || undefined })} onClose={() => setDeclining(false)} />
      )}
      {uploading && <UploadModal item={uploading} onClose={() => setUploading(null)} />}
    </Card>
  );
}

/** The file picker records the document name; file storage is wired in once an object store is chosen. */
function UploadModal({ item, onClose }: { item: OnboardingItem; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const up = useAct((documentName: string) => patch(`/onboarding/${item.id}`, { documentName }), () => { toast('Document uploaded. HR will verify it.'); onClose(); });
  return (
    <Modal title={`Upload: ${item.title}`} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); up.mutate(name); }}>
        <Field label="Choose a file" hint="PDF, JPG or PNG">
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" required onChange={(e) => setName(e.target.files?.[0]?.name ?? '')} />
        </Field>
        <ErrorNote error={up.error} />
        <div className="modal-actions"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={up.isPending} disabled={!name}>Upload</Button></div>
      </form>
    </Modal>
  );
}
