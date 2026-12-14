import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { homeFor, useAuth } from '../auth/AuthContext';
import { Icon, Logo } from './Icon';

export function PublicNav({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const { user } = useAuth();
  const dark = tone === 'dark';
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); }, [pathname]);
  return (
    <header className={`public-nav ${dark ? 'dark' : 'light'}${open ? ' menu-open' : ''}`}>
      <Link to="/" className="brand">
        <Logo size={38} />
        <div><b>Odyssey</b><span>Talent journeys, made simple</span></div>
      </Link>
      <button
        type="button"
        className="nav-toggle"
        aria-expanded={open}
        aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name={open ? 'x' : 'menu'} size={22} />
      </button>
      <nav className={open ? 'open' : ''}>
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
