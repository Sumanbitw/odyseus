import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useGet } from '../../api/client';
import type { AdminReferral, HiringRequest, MyApplication, Offer } from '../../api/types';
import { Card, Empty, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { Icon, type IconName } from '../../components/Icon';
import { money } from '../../lib/format';

interface Task { id: string; title: string; sub: string; to: string; icon: IconName; pri: 'High' | 'Medium' | 'Low'; kind: string }

export function Tasks() {
  const { user } = useAuth();
  const role = user?.role;
  const hr = role === 'hr_admin';
  const hiring = role === 'hr_admin' || role === 'manager';
  const staff = role !== 'candidate';
  const reqs = useGet<{ requests: HiringRequest[] }>(hiring ? '/requests' : null);
  const offers = useGet<{ offers: Offer[] }>(hiring ? '/offers' : null);
  const refs = useGet<{ referrals: AdminReferral[] }>(hr ? '/referrals' : null);
  const mine = useGet<{ interviews: { id: string; candidateName: string; jobTitle: string; roundName: string; mySubmitted: boolean; status: string }[] }>(staff ? '/interviews/mine' : null);
  const apps = useGet<{ applications: MyApplication[] }>(role === 'candidate' ? '/applications/mine' : null);

  const loading = [reqs, offers, refs, mine, apps].some((q) => q.isLoading);
  if (loading) return <Loading />;
  const err = reqs.error || offers.error || refs.error || mine.error || apps.error;

  const tasks: Task[] = [];
  if (hr) {
    (reqs.data?.requests ?? []).filter((r) => r.status === 'pending_approval').forEach((r) => {
      tasks.push({ id: r.id, title: `Approve “${r.title}”`, sub: `${r.requesterName} · ${r.department}`, to: '/approvals', icon: 'file', pri: 'High', kind: 'Approval' });
    });
  }
  (offers.data?.offers ?? []).forEach((o) => {
    const mineOffer = (o.status === 'pending_manager' && o.requesterId === user?.id) || (o.status === 'pending_hr' && hr && o.managerApprovedBy !== user?.id);
    if (mineOffer) tasks.push({ id: o.id, title: `Offer for ${o.candidateName ?? 'a candidate'}`, sub: `${o.jobTitle ?? 'Role'} · ${money(o.salary, o.currency)}`, to: '/approvals', icon: 'award', pri: 'High', kind: 'Approval' });
  });
  (refs.data?.referrals ?? []).filter((r) => r.rewardStatus === 'eligible').forEach((r) => {
    tasks.push({ id: r.id, title: `Reward for ${r.candidateName}`, sub: `${r.referrerName} · ${r.jobTitle}`, to: '/referral-rewards', icon: 'gift', pri: 'Medium', kind: 'Referral' });
  });
  (mine.data?.interviews ?? []).filter((i) => !i.mySubmitted && i.status !== 'cancelled').forEach((i) => {
    tasks.push({ id: i.id, title: `Feedback · ${i.candidateName}`, sub: `${i.jobTitle} · ${i.roundName}`, to: `/my-interviews/${i.id}`, icon: 'list', pri: i.status === 'completed' ? 'High' : 'Low', kind: 'Interview' });
  });
  (apps.data?.applications ?? []).forEach((a) => {
    if (a.offer?.status === 'sent') tasks.push({ id: a.offer.id, title: `Offer for ${a.jobTitle}`, sub: 'Review and respond', to: '/my-offers', icon: 'award', pri: 'High', kind: 'Offer' });
    a.onboarding.filter((o) => o.status !== 'done' && o.category === 'document').forEach((o) => {
      tasks.push({ id: o.id, title: o.title, sub: a.jobTitle, to: '/my-documents', icon: 'file', pri: 'Medium', kind: 'Document' });
    });
  });

  const order = { High: 0, Medium: 1, Low: 2 };
  tasks.sort((a, b) => order[a.pri] - order[b.pri]);
  const groups = (['High', 'Medium', 'Low'] as const).map((p) => ({ p, label: { High: 'Do first', Medium: 'Do soon', Low: 'When you can' }[p], items: tasks.filter((t) => t.pri === p) }));

  return (
    <div>
      <PageHeader title="My tasks" sub="Everything waiting for you, most important first. Open a task to finish it." />
      <ErrorNote error={err} />
      {tasks.length === 0 && <Card><Empty icon="check" title="You are all caught up">There is nothing waiting for you.</Empty></Card>}
      {groups.map((g) => g.items.length > 0 && (
        <div key={g.p} style={{ marginBottom: 18 }}>
          <p className="xs faint" style={{ letterSpacing: '0.06em', textTransform: 'uppercase', fontWeight: 650, marginBottom: 8 }}>{g.label} · {g.items.length}</p>
          <Card>
            {g.items.map((t) => (
              <Link key={t.id + t.title} className="list-item" to={t.to}>
                <span className={`ic-box ${t.pri === 'High' ? 'accent' : 'brand'}`}><Icon name={t.icon} size={17} /></span>
                <span className="grow"><b style={{ display: 'block' }}>{t.title}</b><span className="small muted">{t.sub}</span></span>
                <span className="badge tone-gray">{t.kind}</span>
              </Link>
            ))}
          </Card>
        </div>
      ))}
    </div>
  );
}
