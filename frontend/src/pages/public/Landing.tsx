import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Logo, type IconName } from '../../components/Icon';
import { JourneyPath, smooth } from '../../components/Journey';
import { PublicNav } from '../../components/PublicNav';

const J = [
  { label: 'Request', x: 80, y: 230 }, { label: 'Approve', x: 340, y: 130 }, { label: 'Publish', x: 610, y: 205 },
  { label: 'Interview', x: 880, y: 95 }, { label: 'Offer', x: 1150, y: 175 }, { label: 'Join', x: 1460, y: 70 },
];

const PAINS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'mail', title: 'Hiring starts in inboxes', text: 'Requests, budgets and approvals live in email threads and spreadsheets.' },
  { icon: 'grid', title: 'One screen for everyone', text: 'Managers, employees and candidates get the same cluttered tool, or none at all.' },
  { icon: 'users', title: 'The loudest voice wins', text: "Interviewers see each other's scores before they form their own view." },
  { icon: 'gift', title: 'Referrals disappear', text: 'Employees never hear back. Rewards are tracked by hand, paid late or paid twice.' },
  { icon: 'clock', title: 'Candidates left waiting', text: 'No clear view of their status, interviews, offer or what to bring on day one.' },
  { icon: 'flag', title: 'It stops at the offer', text: 'Joining, onboarding and filled vacancies are tracked somewhere else.' },
];

const ROLES: { icon: IconName; title: string; text: string; bg: string; ink: string }[] = [
  { icon: 'shield', title: 'HR Admin', text: 'Runs hiring end to end: approvals, budgets, offers and rewards.', bg: 'var(--mint)', ink: 'var(--mint-ink)' },
  { icon: 'briefcase', title: 'Manager', text: 'Raises requests, interviews, selects and approves offers.', bg: 'var(--sky)', ink: 'var(--sky-ink)' },
  { icon: 'user', title: 'Employee', text: 'Refers friends, earns rewards and joins interview panels.', bg: 'var(--lav)', ink: 'var(--lav-ink)' },
  { icon: 'route', title: 'Candidate', text: 'Applies, interviews, accepts offers and uploads documents.', bg: 'var(--peach)', ink: 'var(--peach-ink)' },
];

const OFFERS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'check', title: "Approved before it's posted", text: 'Every job starts as a request with headcount, salary range and budget.' },
  { icon: 'inbox', title: 'One pipeline, every source', text: 'Careers site, referrals and sourced résumés in one place.' },
  { icon: 'eyeoff', title: 'Fair, independent feedback', text: 'Scorecards stay hidden until you submit your own.' },
  { icon: 'award', title: 'Offers with two keys', text: 'The manager approves, then HR Admin signs off the budget.' },
  { icon: 'chart', title: 'Answers, not spreadsheets', text: 'Live reports and a full audit trail.' },
];

const STEPS: { n: string; who: string; icon: IconName; d: string; t: string[]; s: string }[] = [
  { n: 'Request', who: 'Manager', icon: 'file', d: 'Raise a hiring request with role, team, headcount, salary range, budget and target joining date.', t: ['Save as draft, submit when ready', 'Business justification captured', 'HR Admin notified instantly'], s: 'Draft → Pending approval' },
  { n: 'Approve', who: 'HR Admin', icon: 'shield', d: 'Talent and budget approved together, in one place. Send back or reject, always with a reason.', t: ['Full decision history', 'No separate finance tool', 'Requester told the outcome'], s: 'Pending approval → Approved' },
  { n: 'Publish', who: 'HR Admin', icon: 'globe', d: 'Turn the approved request into a job and publish it to your careers site and the employee referral board.', t: ['Public or internal only', 'Pause or close any time', 'Job boards via integrations'], s: 'Draft → Active' },
  { n: 'Source & screen', who: 'Candidates · Employees · HR', icon: 'inbox', d: 'Applications, referrals and sourced résumés land in one pipeline. Review and shortlist in a click.', t: ['Duplicate profiles flagged', 'Optional assessments', 'Candidates emailed automatically'], s: 'Applied → Screening → Shortlisted' },
  { n: 'Interview', who: 'HR Admin · Interview panel', icon: 'video', d: 'Book rounds on Google Meet, Zoom or in person. Every interviewer scores independently.', t: ['Invite previewed before sending', 'Feedback hidden until you submit', 'Reminders sent automatically'], s: 'Shortlisted → Interview' },
  { n: 'Select & offer', who: 'Manager → HR Admin', icon: 'award', d: 'Select once all feedback is in. The offer needs the manager and HR Admin to approve; the candidate accepts online.', t: ['Exceptions need a recorded reason', 'Two-step offer approval', 'Offer expires after 7 days by default'], s: 'Selected → Offered → Accepted' },
  { n: 'Join', who: 'HR Admin · Candidate', icon: 'flag', d: 'Collect documents, run checks, arrange laptop and accounts. Confirm joining and the vacancy fills itself.', t: ['Pre-boarding checklist', 'Background verification tracked', 'Job closes when every seat is filled'], s: 'Pre-boarding → Joined' },
];

const POINTS: [string, number][] = [['Accepted', 10], ['Shortlisted', 25], ['Interviewed', 40], ['Hired', 200], ['Stayed on', 150]];

function StepWalk() {
  const [i, setI] = useState(0);
  const s = STEPS[i];
  const xs = STEPS.map((_, k) => 6 + (k * 88) / (STEPS.length - 1));
  const ys = [120, 62, 108, 48, 100, 56, 92];
  const pts = STEPS.map((_, k) => [xs[k] * 10, ys[k]] as [number, number]);
  return (
    <div>
      <div className="walk">
        <svg viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true">
          <path d={smooth(pts)} className="j-dots light" vectorEffect="non-scaling-stroke" />
        </svg>
        {STEPS.map((st, k) => (
          <button
            key={st.n}
            className={`walk-step ${k === i ? 'cur' : k < i ? 'done' : ''}`}
            style={{ left: `${xs[k]}%` }}
            onClick={() => setI(k)}
            aria-label={`Step ${k + 1}: ${st.n}`}
            aria-pressed={k === i}
          >
            <span className="walk-dot" style={{ top: ys[k] }}><Icon name={st.icon} size={24} /></span>
            <span className="walk-lbl"><b>{st.n}</b><small>{st.who.split(' · ')[0].split(' → ')[0]}</small></span>
          </button>
        ))}
      </div>
      <div className="walk-detail card" aria-live="polite" key={i}>
        <div>
          <p className="kicker">Step {i + 1} of {STEPS.length}</p>
          <h3>{s.n}</h3>
          <span className="who"><Icon name="user" size={15} />{s.who}</span>
        </div>
        <p className="desc">{s.d}</p>
        <div>
          <ul className="tags">
            {s.t.map((x) => (<li key={x}><i><Icon name="check" size={14} /></i>{x}</li>))}
          </ul>
          <p className="small muted" style={{ marginTop: 14 }}>Status <b style={{ color: 'var(--ink2)' }}>{s.s}</b></p>
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
        <button className="btn btn-secondary btn-sm" disabled={i === 0} onClick={() => setI(i - 1)}><Icon name="chevL" size={16} /> Previous</button>
        <button className="btn btn-secondary btn-sm" disabled={i === STEPS.length - 1} onClick={() => setI(i + 1)}>Next <Icon name="chevR" size={16} /></button>
      </div>
    </div>
  );
}

export function Landing() {
  return (
    <div className="landing">
      <section className="dark-bg hero">
        <PublicNav tone="dark" />
        <div className="container hero-inner">
          <h1>The complete talent journey,<br />in one calm place.</h1>
          <p className="lede">
            From “we need someone” to their first day: requests, jobs, interviews, offers, joining and referrals on one platform.
          </p>
          <div className="row" style={{ marginTop: 28 }}>
            <Link to="/careers" className="btn btn-primary btn-md">Browse open roles <Icon name="chevR" size={18} /></Link>
            <Link to="/login" className="btn btn-secondary on-dark btn-md">Sign in to Odyssey</Link>
          </div>
        </div>
        <div className="container"><JourneyPath points={J} dark /></div>
      </section>

      <section className="band">
        <div className="container">
          <h2 className="t2">A traditional ATS tracks applicants.<br /><span className="soft">Hiring needs the whole journey.</span></h2>
          <div className="grid cols-3 pains">
            {PAINS.map((p) => (
              <div className="card pain" key={p.title}>
                <span className="ic peach"><Icon name={p.icon} size={26} /></span>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="band alt">
        <div className="container">
          <h2 className="t2">One platform. Four roles. One hiring journey.</h2>
          <p className="sub">Everyone sees exactly what they need, and nothing more.</p>
          <div className="offer-layout">
            <div className="quad">
              {ROLES.map((r) => (
                <div className="role" key={r.title} style={{ background: r.bg }}>
                  <span className="ic" style={{ color: r.ink }}><Icon name={r.icon} size={26} /></span>
                  <h3 style={{ color: r.ink }}>{r.title}</h3>
                  <p>{r.text}</p>
                </div>
              ))}
              <div className="hub"><Logo size={84} /></div>
            </div>
            <ul className="offer-list">
              {OFFERS.map((o) => (
                <li key={o.title}>
                  <span className="ic round"><Icon name={o.icon} size={24} /></span>
                  <div><h3>{o.title}</h3><p>{o.text}</p></div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="container">
          <h2 className="t2">From request to first day, in seven steps.</h2>
          <p className="sub">Click any step to walk through the journey.</p>
          <StepWalk />
        </div>
      </section>

      <section className="band alt">
        <div className="container">
          <h2 className="t2">Turn every employee into a talent scout.</h2>
          <p className="sub">A referral portal people enjoy, and reward management HR can trust.</p>
          <div className="grid cols-2" style={{ marginTop: 32 }}>
            <div className="card card-pad stack" style={{ gap: 22 }}>
              <div className="row"><span className="ic lav big"><Icon name="send" size={28} /></span><div><h3 className="big-h">Referral portal</h3><p className="muted">For every employee</p></div></div>
              <div className="flow">
                <span><Icon name="search" size={18} />Browse jobs</span><em>→</em><span><Icon name="send" size={18} />Refer in a minute</span><em>→</em><span><Icon name="route" size={18} />Track progress</span>
              </div>
              <div>
                <p className="lab">Points reward quality, not volume</p>
                <div className="stack" style={{ gap: 9 }}>
                  {POINTS.map(([n, v]) => (
                    <div className="funnel-row" key={n} style={{ gridTemplateColumns: '110px minmax(0,1fr) 54px' }}>
                      <span>{n}</span><div className="bar-track"><div className="bar-fill lav" style={{ width: `${v / 2}%` }} /></div><b style={{ color: 'var(--lav-ink)' }}>+{v}</b>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="lab">Talent levels to climb <small className="muted">· plus badges and a Hall of Fame</small></p>
                <div className="row">
                  {['Spotter', 'Scout', 'Champion', 'Ambassador'].map((l, k) => (<span key={l} className="row" style={{ gap: 8 }}>{k > 0 && <span className="muted">→</span>}<span className="badge tone-butter">{l}</span></span>))}
                </div>
              </div>
            </div>
            <div className="card card-pad stack" style={{ gap: 22 }}>
              <div className="row"><span className="ic mint big"><Icon name="gift" size={28} /></span><div><h3 className="big-h">Referral management</h3><p className="muted">For HR Admin</p></div></div>
              <div className="life">
                {([['clock', 'Retention pending'], ['check', 'Eligible'], ['shield', 'Approved'], ['wallet', 'Sent to payroll'], ['star', 'Paid']] as [IconName, string][]).map(([ic, l], k) => (
                  <div key={l} className={k === 4 ? 'cur' : 'done'}><i><Icon name={ic} size={18} /></i>{l}</div>
                ))}
              </div>
              <p className="small muted" style={{ textAlign: 'center' }}>The retention countdown starts on joining: 90 days by default, set by you.</p>
              <div className="stack" style={{ gap: 14 }}>
                {([['copy', 'Duplicates caught.', 'The first referrer gets the credit.'], ['lock', 'Private by design.', 'Employees never see salaries or scorecards.'], ['wallet', 'Paid exactly once.', 'Every payout approved and audited.'], ['chart', 'See what works.', 'Referral performance in your reports.']] as [IconName, string, string][]).map(([ic, b, t]) => (
                  <div className="feat" key={b}><span className="ic mint"><Icon name={ic} size={22} /></span><span><b>{b}</b> {t}</span></div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="dark-bg closing">
        <div className="container">
          <h2>Let's begin your Odyssey.</h2>
          <p className="lede">One calm place for every hire, from request to first day.</p>
          <div className="closing-grid">
            <div className="wins">
              {['Every hire approved and on budget.', 'Every interview judged fairly.', 'Every candidate kept in the loop.', 'Every referral rewarded, once and on time.'].map((w) => (
                <div key={w}><i><Icon name="check" size={24} /></i>{w}</div>
              ))}
            </div>
            <div className="start">
              <h3>How we get started</h3>
              <ol>
                {[['Discover', 'Map your hiring stages, approvals and referral policy.'], ['Configure', 'Set up stages, scorecards, templates and rewards.'], ['Pilot', 'Go live with one team and refine together.'], ['Roll out', 'Bring every team onto one hiring journey.']].map(([b, t], k) => (
                  <li key={b}><i>{k + 1}</i><div><b>{b}</b><span>{t}</span></div></li>
                ))}
              </ol>
            </div>
          </div>
          <div className="thanks">
            <div className="brand"><Logo size={48} /><div><b>Odyssey</b><span>Talent journeys, made simple</span></div></div>
            <div className="row">
              <Link to="/register" className="btn btn-primary btn-md">Create a candidate account</Link>
              <Link to="/login" className="btn btn-secondary on-dark btn-md">Staff sign in</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
