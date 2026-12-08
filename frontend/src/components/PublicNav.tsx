import { Link } from 'react-router-dom';
import { homeFor, useAuth } from '../auth/AuthContext';
import { Logo } from './Icon';

export function PublicNav({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const { user } = useAuth();
  const dark = tone === 'dark';
  return (
    <header className={`public-nav ${dark ? 'dark' : 'light'}`}>
      <Link to="/" className="brand">
        <Logo size={38} />
        <div><b>Odyssey</b><span>Talent journeys, made simple</span></div>
      </Link>
      <nav>
        <Link to="/careers">Open roles</Link>
        {user ? (
          <Link to={homeFor(user.role)} className="btn btn-primary btn-md">Open Odyssey</Link>
        ) : (
          <>
            <Link to="/login">Sign in</Link>
            <Link to="/register" className={`btn btn-md ${dark ? 'btn-secondary on-dark' : 'btn-primary'}`}>Create account</Link>
          </>
        )}
      </nav>
    </header>
  );
}
