import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, useAct, useGet } from '../../api/client';
import type { Job, MyReferral, ReferralSummary } from '../../api/types';
import { Avatar, Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Tabs } from '../../components/ui';
import { ResumePicker } from '../../components/ResumeFile';
import { EMPTY_PROFILE, ProfileFields, fillDraft, type ProfileDraft } from '../../components/CandidateFields';
import { Icon, type IconName } from '../../components/Icon';
import { EMPLOYMENT_LABEL, POINT_EVENT_LABEL, REWARD_LABEL, REWARD_TONE, STAGE_LABEL, STAGE_TONE, dateOnly, money, timeAgo } from '../../lib/format';
import { useToast } from '../../components/Toast';
import { Stat } from '../../components/ui';

interface Leader { id: string; name: string; department: string | null; points: number; hires: number; level: string }
type Tab = 'jobs' | 'mine' | 'hall' | 'points';

const PATH_TAB: Record<string, Tab> = {
  '/openings': 'jobs', '/referrals': 'jobs', '/my-referrals': 'mine', '/rewards': 'points', '/recognition': 'hall',
};
const TAB_PATH: Record<Tab, string> = { jobs: '/openings', mine: '/my-referrals', hall: '/recognition', points: '/rewards' };
const TAB_COPY: Record<Tab, [string, string]> = {
  jobs: ['Job openings', 'Roles you can refer someone for.'],
  mine: ['My referrals', 'Where each person you referred stands, and the reward if they join and stay.'],
  hall: ['Recognition', 'People whose referrals have hired and stayed.'],
  points: ['My rewards', 'How points, levels and the reward add up.'],
};

export function ReferralPortal() {
  const loc = useLocation();
  const nav = useNavigate();
  const tab = PATH_TAB[loc.pathname] ?? 'jobs';
  const [referring, setReferring] = useState<Job | null>(null);
  const summary = useGet<ReferralSummary>('/referrals/summary');
  const jobs = useGet<{ jobs: Job[] }>('/jobs');
  const mine = useGet<{ referrals: MyReferral[] }>('/referrals/mine');
  const hall = useGet<{ leaderboard: Leader[] }>(tab === 'hall' ? '/referrals/leaderboard' : null);
  const s = summary.data;

  return (
    <div className="section-gap">
      <PageHeader
        title={loc.pathname === '/referrals' ? 'Refer a friend' : TAB_COPY[tab][0]}
        sub={loc.pathname === '/referrals' ? 'Pick an open role and refer someone you would work with again.' : TAB_COPY[tab][1]}
      />
      {s && (
        <div className="grid cols-2">
          <div className="level-card">
            <div className="spread"><span className="row" style={{ gap: 8 }}><Icon name="trophy" size={22} /> Your talent level</span><span>{s.points} points</span></div>
            <div className="big">{s.level}</div>
            <div className="level-bar" aria-label="Progress to next level"><i style={{ width: `${Math.round(s.progress * 100)}%` }} /></div>
            <p style={{ color: 'rgba(255,255,255,.75)' }}>{s.nextLevel ? `${s.pointsToNext} points to ${s.nextLevel}` : 'You have reached the top level. Thank you!'}</p>
            <div className="levels-row">
              {s.levels.map((l) => (
                <span key={l.name} className={`level-pill ${l.name === s.level ? 'now' : s.points >= l.min ? 'reached' : ''}`}>{l.name}</span>
              ))}
            </div>
          </div>
          <div className="section-gap">
            <div className="stat-pair">
              <Stat label="Referrals" value={s.stats.referrals} icon="send" tone="lav" />
              <Stat label="Hired" value={s.stats.hires} icon="check" tone="mint" />
              <Stat label="Rewards paid" value={money(s.stats.rewardsPaid)} icon="wallet" tone="butter" />
              <Stat label="Rewards pending" value={money(s.stats.rewardsPending)} icon="clock" tone="peach" />
            </div>
            <Card className="card-pad">
              <h3 className="card-title" style={{ marginBottom: 10 }}>Badges</h3>
              <div className="badges">
                {s.badges.map((b) => <span key={b.id} className={`badge-chip ${b.earned ? 'earned' : ''}`}><Icon name={b.earned ? 'award' : 'lock'} size={14} />{b.name}</span>)}
              </div>
            </Card>
          </div>
        </div>
      )}

      <Tabs<Tab> value={tab} onChange={(id) => nav(TAB_PATH[id])} tabs={[
        { id: 'jobs', label: 'Browse jobs', count: jobs.data?.jobs.length }, { id: 'mine', label: 'My referrals', count: mine.data?.referrals.length },
        { id: 'hall', label: 'Hall of Fame' }, { id: 'points', label: 'How points work' },
      ]} />

      {tab === 'jobs' && (
        <div className="stack">
          {jobs.isLoading && <Loading />}
          {jobs.data?.jobs.length === 0 && <Card><Empty icon="globe" title="No open jobs right now" /></Card>}
          {jobs.data?.jobs.map((j) => (
            <Card key={j.id} className="job-tile">
              <div>
                <div className="cell-title" style={{ fontSize: 17 }}>{j.title}</div>
                <div className="meta" style={{ marginTop: 4 }}>
                  {j.department && <span><Icon name="briefcase" size={15} />{j.department}</span>}
                  {j.location && <span><Icon name="pin" size={15} />{j.location}</span>}
                  <span>{EMPLOYMENT_LABEL[j.employmentType]}</span>
                  {j.visibility === 'internal' && <Badge tone="lav">Internal</Badge>}
                </div>
              </div>
              <Button icon="send" onClick={() => setReferring(j)}>Refer someone</Button>
            </Card>
          ))}
        </div>
      )}

      {tab === 'mine' && (
        <Card>
          {mine.isLoading && <Loading />}
          {mine.data?.referrals.length === 0 && <Empty icon="gift" title="No referrals yet">Know someone great? Pick a job and refer them in a minute.</Empty>}
          {(mine.data?.referrals.length ?? 0) > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Candidate</th><th>Progress</th><th>Points</th><th>Reward</th><th>Referred</th></tr></thead>
                <tbody>
                  {mine.data?.referrals.map((r) => (
                    <tr key={r.id}>
                      <td><div className="cell-title">{r.candidateName}</div><div className="cell-sub">{r.jobTitle}</div></td>
                      <td>{r.stage === 'duplicate' ? <Badge tone="gray">Duplicate: first referrer got the credit</Badge> : <Badge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</Badge>}</td>
                      <td><b>+{r.points}</b></td>
                      <td>
                        {r.rewardStatus === 'none' ? <span className="muted">–</span> : <Badge tone={REWARD_TONE[r.rewardStatus]}>{REWARD_LABEL[r.rewardStatus]}</Badge>}
                        {r.rewardStatus === 'retention_pending' && <div className="cell-sub">Retention ends {dateOnly(r.retentionEndsAt)}</div>}
                      </td>
                      <td className="muted">{timeAgo(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'hall' && (
        <Card className="card-pad">
          <h3 className="card-title" style={{ marginBottom: 16 }}>Hall of Fame</h3>
          {hall.isLoading && <Loading />}
          {hall.data?.leaderboard.length === 0 && <Empty icon="trophy" title="Be the first on the board" />}
          <div className="hall">
            {hall.data?.leaderboard.map((l, i) => (
              <div className="hall-row" key={l.id}>
                <span className="hall-rank">{i + 1}</span><Avatar name={l.name} />
                <div><div className="cell-title">{l.name}</div><div className="cell-sub">{l.department ?? ''} · {l.level}</div></div>
                <div className="right"><b>{l.points}</b> <span className="muted small">pts · {l.hires} hired</span></div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'points' && s && (
        <div className="grid cols-2">
          <Card className="card-pad">
            <h3 className="card-title" style={{ marginBottom: 14 }}>Points reward quality, not volume</h3>
            <div className="funnel">
              {s.breakdown.map((b) => {
                const max = 200;
                const per: Record<string, number> = { accepted: 10, shortlisted: 25, interviewed: 40, hired: 200, stayed_on: 150 };
                return (
                  <div className="funnel-row" key={b.event}>
                    <span>{POINT_EVENT_LABEL[b.event]}</span>
                    <div className="bar-track"><div className="bar-fill lav" style={{ width: `${(per[b.event] / max) * 100}%` }} /></div>
                    <b className="right" style={{ color: 'var(--lav-ink)' }}>+{per[b.event]}</b>
                  </div>
                );
              })}
            </div>
            <p className="small muted" style={{ marginTop: 14 }}>You have earned {s.points} so far: {s.breakdown.filter((b) => b.points).map((b) => `${POINT_EVENT_LABEL[b.event]} ${b.points}`).join(' · ') || 'nothing yet'}.</p>
          </Card>
          <Card className="card-pad">
            <h3 className="card-title" style={{ marginBottom: 14 }}>Good to know</h3>
            <div className="stack" style={{ gap: 14 }}>
              {([['copy', 'Duplicates are caught', 'The first referrer gets the credit.'], ['lock', 'Private by design', 'You see progress, never salaries or scorecards.'], ['clock', 'Rewards after retention', 'The reward is released once your referral has stayed through the retention period.'], ['wallet', 'Paid exactly once', 'Every payout is approved by HR and audited.']] as [IconName, string, string][]).map(([ic, b, t]) => (
                <div className="feat" key={b}><span className="ic mint"><Icon name={ic} size={22} /></span><span><b>{b}.</b> {t}</span></div>
              ))}
            </div>
          </Card>
        </div>
      )}
      {referring && <ReferModal job={referring} onClose={() => setReferring(null)} />}
    </div>
  );
}

function ReferModal({ job, onClose }: { job: Job; onClose: () => void }) {
  const toast = useToast();
  const [dup, setDup] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft>(EMPTY_PROFILE);
  const [resumeFileId, setResumeFileId] = useState<string | undefined>();
  const [note, setNote] = useState('');
  const refer = useAct(
    (b: Record<string, unknown>) => api<{ duplicate: boolean }>('/referrals', { method: 'POST', body: b }),
    (r) => { if (r.duplicate) setDup(true); else { toast('Referral sent. You earned 10 points.'); onClose(); } },
  );
  if (dup) {
    return (
      <Modal title="Already in the pipeline" onClose={onClose}>
        <div className="stack">
          <div className="hidden-note"><Icon name="copy" size={18} />This person has already been referred or has applied for {job.title}. The first referrer gets the credit.</div>
          <div className="modal-actions"><Button onClick={onClose}>Got it</Button></div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={`Refer someone for ${job.title}`} onClose={onClose} wide>
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        refer.mutate({ jobId: job.id, ...draft, resumeFileId, note: String(f.get('note') || '') || undefined });
      }}>
        <ResumePicker onParsed={(id, extracted) => { setResumeFileId(id); setDraft((d) => fillDraft(d, extracted)); setNote('Filled from the resume. Correct anything that looks wrong.'); }} />
        {note && <p className="small muted">{note}</p>}
        <ProfileFields draft={draft} onChange={(key, value) => setDraft({ ...draft, [key]: value })} />
        <Field label="Why would they be great?"><textarea name="note" rows={3} /></Field>
        <ErrorNote error={refer.error} />
        <div className="modal-actions"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" icon="send" busy={refer.isPending}>Send referral</Button></div>
      </form>
    </Modal>
  );
}
