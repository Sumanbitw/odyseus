import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { post, useAct, useGet } from '../../api/client';
import { OpenResume, localResumeName } from '../../components/ResumeFile';
import type { Interview } from '../../api/types';
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, PageHeader } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Scorecards } from '../staff/ApplicationPage';
import { MODE_LABEL, dateTime } from '../../lib/format';
import { useToast } from '../../components/Toast';

interface Mine {
  id: string; applicationId: string; roundName: string; mode: string; scheduledAt: string; durationMin: number;
  location: string | null; status: string; candidateName: string; jobTitle: string; mySubmitted: boolean;
}

export function MyInterviews() {
  const [params] = useSearchParams();
  const dueOnly = params.get('due') === '1';
  const { data, isLoading, error } = useGet<{ interviews: Mine[] }>('/interviews/mine');
  const todo = data?.interviews.filter((i) => !i.mySubmitted) ?? [];
  const done = dueOnly ? [] : (data?.interviews.filter((i) => i.mySubmitted) ?? []);
  const list = (rows: Mine[]) => rows.map((i) => (
    <Link key={i.id} to={`/my-interviews/${i.id}`} className="card job-tile" style={{ color: 'inherit', textDecoration: 'none' }}>
      <div>
        <div className="cell-title" style={{ fontSize: 17 }}>{i.candidateName}</div>
        <div className="meta" style={{ marginTop: 4 }}>
          <span>{i.jobTitle}</span><span>{i.roundName}</span>
          <span><Icon name="calendar" size={15} />{dateTime(i.scheduledAt)}</span><span>{MODE_LABEL[i.mode]}</span>
        </div>
      </div>
      {i.mySubmitted ? <Badge tone="mint">Scorecard submitted</Badge> : <Badge tone="butter">Scorecard due</Badge>}
    </Link>
  ));
  return (
    <div className="section-gap">
      <PageHeader title={dueOnly ? 'Interview feedback' : 'My interviews'} sub="Score independently. Others' feedback stays hidden until you submit your own." />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {data?.interviews.length === 0 && <Card><Empty icon="calendar" title="No interviews yet">When HR adds you to an interview panel it will show up here.</Empty></Card>}
      {todo.length > 0 && <><h3>To do</h3><div className="stack">{list(todo)}</div></>}
      {done.length > 0 && <><h3>Done</h3><div className="stack">{list(done)}</div></>}
    </div>
  );
}

export function InterviewPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data, isLoading, error } = useGet<{ interview: Interview; candidate: { name: string; email: string; headline: string | null; resumeUrl: string | null; resumeFileId: string | null }; jobTitle: string }>(`/interviews/${id}`);
  const [rating, setRating] = useState(0);
  const [rec, setRec] = useState('');
  const submit = useAct(
    (b: Record<string, unknown>) => post(`/interviews/${id}/scorecard`, b),
    () => toast('Scorecard submitted. Thank you!'),
  );
  const iv = data?.interview;
  const c = data?.candidate;

  return (
    <div className="section-gap">
      <Link to="/my-interviews" className="small row" style={{ gap: 6 }}><Icon name="chevL" size={16} /> My interviews</Link>
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {iv && c && (
        <>
          <PageHeader title={c.name} sub={`${data.jobTitle} · ${iv.roundName}`} />
          <div className="grid cols-2">
            <Card className="card-pad">
              <h3 className="card-title" style={{ marginBottom: 12 }}>The interview</h3>
              <dl className="kv">
                <dt>When</dt><dd>{dateTime(iv.scheduledAt)} · {iv.durationMin} min</dd>
                <dt>Format</dt><dd>{MODE_LABEL[iv.mode]}</dd>
                <dt>{iv.mode === 'in_person' ? 'Where' : 'Link'}</dt><dd>{iv.location ? (iv.location.startsWith('http') ? <a href={iv.location} target="_blank" rel="noreferrer">{iv.location}</a> : iv.location) : '–'}</dd>
                <dt>Panel</dt><dd>{iv.panel.map((p) => p.name).join(', ')}</dd>
              </dl>
            </Card>
            <Card className="card-pad">
              <h3 className="card-title" style={{ marginBottom: 12 }}>The candidate</h3>
              <dl className="kv">
                <dt>Headline</dt><dd>{c.headline ?? '–'}</dd>
                <dt>Resume</dt><dd><OpenResume resumeFileId={c.resumeFileId} resumeUrl={c.resumeUrl} />{!c.resumeFileId && localResumeName(c.resumeUrl)}</dd>
              </dl>
              <p className="small muted" style={{ marginTop: 12 }}>Salary and other interviewers' notes are not shown here.</p>
            </Card>
          </div>

          {iv.isPanelist && !iv.mySubmitted && iv.status !== 'cancelled' ? (
            <Card className="card-pad">
              <h3 className="card-title" style={{ marginBottom: 14 }}>Your scorecard</h3>
              <form className="form" onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                submit.mutate({ rating, recommendation: rec, strengths: String(f.get('strengths')) || undefined, concerns: String(f.get('concerns')) || undefined });
              }}>
                <Field label="Overall rating">
                  <div className="row" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button type="button" key={n} role="radio" aria-checked={rating === n} className={`btn btn-sm ${rating === n ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setRating(n)}>{n}</button>
                    ))}
                    <span className="small muted">1 = poor · 5 = outstanding</span>
                  </div>
                </Field>
                <Field label="Recommendation">
                  <div className="row" role="radiogroup" aria-label="Recommendation">
                    {([['strong_yes', 'Strong yes'], ['yes', 'Yes'], ['no', 'No'], ['strong_no', 'Strong no']] as const).map(([v, l]) => (
                      <button type="button" key={v} role="radio" aria-checked={rec === v} className={`btn btn-sm ${rec === v ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setRec(v)}>{l}</button>
                    ))}
                  </div>
                </Field>
                <Field label="Strengths"><textarea name="strengths" rows={3} /></Field>
                <Field label="Concerns"><textarea name="concerns" rows={3} /></Field>
                <div className="hidden-note"><Icon name="lock" size={18} />You can submit once and cannot edit afterwards, so everyone's view stays independent.</div>
                <ErrorNote error={submit.error} />
                <div><Button type="submit" busy={submit.isPending} disabled={!rating || !rec}>Submit scorecard</Button></div>
              </form>
            </Card>
          ) : (
            <Card className="card-pad">
              <h3 className="card-title" style={{ marginBottom: 14 }}>Feedback</h3>
              <Scorecards iv={iv} />
              {iv.mySubmitted && iv.scorecards.length === 0 && <p className="muted">Your scorecard is in.</p>}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
