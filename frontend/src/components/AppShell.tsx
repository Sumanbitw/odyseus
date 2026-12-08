import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { post, useAct, useGet } from '../api/client';
import type { Notification, Role } from '../api/types';
import { Icon, Logo, type IconName } from './Icon';
import { Avatar } from './ui';
import { ROLE_LABEL, timeAgo } from '../lib/format';

interface NavItem { to: string; label: string; icon: IconName; badge?: string }
interface NavGroup { title: string; items: NavItem[] }

const NAV: Record<Role, NavGroup[]> = {
  hr_admin: [
    { title: 'Overview', items: [{ to: '/dashboard', label: 'Dashboard', icon: 'chart' }] },
    {
      title: 'Hiring',
      items: [
        { to: '/requests', label: 'Requests', icon: 'file', badge: 'pendingRequests' },
        { to: '/jobs', label: 'Jobs', icon: 'globe' },
        { to: '/pipeline', label: 'Pipeline', icon: 'inbox' },
        { to: '/interviews', label: 'Interviews', icon: 'video' },
        { to: '/offers', label: 'Offers', icon: 'award', badge: 'offersAwaitingApproval' },
      ],
    },
    {
      title: 'Referrals',
      items: [
        { to: '/referral-rewards', label: 'Rewards', icon: 'wallet', badge: 'rewardsToApprove' },
        { to: '/referrals', label: 'Referral portal', icon: 'gift' },
      ],
    },
    {
      title: 'Workspace',
      items: [
        { to: '/my-interviews', label: 'My interviews', icon: 'calendar' },
        { to: '/team', label: 'Team', icon: 'users' },
        { to: '/settings', label: 'Settings', icon: 'settings' },
        { to: '/audit', label: 'Audit log', icon: 'history' },
      ],
    },
  ],
  manager: [
    { title: 'Overview', items: [{ to: '/dashboard', label: 'Dashboard', icon: 'home' }] },
    {
      title: 'Hiring',
      items: [
        { to: '/requests', label: 'My requests', icon: 'file' },
        { to: '/jobs', label: 'My jobs', icon: 'globe' },
        { to: '/pipeline', label: 'Candidates', icon: 'inbox' },
        { to: '/offers', label: 'Offers', icon: 'award' },
      ],
    },
    {
      title: 'Workspace',
      items: [
        { to: '/my-interviews', label: 'My interviews', icon: 'calendar' },
        { to: '/referrals', label: 'Referral portal', icon: 'gift' },
      ],
    },
  ],
  employee: [
    {
      title: 'Workspace',
      items: [
        { to: '/referrals', label: 'Referral portal', icon: 'gift' },
        { to: '/my-interviews', label: 'My interviews', icon: 'calendar' },
      ],
    },
  ],
  candidate: [
    {
      title: 'My journey',
      items: [
        { to: '/my-applications', label: 'My applications', icon: 'route' },
        { to: '/careers', label: 'Open roles', icon: 'search' },
      ],
    },
  ],
};

function Notifications({ onClose }: { onClose: () => void }) {
  const { data } = useGet<{ notifications: Notification[]; unread: number }>('/notifications');
  const readAll = useAct(() => post('/notifications/read-all'));
  return (
    <div className="popover">
      <header>
        Notifications
        <button className="btn btn-ghost btn-sm" onClick={() => readAll.mutate()}>Mark all read</button>
      </header>
      {data?.notifications.length === 0 && <p className="muted" style={{ padding: 20 }}>You are all caught up.</p>}
      {data?.notifications.map((n) => (
        <Link
          key={n.id}
          to={n.link || '#'}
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

export function AppShell() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const loc = useLocation();
  const { data: notes } = useGet<{ unread: number }>('/notifications', { refetchInterval: 30000 });
  const { data: overview } = useGet<{ counts: Record<string, number> }>(user?.role === 'hr_admin' ? '/reports/overview' : null, { refetchInterval: 60000 });
  if (!user) return null;

  return (
    <div className="shell">
      <aside className={`side ${open ? 'open' : ''}`}>
        <Link to="/" className="brand">
          <Logo size={38} />
          <div><b>Odyssey</b><span>Talent journeys, made simple</span></div>
        </Link>
        {NAV[user.role].map((g) => (
          <div key={g.title} className="nav" onClick={() => setOpen(false)}>
            <div className="nav-group">{g.title}</div>
            {g.items.map((i) => {
              const count = i.badge ? overview?.counts?.[i.badge] : 0;
              return (
                <NavLink key={i.to} to={i.to} className={({ isActive }) => (isActive ? 'active' : '')}>
                  <Icon name={i.icon} size={19} /> {i.label}
                  {count ? <span className="dot">{count}</span> : null}
                </NavLink>
              );
            })}
          </div>
        ))}
        {showNotes && <Notifications onClose={() => setShowNotes(false)} />}
        <div className="side-foot">
          <Avatar name={user.name} />
          <div className="me"><b>{user.name}</b><span>{ROLE_LABEL[user.role]}</span></div>
          <button className="icon-btn bell" aria-label="Notifications" onClick={() => setShowNotes((v) => !v)}>
            <Icon name="bell" />
            {notes && notes.unread > 0 && <span className="count">{notes.unread}</span>}
          </button>
          <button className="icon-btn" aria-label="Sign out" onClick={logout}><Icon name="logout" /></button>
        </div>
      </aside>
      <div>
        <div className="topbar">
          <button className="icon-btn" aria-label="Menu" onClick={() => setOpen((v) => !v)}><Icon name="menu" /></button>
          <Logo size={28} /><b>Odyssey</b>
        </div>
        <main className="main" key={loc.pathname}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
