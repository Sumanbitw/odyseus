export type Role = 'hr_admin' | 'manager' | 'employee' | 'candidate';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  department?: string | null;
}

export type RequestStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'sent_back';

export interface HiringRequest {
  id: string;
  title: string;
  department: string;
  team: string | null;
  headcount: number;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  budget: number | null;
  targetJoinDate: string | null;
  justification: string | null;
  status: RequestStatus;
  requesterId: string;
  requesterName: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  jobId: string | null;
  jobStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEntry {
  id: number;
  actorName: string;
  action: string;
  entityType?: string;
  entityId?: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export type JobStatus = 'draft' | 'active' | 'paused' | 'closed';

export interface Job {
  id: string;
  requestId: string;
  title: string;
  description: string | null;
  department: string | null;
  location: string | null;
  employmentType: 'full_time' | 'part_time' | 'contract' | 'internship';
  visibility: 'public' | 'internal';
  status: JobStatus;
  openings: number;
  filled: number;
  publishedAt: string | null;
  createdAt: string;
  // staff only
  requesterName?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string;
  applicationCount?: number;
  activeApplicationCount?: number;
}

export type Stage =
  | 'applied' | 'screening' | 'shortlisted' | 'interview' | 'selected' | 'offered'
  | 'accepted' | 'pre_boarding' | 'joined' | 'rejected' | 'withdrawn';

export interface ApplicationRow {
  id: string;
  jobId: string;
  candidateId: string;
  source: 'careers_site' | 'referral' | 'sourced';
  stage: Stage;
  createdAt: string;
  stageChangedAt: string;
  candidateName: string;
  candidateEmail: string;
  headline: string | null;
  jobTitle: string;
  department: string | null;
  referrerName: string | null;
  interviewCount: number;
  rejectionReason: string | null;
}

export interface Scorecard {
  id: string;
  interviewerId: string;
  interviewerName: string;
  rating: number;
  recommendation: 'strong_yes' | 'yes' | 'no' | 'strong_no';
  strengths: string | null;
  concerns: string | null;
  submittedAt: string;
}

export interface Interview {
  id: string;
  applicationId: string;
  roundName: string;
  mode: 'google_meet' | 'zoom' | 'in_person';
  scheduledAt: string;
  durationMin: number;
  location: string | null;
  status: 'scheduled' | 'completed' | 'cancelled';
  panel: { userId: string; name: string; role: Role; submitted: boolean }[];
  panelSize: number;
  submittedCount: number;
  isPanelist: boolean;
  mySubmitted: boolean;
  feedbackComplete: boolean;
  scorecards: Scorecard[];
  scorecardsHidden: boolean;
}

export type OfferStatus =
  | 'pending_manager' | 'pending_hr' | 'sent' | 'accepted' | 'declined' | 'expired' | 'rejected' | 'withdrawn';

export interface Offer {
  id: string;
  applicationId: string;
  salary: number;
  currency: string;
  joiningDate: string | null;
  status: OfferStatus;
  exceptionReason: string | null;
  managerApprovedByName?: string | null;
  hrApprovedByName?: string | null;
  rejectedReason?: string | null;
  expiresAt: string | null;
  createdAt: string;
  candidateName?: string;
  jobTitle?: string;
  managerName?: string;
  requesterId?: string;
  managerApprovedBy?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
}

export interface OnboardingItem {
  id: string;
  category: 'document' | 'verification' | 'equipment' | 'accounts';
  title: string;
  status: 'pending' | 'submitted' | 'done';
  documentName: string | null;
}

export interface ApplicationDetail {
  id: string;
  stage: Stage;
  source: ApplicationRow['source'];
  createdAt: string;
  stageChangedAt: string;
  jobId: string;
  jobTitle: string;
  candidate: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    headline: string | null;
    resumeUrl: string | null;
    resumeFileId: string | null;
    linkedinUrl: string | null;
    currentLocation: string | null;
    currentCtc?: string | null;
    expectedCtc?: string | null;
    noticePeriod?: string | null;
  };
  interviews: Interview[];
  coverNote: string | null;
  resumeUrl: string | null;
  resumeFileId: string | null;
  screeningNotes?: string | null;
  rejectionReason?: string | null;
  selectionExceptionReason?: string | null;
  joinedAt?: string | null;
  job?: { id: string; title: string; openings: number; filled: number; requesterId: string };
  salaryRange?: { min: number | null; max: number | null; currency: string };
  offers?: Offer[];
  onboarding?: OnboardingItem[];
  history?: AuditEntry[];
  referral?: { id: string; status: string; rewardStatus: string; referrerName: string } | null;
  feedback?: { interviews: number; pending: number; complete: boolean };
}

export interface MyApplication {
  id: string;
  jobId: string;
  stage: Stage;
  createdAt: string;
  stageChangedAt: string;
  jobTitle: string;
  department: string | null;
  location: string | null;
  offer: { id: string; salary: number; currency: string; joiningDate: string | null; status: OfferStatus; expiresAt: string | null } | null;
  interviews: { id: string; roundName: string; mode: Interview['mode']; scheduledAt: string; durationMin: number; location: string | null; status: string }[];
  onboarding: OnboardingItem[];
}

export type RewardStatus =
  | 'none' | 'retention_pending' | 'eligible' | 'approved' | 'sent_to_payroll' | 'paid' | 'void';

export interface MyReferral {
  id: string;
  status: 'active' | 'duplicate';
  createdAt: string;
  rewardStatus: RewardStatus;
  rewardAmount: number | null;
  retentionEndsAt: string | null;
  candidateName: string;
  jobTitle: string;
  stage: Stage | 'duplicate';
  points: number;
}

export interface ReferralSummary {
  points: number;
  level: string;
  nextLevel: string | null;
  pointsToNext: number;
  progress: number;
  levels: { name: string; min: number }[];
  pointsTable: Record<string, number>;
  breakdown: { event: string; points: number }[];
  stats: { referrals: number; active: number; hires: number; rewardsPaid: number; rewardsPending: number };
  badges: { id: string; name: string; earned: boolean }[];
}

export interface AdminReferral {
  id: string;
  applicationId: string | null;
  referrerName: string;
  candidateName: string;
  jobTitle: string;
  status: 'active' | 'duplicate';
  rewardStatus: RewardStatus;
  rewardAmount: number | null;
  retentionEndsAt: string | null;
  retentionDaysLeft: number | null;
  applicationStage: Stage | null;
  payoutReference: string | null;
  createdAt: string;
}

export interface Overview {
  counts: {
    pendingRequests: number; activeJobs: number; activeCandidates: number;
    offersAwaitingApproval: number; upcomingInterviews: number; rewardsToApprove: number;
  };
  funnel: { stage: Stage; count: number }[];
  rejected: number;
  withdrawn: number;
  sources: { source: string; applications: number; hires: number }[];
  avgDaysToHire: number;
  offerAcceptanceRate: number | null;
  referrals: { total: number; duplicates: number; hires: number; paid: number; pending: number };
  openings: { openings: number; filled: number };
  recentActivity: AuditEntry[];
}

export interface Notification {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Settings {
  referralRetentionDays: number;
  referralRewardAmount: number;
  offerExpiryDays: number;
  compassEnabled: boolean;
}
