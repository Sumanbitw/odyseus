import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { post, useAct, useGet } from '../api/client';
import type { Notification, Offer, Overview, Role } from '../api/types';
import { Icon, Logo } from './Icon';
import { Avatar } from './ui';
import { ROLE_LABEL, timeAgo } from '../lib/format';
import { NAV, navActive, type NavItem } from '../nav';

function greet() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export { greet };

function itemOn(item: NavItem, path: string, search: string) {
  const due = search.includes('due=1');
  if (item.to.includes('due=1')) return path === '/my-interviews' && due;
  if (item.to === '/my-interviews') return (path === '/my-interviews' || path.startsWith('/my-interviews/')) && !due || (item.match.includes('/calendar') && path.startsWith('/calendar') && !due);
  return navActive(item, path);
}

function Notifications({ onClose }: { onClose: () => void }) {
  const { data } = useGet<{ notifications: Notification[]; unread: number }>('/notifications');
  const readAll = useAct(() => post('/notifications/read-all'));
  return (
    <div className="popover" role="dialog" aria-label="Notifications">
      <header>
        Notifications
        <button className="btn btn-ghost btn-sm" onClick={() => readAll.mutate()}>Mark all read</button>
      </header>
      {data?.notifications.length === 0 && <p className="muted" style={{ padding: 20 }}>You are all caught up.</p>}
      {data?.notifications.map((n) => (
        <Link
          key={n.id}
          to={n.link || '/dashboard'}
          className={`note-item ${n.readAt ? '' : 'unread'}`}
          onClick={() => { post(`/notifications/${n.id}/read`).catch(() => {}); onClose(); }}
        >
          <b>{n.title}</b>
          {n.body && <span>{n.body}</span>}
          <span style={{ display: 'block', marginTop: 2 }}>{timeAgo(n.createdAt)}</span>
        </Link>
      ))}
    </div>
  );
}

function Palette({ role, onClose }: { role: Role; onClose: () => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const items = useMemo(() => {
    const query = q.trim().toLowerCase();
    return NAV[role].filter((n) => !query || n.label.toLowerCase().includes(query));
  }, [q, role]);
  useEffect(() => { setI(0); }, [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowDown') { e.preventDefault(); setI((n) => Math.min(items.length - 1, n + 1)); }
      if (e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
      if (e.key === 'Enter' && items[i]) { nav(items[i].to); onClose(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [i, items, nav, onClose]);
  return (
    <div className="modal-back" style={{ alignItems: 'flex-start' }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search">
        <div style={{ position: 'relative' }}>
          <span style={{ position: 'absolute', left: 16, top: 16, color: 'var(--ink3)' }}><Icon name="search" size={18} /></span>
          <input autoFocus placeholder="Search pages…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search Odyssey" />
        </div>
        <div className="res">
          {items.length === 0 && <p className="muted" style={{ padding: 16 }}>No pages match “{q}”.</p>}
          {items.map((item, k) => (
            <button key={item.label} className={`hit ${k === i ? 'cur' : ''}`} onMouseEnter={() => setI(k)} onClick={() => { nav(item.to); onClose(); }}>
              <Icon name={item.icon} size={16} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <div className="row between small muted" style={{ padding: '8px 14px', borderTop: '1px solid var(--line)' }}>
          <span><kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>Enter</kbd> open</span>
          <span><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState(false);
  const [menu, setMenu] = useState<'new' | 'me' | null>(null);
  const [palette, setPalette] = useState(false);
  const loc = useLocation();
  const noteData = useGet<{ notifications: Notification[]; unread: number }>('/notifications', { refetchInterval: 30000 });
  const overview = useGet<Overview>(user?.role === 'hr_admin' ? '/reports/overview' : null, { refetchInterval: 60000 });
  const offers = useGet<{ offers: Offer[] }>(user && user.role !== 'candidate' && user.role !== 'employee' ? '/offers' : null);
  const mine = useGet<{ interviews: { mySubmitted: boolean; status: string }[] }>(
    user && user.role !== 'candidate' ? '/interviews/mine' : null,
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { setOpen(false); setMenu(null); setNotes(false); }, [loc.pathname, loc.search]);

  if (!user) return null;
  const counts = overview.data?.counts;
  const approvalCount = user.role === 'hr_admin'
    ? (counts?.pendingRequests ?? 0) + (counts?.offersAwaitingApproval ?? 0)
    : (offers.data?.offers ?? []).filter((o) => o.status === 'pending_manager' && o.requesterId === user.id).length;
  const taskCount = user.role === 'hr_admin'
    ? approvalCount + (counts?.rewardsToApprove ?? 0)
    : user.role === 'candidate'
      ? 0
      : (mine.data?.interviews ?? []).filter((i) => !i.mySubmitted && i.status !== 'cancelled').length + approvalCount;

  const badge = (item: NavItem) => {
    if (item.badge === 'approvals') return approvalCount;
    if (item.badge === 'tasks') return taskCount;
    return 0;
  };

  const canCreate = user.role === 'hr_admin' || user.role === 'manager';

  return (
    <div className="app">
      <aside className={`side ${open ? 'open' : ''}`} aria-label="Main navigation">
        <div className="side-head">
          <Link to="/dashboard" className="brand">
            <Logo size={34} />
            <span>Odyssey</span>
          </Link>
        </div>
        <nav className="side-scroll">
          {NAV[user.role].map((item) => {
            const n = badge(item);
            const on = itemOn(item, loc.pathname, loc.search);
            return (
              <NavLink key={item.label} to={item.to} className={() => `nav-item ${on ? 'active' : ''}`} aria-current={on ? 'page' : undefined}>
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
                {n > 0 && <span className="count hot">{n}</span>}
              </NavLink>
            );
          })}
        </nav>
        <div className="side-foot">
          <button className="me-card" onClick={() => setMenu(menu === 'me' ? null : 'me')} aria-label={`Your profile: ${user.name}`}>
            <Avatar name={user.name} size={26} />
            <span className="grow" style={{ minWidth: 0 }}>
              <b className="truncate">{user.name}</b>
              <small className="truncate">{ROLE_LABEL[user.role]}</small>
            </span>
            <Icon name="chevD" size={14} />
          </button>
        </div>
      </aside>
      {open && <div className="side-scrim" onClick={() => setOpen(false)} />}
      <div className="main-col">
        <header className="topbar">
          <button className="btn btn-ghost btn-icon only-sm" aria-label="Open menu" onClick={() => setOpen(true)}><Icon name="menu" size={20} /></button>
          <button className="search-btn" onClick={() => setPalette(true)} aria-label="Search">
            <Icon name="search" size={16} />
            <span>{user.role === 'candidate' ? 'Search pages…' : 'Search pages…'}</span>
            <kbd>Ctrl K</kbd>
          </button>
          <span className="grow" />
          {canCreate && (
            <button className="btn btn-primary btn-md" onClick={() => setMenu(menu === 'new' ? null : 'new')} aria-haspopup="menu">
              <Icon name="plus" size={16} /> <span className="hide-sm">New</span>
            </button>
          )}
          {user.role === 'employee' && (
            <Link className="btn btn-primary btn-md" to="/referrals"><Icon name="send" size={16} /> <span className="hide-sm">Refer someone</span></Link>
          )}
          {user.role === 'candidate' && (
            <Link className="btn btn-primary btn-md" to="/careers"><Icon name="search" size={16} /> <span className="hide-sm">Explore jobs</span></Link>
          )}
          <button className="btn btn-ghost btn-icon bell" aria-label="Notifications" onClick={() => { setNotes((v) => !v); setMenu(null); }}>
            <Icon name="bell" size={19} />
            {noteData.data && noteData.data.unread > 0 && <span className="count" />}
          </button>
          <button className="btn btn-ghost hide-sm" style={{ padding: '0 8px 0 4px', height: 44, boxShadow: 'none' }} onClick={() => setMenu(menu === 'me' ? null : 'me')}>
            <Avatar name={user.name} />
            <span style={{ textAlign: 'left', lineHeight: 1.25 }}>
              <span className="strong small" style={{ display: 'block' }}>{user.name}</span>
              <span className="xs faint" style={{ display: 'block', fontWeight: 500 }}>{ROLE_LABEL[user.role]}</span>
            </span>
            <Icon name="chevD" size={14} />
          </button>
        </header>
        {notes && <Notifications onClose={() => setNotes(false)} />}
        {menu === 'new' && (
          <div className="menu" role="menu">
            <Link to="/requests" onClick={() => setMenu(null)}><Icon name="file" size={16} /><span>Hiring request<small>Ask to hire for a role</small></span></Link>
            {user.role === 'hr_admin' && <Link to="/jobs" onClick={() => setMenu(null)}><Icon name="briefcase" size={16} /><span>Job<small>From an approved request</small></span></Link>}
            <Link to="/candidates" onClick={() => setMenu(null)}><Icon name="user" size={16} /><span>Candidate<small>People already in the pipeline</small></span></Link>
          </div>
        )}
        {menu === 'me' && (
          <div className="menu" role="menu">
            <div style={{ padding: '8px 10px' }}><b>{user.name}</b><div className="small muted">{user.email}</div><div className="small muted">{ROLE_LABEL[user.role]}</div></div>
            <hr />
            <Link to="/profile" onClick={() => setMenu(null)}><Icon name="user" size={16} /> Profile</Link>
            <button onClick={logout}><Icon name="logout" size={16} /> Sign out</button>
          </div>
        )}
        {palette && <Palette role={user.role} onClose={() => setPalette(false)} />}
        <main className="page" key={loc.pathname + loc.search}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
