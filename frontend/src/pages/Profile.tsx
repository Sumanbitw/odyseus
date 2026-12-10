import { useAuth } from '../auth/AuthContext';
import { Card, PageHeader } from '../components/ui';
import { Avatar } from '../components/ui';
import { ROLE_LABEL } from '../lib/format';

export function Profile() {
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <div>
      <PageHeader title="My profile" sub="The name and role Odyssey uses for your work." />
      <Card className="card-pad" style={{ maxWidth: 520 }}>
        <div className="row" style={{ gap: 16, marginBottom: 18 }}>
          <Avatar name={user.name} size={64} />
          <div>
            <h2 style={{ fontSize: 22 }}>{user.name}</h2>
            <p className="muted">{ROLE_LABEL[user.role]}{user.department ? ` · ${user.department}` : ''}</p>
          </div>
        </div>
        <dl className="kv">
          <dt>Email</dt><dd>{user.email}</dd>
          <dt>Role</dt><dd>{ROLE_LABEL[user.role]}</dd>
        </dl>
        <button className="btn btn-secondary btn-md" style={{ marginTop: 18 }} onClick={logout}>Sign out</button>
      </Card>
    </div>
  );
}
