import { NavLink } from 'react-router-dom';

export function ModuleTabs({ label, tabs }: { label: string; tabs: { to: string; label: string }[] }) {
  return (
    <nav className="modtabs" aria-label={label}>
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end className={({ isActive }) => (isActive ? 'on' : '')}>{t.label}</NavLink>
      ))}
    </nav>
  );
}

export const CANDIDATE_TABS = [
  { to: '/candidates', label: 'All candidates' },
  { to: '/pipeline', label: 'Pipeline board' },
  { to: '/pools', label: 'Talent pools' },
];

export const INTERVIEW_TABS = [
  { to: '/interviews', label: 'Interviews' },
  { to: '/calendar', label: 'Calendar' },
];

export const SETTINGS_TABS = [
  { to: '/settings', label: 'Policies' },
  { to: '/templates', label: 'Email templates' },
  { to: '/automations', label: 'Automations' },
  { to: '/integrations', label: 'Integrations' },
  { to: '/audit', label: 'Audit log' },
];
