import { Link } from 'react-router-dom';
import { useGet } from '../../api/client';
import type { MyApplication } from '../../api/types';
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, StageBadge } from '../../components/ui';
import { MODE_LABEL, OFFER_LABEL, OFFER_TONE, dateTime, money } from '../../lib/format';

function useMine() {
  return useGet<{ applications: MyApplication[] }>('/applications/mine');
}

export function MySchedule() {
  const { data, isLoading, error } = useMine();
  const rows = (data?.applications ?? []).flatMap((a) => a.interviews.map((i) => ({ ...i, jobTitle: a.jobTitle })));
  rows.sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt));
  return (
    <div>
      <PageHeader title="My interviews" sub="Times you have been invited to. Details stay on your application if you need them later." />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {data && rows.length === 0 && <Card><Empty icon="video" title="No interviews yet">When a round is booked it will show up here.</Empty></Card>}
      <Card>
        {rows.map((i) => (
          <div key={i.id} className="list-item">
            <span className="grow"><b style={{ display: 'block' }}>{i.roundName}</b><span className="small muted">{i.jobTitle} · {MODE_LABEL[i.mode]} · {dateTime(i.scheduledAt)}</span></span>
            <Badge tone={i.status === 'scheduled' ? 'sky' : 'gray'}>{i.status}</Badge>
          </div>
        ))}
      </Card>
    </div>
  );
}

export function MyOffers() {
  const { data, isLoading, error } = useMine();
  const rows = (data?.applications ?? []).filter((a) => a.offer);
  return (
    <div>
      <PageHeader title="My offers" sub="Review an offer from your application. You can accept or decline there." actions={<Link className="btn btn-secondary btn-md" to="/my-applications">Open applications</Link>} />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {data && rows.length === 0 && <Card><Empty icon="award" title="No offers yet">If you are selected, the offer will appear here.</Empty></Card>}
      <div className="stack">
        {rows.map((a) => (
          <Card key={a.id} className="card-pad">
            <div className="row between">
              <div><h3 className="card-title">{a.jobTitle}</h3><p className="card-sub">{money(a.offer!.salary, a.offer!.currency)}{a.offer!.joiningDate ? ` · joining ${a.offer!.joiningDate}` : ''}</p></div>
              <Badge tone={OFFER_TONE[a.offer!.status]}>{OFFER_LABEL[a.offer!.status]}</Badge>
            </div>
            <StageBadge stage={a.stage} />
          </Card>
        ))}
      </div>
    </div>
  );
}

export function MyOnboarding() {
  const { data, isLoading, error } = useMine();
  const rows = (data?.applications ?? []).filter((a) => a.onboarding.length > 0 || a.stage === 'pre_boarding' || a.stage === 'accepted' || a.stage === 'joined');
  return (
    <div>
      <PageHeader title="My onboarding" sub="What is left before your first day." />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {data && rows.length === 0 && <Card><Empty icon="flag" title="Nothing to prepare yet">Onboarding starts after you accept an offer.</Empty></Card>}
      {rows.map((a) => (
        <Card key={a.id} style={{ marginBottom: 16 }}>
          <div className="card-head"><div><div className="card-title">{a.jobTitle}</div></div><StageBadge stage={a.stage} /></div>
          {a.onboarding.map((item) => (
            <div key={item.id} className="list-item">
              <span className="grow">{item.title}</span>
              <Badge tone={item.status === 'done' ? 'mint' : 'butter'}>{item.status}</Badge>
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}

export function MyDocuments() {
  const { data, isLoading, error } = useMine();
  const rows = (data?.applications ?? []).flatMap((a) => a.onboarding.filter((o) => o.category === 'document').map((o) => ({ ...o, jobTitle: a.jobTitle })));
  return (
    <div>
      <PageHeader title="My documents" sub="Files asked for before you join. Upload them from My applications." actions={<Link className="btn btn-secondary btn-md" to="/my-applications">Go to applications</Link>} />
      {isLoading && <Loading />}
      <ErrorNote error={error} />
      {data && rows.length === 0 && <Card><Empty icon="file" title="No documents requested">They appear here when pre-boarding starts.</Empty></Card>}
      <Card>
        {rows.map((d) => (
          <div key={d.id} className="list-item">
            <span className="grow"><b style={{ display: 'block' }}>{d.title}</b><span className="small muted">{d.jobTitle}{d.documentName ? ` · ${d.documentName}` : ''}</span></span>
            <Badge tone={d.status === 'done' ? 'mint' : 'butter'}>{d.status}</Badge>
          </div>
        ))}
      </Card>
    </div>
  );
}
