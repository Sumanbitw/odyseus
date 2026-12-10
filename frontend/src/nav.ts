import type { Role } from './api/types';
import type { IconName } from './components/Icon';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Paths that keep this item highlighted, including the primary `to`. */
  match: string[];
  badge?: 'tasks' | 'approvals';
}

export const NAV: Record<Role, NavItem[]> = {
  hr_admin: [
    { to: '/dashboard', label: 'Dashboard', icon: 'home', match: ['/dashboard'] },
    { to: '/requests', label: 'Hiring requests', icon: 'file', match: ['/requests'] },
    { to: '/jobs', label: 'Jobs', icon: 'briefcase', match: ['/jobs'] },
    { to: '/candidates', label: 'Candidates', icon: 'users', match: ['/candidates', '/pipeline', '/pools'] },
    { to: '/interviews', label: 'Interviews', icon: 'video', match: ['/interviews', '/calendar'] },
    { to: '/offers', label: 'Offers', icon: 'award', match: ['/offers'] },
    { to: '/onboarding', label: 'Onboarding', icon: 'flag', match: ['/onboarding'] },
    { to: '/referral-rewards', label: 'Referral management', icon: 'gift', match: ['/referral-rewards'] },
    { to: '/approvals', label: 'Approvals', icon: 'check', match: ['/approvals'], badge: 'approvals' },
    { to: '/tasks', label: 'My tasks', icon: 'list', match: ['/tasks'], badge: 'tasks' },
    { to: '/plan', label: 'Workforce plan', icon: 'chart', match: ['/plan'] },
    { to: '/compass', label: 'Ask Compass', icon: 'sparkle', match: ['/compass'] },
    { to: '/reports', label: 'Reports', icon: 'chart', match: ['/reports'] },
    { to: '/settings', label: 'Settings', icon: 'settings', match: ['/settings', '/templates', '/automations', '/integrations', '/audit', '/team'] },
  ],
  manager: [
    { to: '/dashboard', label: 'Dashboard', icon: 'home', match: ['/dashboard'] },
    { to: '/requests', label: 'Hiring requests', icon: 'file', match: ['/requests'] },
    { to: '/jobs', label: 'My job openings', icon: 'briefcase', match: ['/jobs'] },
    { to: '/candidates', label: 'Candidates', icon: 'users', match: ['/candidates', '/pipeline', '/pools'] },
    { to: '/compass', label: 'Ask Compass', icon: 'sparkle', match: ['/compass'] },
    { to: '/my-interviews', label: 'Interviews', icon: 'video', match: ['/my-interviews', '/calendar'] },
    { to: '/my-interviews', label: 'Interview feedback', icon: 'list', match: [] },
    { to: '/approvals', label: 'Offer approvals', icon: 'award', match: ['/approvals', '/offers'], badge: 'approvals' },
    { to: '/openings', label: 'Refer a friend', icon: 'send', match: ['/openings', '/referrals', '/my-referrals', '/rewards', '/recognition'] },
    { to: '/tasks', label: 'My tasks', icon: 'list', match: ['/tasks'], badge: 'tasks' },
  ],
  employee: [
    { to: '/dashboard', label: 'Dashboard', icon: 'home', match: ['/dashboard'] },
    { to: '/openings', label: 'Job openings', icon: 'briefcase', match: ['/openings'] },
    { to: '/referrals', label: 'Refer a friend', icon: 'send', match: ['/referrals'] },
    { to: '/my-referrals', label: 'My referrals', icon: 'gift', match: ['/my-referrals'] },
    { to: '/rewards', label: 'My rewards', icon: 'wallet', match: ['/rewards'] },
    { to: '/recognition', label: 'Recognition', icon: 'star', match: ['/recognition'] },
    { to: '/my-interviews', label: 'Assigned interviews', icon: 'video', match: ['/my-interviews'] },
    { to: '/tasks', label: 'My tasks', icon: 'list', match: ['/tasks'], badge: 'tasks' },
  ],
  candidate: [
    { to: '/dashboard', label: 'Dashboard', icon: 'home', match: ['/dashboard'] },
    { to: '/careers', label: 'Explore jobs', icon: 'search', match: ['/careers'] },
    { to: '/my-applications', label: 'My applications', icon: 'route', match: ['/my-applications'] },
    { to: '/profile', label: 'My profile', icon: 'user', match: ['/profile'] },
    { to: '/my-schedule', label: 'My interviews', icon: 'video', match: ['/my-schedule'] },
    { to: '/my-offers', label: 'My offers', icon: 'award', match: ['/my-offers'] },
    { to: '/my-onboarding', label: 'My onboarding', icon: 'flag', match: ['/my-onboarding'] },
    { to: '/my-documents', label: 'My documents', icon: 'file', match: ['/my-documents'] },
  ],
};

export function navActive(item: NavItem, path: string) {
  return item.match.some((m) => path === m || path.startsWith(`${m}/`));
}
