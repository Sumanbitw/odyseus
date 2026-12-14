import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PublicNav } from '../../components/PublicNav';
import { Icon } from '../../components/Icon';
import { Button, Card, Empty, ErrorNote, Field, Loading, Badge } from '../../components/ui';
import { post, useAct, useGet, type ExtractedResume } from '../../api/client';
import { ResumePicker } from '../../components/ResumeFile';
import type { Job } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { EMPLOYMENT_LABEL, dateOnly } from '../../lib/format';
import { useToast } from '../../components/Toast';

export function Careers() {
  const [q, setQ] = useState('');
  const { data, isLoading, error } = useGet<{ jobs: Job[] }>(`/jobs${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  return (
    <div>
      <div className="careers-hero">
        <PublicNav tone="dark" />
        <div className="container" style={{ paddingTop: 36 }}>
          <h1>Find your next chapter.</h1>
          <p>Every role is approved, budgeted and open. Apply once, then follow your journey from interview to first day.</p>
          <div className="search-box">
            <input placeholder="Search by role, team or location" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search jobs" />
          </div>
        </div>
      </div>
      <div className="container page-public">
        <div className="job-list">
          {isLoading && <Card><Loading /></Card>}
          <ErrorNote error={error} />
          {data?.jobs.length === 0 && <Card><Empty icon="search" title="No open roles match">Try a different search, or check back soon.</Empty></Card>}
          {data?.jobs.map((j) => (
            <Link key={j.id} to={`/careers/${j.id}`} className="card job-card">
              <div className="spread">
                <h3>{j.title}</h3>
                <Badge tone="mint">{j.openings - j.filled} {j.openings - j.filled === 1 ? 'opening' : 'openings'}</Badge>
              </div>
              <div className="meta">
                {j.department && <span><Icon name="briefcase" size={16} />{j.department}</span>}
                {j.location && <span><Icon name="pin" size={16} />{j.location}</span>}
                <span><Icon name="clock" size={16} />{EMPLOYMENT_LABEL[j.employmentType]}</span>
                {j.visibility === 'internal' && <Badge tone="lav">Internal</Badge>}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export function JobPublic() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { data, isLoading, error } = useGet<{ job: Job }>(`/jobs/${id}`);
  const [resumeFileId, setResumeFileId] = useState<string | undefined>();
  const [extracted, setExtracted] = useState<ExtractedResume | null>(null);
  const apply = useAct(
    (b: { coverNote?: string; resumeFileId?: string }) => post(`/jobs/${id}/apply`, b),
    () => { toast('Application sent. Follow it under My applications.'); nav('/my-applications'); },
  );
  const job = data?.job;

  return (
    <div>
      <PublicNav />
      <div className="container page-public">
        <Link to="/careers" className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Icon name="chevL" size={16} /> All roles</Link>
        {isLoading && <Loading />}
        <ErrorNote error={error} />
        {job && (
          <div className="job-detail">
            <Card className="card-pad">
              <h1 className="job-title">{job.title}</h1>
              <div className="meta" style={{ marginTop: 12 }}>
                {job.department && <span><Icon name="briefcase" size={16} />{job.department}</span>}
                {job.location && <span><Icon name="pin" size={16} />{job.location}</span>}
                <span><Icon name="clock" size={16} />{EMPLOYMENT_LABEL[job.employmentType]}</span>
                {job.publishedAt && <span><Icon name="calendar" size={16} />Posted {dateOnly(job.publishedAt)}</span>}
              </div>
              <h3 style={{ margin: '28px 0 8px', fontSize: 18 }}>About the role</h3>
              <p className="pre" style={{ color: 'var(--ink2)', fontSize: 16 }}>{job.description || 'Details coming soon.'}</p>
            </Card>

            <Card className="card-pad apply-panel">
              <h3 className="card-title" style={{ fontSize: 20 }}>Apply for this role</h3>
              {!user && (
                <div className="stack" style={{ marginTop: 14 }}>
                  <p className="muted">Create a free candidate account to apply and track your journey.</p>
                  <Link className="btn btn-primary btn-md" to="/register" state={{ from: `/careers/${id}` }}>Create account</Link>
                  <Link className="btn btn-secondary btn-md" to="/login" state={{ from: `/careers/${id}` }}>I already have one</Link>
                </div>
              )}
              {user && user.role !== 'candidate' && (
                <p className="muted" style={{ marginTop: 12 }}>You are signed in as staff. Use the referral portal to refer someone for this role.</p>
              )}
              {user?.role === 'candidate' && (
                <form
                  className="form" style={{ marginTop: 14 }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!resumeFileId) return;
                    const f = new FormData(e.currentTarget);
                    apply.mutate({
                      coverNote: String(f.get('coverNote') || '') || undefined,
                      resumeFileId,
                    });
                  }}
                >
                  <ResumePicker
                    hint="PDF or Word. Your name, phone, LinkedIn, role, location, pay and notice period are filled from this file."
                    onParsed={(fileId, parsed) => {
                      setResumeFileId(fileId);
                      setExtracted(parsed);
                    }}
                  />
                  {extracted && <ResumePreview extracted={extracted} />}
                  <Field label="Why this role?" hint="Optional"><textarea name="coverNote" rows={4} /></Field>
                  <ErrorNote error={apply.error} />
                  <Button type="submit" busy={apply.isPending} disabled={!resumeFileId} icon="send">Submit application</Button>
                </form>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

const PREVIEW: { key: keyof ExtractedResume; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'phone', label: 'Phone' },
  { key: 'linkedinUrl', label: 'LinkedIn' },
  { key: 'headline', label: 'Role' },
  { key: 'currentLocation', label: 'Location' },
  { key: 'noticePeriod', label: 'Notice period' },
  { key: 'currentCtc', label: 'Current CTC' },
  { key: 'expectedCtc', label: 'Expected CTC' },
];

function ResumePreview({ extracted }: { extracted: ExtractedResume }) {
  const found = PREVIEW.filter((row) => extracted[row.key]);
  const missing = PREVIEW.filter((row) => !extracted[row.key]).map((row) => row.label);
  return (
    <div className="resume-preview">
      <p className="field-hint">Filled from your resume. Submit to save them.</p>
      <div className="profile-facts">
        {found.map((row) => (
          <div key={row.key}><span className="k">{row.label}</span><span className="v">{extracted[row.key]}</span></div>
        ))}
      </div>
      {missing.length > 0 && <p className="field-hint">Not in this resume: {missing.join(', ')}.</p>}
    </div>
  );
}
