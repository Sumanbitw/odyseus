import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../../auth/AuthContext';
import { Logo } from '../../components/Icon';
import { Button, ErrorNote, Field } from '../../components/ui';

const DEMO = [
  ['HR Admin', 'hr@odyssey.test'],
  ['Manager', 'manager@odyssey.test'],
  ['Employee', 'employee@odyssey.test'],
  ['Candidate', 'candidate@odyssey.test'],
] as const;

function Art({ title, text }: { title: string; text: string }) {
  return (
    <aside className="auth-art">
      <Link to="/" className="brand" style={{ padding: 0 }}>
        <Logo size={44} />
        <div><b style={{ fontSize: 26 }}>Odyssey</b><span>Talent journeys, made simple</span></div>
      </Link>
      <div><h2>{title}</h2><p>{text}</p></div>
      <p style={{ fontSize: 14 }}>The complete talent journey, in one calm place.</p>
    </aside>
  );
}

function useAfterAuth() {
  const loc = useLocation();
  const nav = useNavigate();
  return (role: Parameters<typeof homeFor>[0]) => {
    const from = (loc.state as { from?: string } | null)?.from;
    nav(from ?? homeFor(role), { replace: true });
  };
}

export function Login() {
  const { user, login } = useAuth();
  const after = useAfterAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={homeFor(user.role)} replace />;

  return (
    <div className="auth-wrap">
      <Art title="Welcome back to your journey." text="Requests, interviews, offers and referrals, all in one place." />
      <div className="auth-form">
        <form
          className="auth-card"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true); setError(undefined);
            try { after((await login(email, password)).role); } catch (err) { setError(err); setBusy(false); }
          }}
        >
          <div><h1>Sign in</h1><p className="muted" style={{ marginTop: 6 }}>Staff and candidates use the same door.</p></div>
          <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="username" /></Field>
          <Field label="Password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></Field>
          <ErrorNote error={error} />
          <Button type="submit" busy={busy}>Sign in</Button>
          {import.meta.env.DEV && (
            <div className="demo-box">
              <b>Demo accounts · password Odyssey123!</b>
              <div className="demo-chips">
                {DEMO.map(([label, mail]) => (
                  <button type="button" key={mail} onClick={() => { setEmail(mail); setPassword('Odyssey123!'); }}>{label}</button>
                ))}
              </div>
            </div>
          )}
          <p className="muted small">New candidate? <Link to="/register">Create an account</Link></p>
        </form>
      </div>
    </div>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const after = useAfterAuth();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={homeFor(user.role)} replace />;

  return (
    <div className="auth-wrap">
      <Art title="Begin your Odyssey." text="Apply once, follow every step, and know exactly what happens next." />
      <div className="auth-form">
        <form
          className="auth-card"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true); setError(undefined);
            try {
              const u = await register({
                name: String(f.get('name')), email: String(f.get('email')), password: String(f.get('password')),
                phone: String(f.get('phone') || '') || undefined,
              });
              after(u.role);
            } catch (err) { setError(err); setBusy(false); }
          }}
        >
          <div><h1>Create your account</h1><p className="muted" style={{ marginTop: 6 }}>For candidates. Employees get their access from HR.</p></div>
          <Field label="Full name"><input name="name" required minLength={2} autoFocus /></Field>
          <Field label="Email"><input name="email" type="email" required autoComplete="username" /></Field>
          <Field label="Phone (optional)"><input name="phone" /></Field>
          <Field label="Password" hint="At least 8 characters"><input name="password" type="password" required minLength={8} autoComplete="new-password" /></Field>
          <ErrorNote error={error} />
          <Button type="submit" busy={busy}>Create account</Button>
          <p className="muted small">Already registered? <Link to="/login">Sign in</Link></p>
        </form>
      </div>
    </div>
  );
}
