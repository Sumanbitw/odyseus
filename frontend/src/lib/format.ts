import type { OfferStatus, RequestStatus, RewardStatus, Stage } from '../api/types';

export const money = (n: number | null | undefined, currency = 'INR') => {
  if (n == null) return '–';
  const code = currency || 'INR';
  return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en', {
    style: 'currency', currency: code, maximumFractionDigits: 0,
  }).format(n);
};

export const dateOnly = (s: string | null | undefined) =>
  s ? new Date(s.length === 10 ? `${s}T00:00:00` : s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '–';

export const dateTime = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '–';

export function timeAgo(s: string): string {
  const diff = (Date.now() - new Date(s).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 14) return `${Math.floor(diff / 86400)}d ago`;
  return dateOnly(s);
}

export const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const ROLE_LABEL = { hr_admin: 'HR Admin', manager: 'Manager', employee: 'Employee', candidate: 'Candidate' } as const;

export const STAGE_LABEL: Record<Stage, string> = {
  applied: 'Applied', screening: 'Screening', shortlisted: 'Shortlisted', interview: 'Interview',
  selected: 'Selected', offered: 'Offered', accepted: 'Accepted', pre_boarding: 'Pre-boarding',
  joined: 'Joined', rejected: 'Rejected', withdrawn: 'Withdrawn',
};

type Tone = 'mint' | 'sky' | 'lav' | 'peach' | 'butter' | 'rose' | 'gray';

export const STAGE_TONE: Record<Stage, Tone> = {
  applied: 'gray', screening: 'sky', shortlisted: 'sky', interview: 'lav', selected: 'butter', offered: 'butter',
  accepted: 'mint', pre_boarding: 'mint', joined: 'mint', rejected: 'rose', withdrawn: 'gray',
};

export const REQUEST_LABEL: Record<RequestStatus, string> = {
  draft: 'Draft', pending_approval: 'Pending approval', approved: 'Approved', rejected: 'Rejected', sent_back: 'Sent back',
};
export const REQUEST_TONE: Record<RequestStatus, Tone> = {
  draft: 'gray', pending_approval: 'butter', approved: 'mint', rejected: 'rose', sent_back: 'peach',
};

export const OFFER_LABEL: Record<OfferStatus, string> = {
  pending_manager: 'Awaiting manager', pending_hr: 'Awaiting HR sign-off', sent: 'Sent to candidate',
  accepted: 'Accepted', declined: 'Declined', expired: 'Expired', rejected: 'Returned', withdrawn: 'Withdrawn',
};
export const OFFER_TONE: Record<OfferStatus, Tone> = {
  pending_manager: 'butter', pending_hr: 'butter', sent: 'sky', accepted: 'mint', declined: 'rose',
  expired: 'gray', rejected: 'rose', withdrawn: 'gray',
};

export const REWARD_LABEL: Record<RewardStatus, string> = {
  none: 'No reward yet', retention_pending: 'Retention pending', eligible: 'Eligible', approved: 'Approved',
  sent_to_payroll: 'Sent to payroll', paid: 'Paid', void: 'Void',
};
export const REWARD_TONE: Record<RewardStatus, Tone> = {
  none: 'gray', retention_pending: 'butter', eligible: 'sky', approved: 'lav', sent_to_payroll: 'peach', paid: 'mint', void: 'rose',
};

export const SOURCE_LABEL: Record<string, string> = { careers_site: 'Careers site', referral: 'Referral', sourced: 'Sourced' };
export const MODE_LABEL: Record<string, string> = { google_meet: 'Google Meet', zoom: 'Zoom', in_person: 'In person' };
export const EMPLOYMENT_LABEL: Record<string, string> = {
  full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract', internship: 'Internship',
};
export const RECOMMENDATION_LABEL: Record<string, string> = {
  strong_yes: 'Strong yes', yes: 'Yes', no: 'No', strong_no: 'Strong no',
};
export const POINT_EVENT_LABEL: Record<string, string> = {
  accepted: 'Accepted', shortlisted: 'Shortlisted', interviewed: 'Interviewed', hired: 'Hired', stayed_on: 'Stayed on',
};

const ACTION_LABELS: Record<string, string> = {
  'request.created': 'Request created', 'request.updated': 'Request edited', 'request.submitted': 'Submitted for approval',
  'request.approve': 'Approved', 'request.reject': 'Rejected', 'request.send_back': 'Sent back',
  'application.created': 'Application received', 'application.screening': 'Moved to screening',
  'application.shortlisted': 'Shortlisted', 'application.rejected': 'Rejected', 'application.selected': 'Selected',
  'application.pre_boarding': 'Pre-boarding started', 'application.joined': 'Joined', 'application.withdrawn': 'Withdrawn',
  'interview.scheduled': 'Interview scheduled', 'interview.cancelled': 'Interview cancelled',
  'interview.rescheduled': 'Interview rescheduled', 'scorecard.submitted': 'Scorecard submitted',
  'offer.drafted': 'Offer drafted', 'offer.manager_approved': 'Manager approved offer', 'offer.sent': 'Offer sent',
  'offer.accepted': 'Offer accepted', 'offer.declined': 'Offer declined', 'offer.rejected': 'Offer returned',
  'offer.withdrawn': 'Offer withdrawn', 'offer.expired': 'Offer expired', 'onboarding.updated': 'Pre-boarding updated',
  'job.created': 'Job created', 'job.active': 'Job published', 'job.paused': 'Job paused', 'job.closed': 'Job closed',
  'job.updated': 'Job edited', 'referral.created': 'Referral submitted', 'referral.duplicate': 'Duplicate referral caught',
  'referral.retention_started': 'Retention countdown started', 'referral.reward_eligible': 'Reward became eligible',
  'referral.reward_approved': 'Reward approved', 'referral.reward_sent_to_payroll': 'Sent to payroll',
  'referral.reward_paid': 'Reward paid', 'referral.reward_void': 'Reward voided',
  'user.created': 'User created', 'user.updated': 'User updated', 'user.registered': 'Candidate registered',
  'settings.updated': 'Settings updated',
};
export const actionLabel = (a: string) => ACTION_LABELS[a] ?? a.replace(/[._]/g, ' ');
