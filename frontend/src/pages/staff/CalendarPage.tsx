import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useGet } from '../../api/client';
import { ErrorNote, Loading, PageHeader } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { INTERVIEW_TABS, ModuleTabs } from '../../components/ModuleTabs';

interface Ev { id: string; at: string; label: string; to: string; kind: 'interview' | 'offer' }

export function CalendarPage() {
  const { user } = useAuth();
  const hr = user?.role === 'hr_admin';
  const [off, setOff] = useState(0);
  const ints = useGet<{ interviews: { id: string; scheduledAt: string; candidateName: string; roundName: string; status: string; applicationId?: string }[] }>(
    hr ? '/interviews' : '/interviews/mine',
  );
  const base = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + off);
    d.setHours(0, 0, 0, 0);
    return d;
  }, [off]);

  if (ints.isLoading) return <Loading />;
  const events: Ev[] = (ints.data?.interviews ?? [])
    .filter((i) => i.status !== 'cancelled')
    .map((i) => ({ id: i.id, at: i.scheduledAt, label: `${i.candidateName.split(' ')[0]} · ${i.roundName}`, to: hr ? '/interviews' : `/my-interviews/${i.id}`, kind: 'interview' as const }));

  const startPad = (base.getDay() + 6) % 7;
  const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const cells: { date: Date; inMonth: boolean }[] = [];
  for (let i = 0; i < startPad; i++) {
    const d = new Date(base);
    d.setDate(d.getDate() - (startPad - i));
    cells.push({ date: d, inMonth: false });
  }
  for (let n = 1; n <= daysInMonth; n++) cells.push({ date: new Date(base.getFullYear(), base.getMonth(), n), inMonth: true });
  while (cells.length % 7) {
    const d = new Date(base.getFullYear(), base.getMonth(), daysInMonth + (cells.length - startPad - daysInMonth) + 1);
    cells.push({ date: d, inMonth: false });
  }
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const today = new Date();
  const title = base.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <div>
      {hr && <ModuleTabs label="Interviews" tabs={INTERVIEW_TABS} />}
      <PageHeader
        title="Calendar"
        sub="Interviews on the days they happen."
        actions={(
          <div className="row">
            <button className="btn btn-secondary btn-sm" onClick={() => setOff((n) => n - 1)} aria-label="Previous month"><Icon name="chevL" size={16} /></button>
            <button className="btn btn-secondary btn-sm" onClick={() => setOff(0)}>Today</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setOff((n) => n + 1)} aria-label="Next month"><Icon name="chevR" size={16} /></button>
          </div>
        )}
      />
      <ErrorNote error={ints.error} />
      <h2 style={{ fontSize: 18, marginBottom: 12 }}>{title}</h2>
      <div className="cal-scroll">
      <div className="cal" style={{ marginBottom: 6 }}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="cal-dow">{d}</div>)}
      </div>
      <div className="cal">
        {cells.map((c, i) => {
          const ev = events.filter((e) => sameDay(new Date(e.at), c.date));
          return (
            <div key={i} className={`cal-day ${c.inMonth ? '' : 'out'} ${sameDay(c.date, today) ? 'today' : ''}`}>
              <div className="n">{c.date.getDate()}</div>
              {ev.slice(0, 3).map((e) => <Link key={e.id} className={`cal-ev ${e.kind}`} to={e.to}>{e.label}</Link>)}
              {ev.length > 3 && <div className="xs faint">+{ev.length - 3}</div>}
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
}
