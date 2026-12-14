-- Odyssey ATS schema
-- Journey: request -> approve -> publish -> source & screen -> interview -> select & offer -> join
-- Plus: employee referrals with points, levels and a reward lifecycle.

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  name          text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('hr_admin', 'manager', 'employee', 'candidate')),
  department    text,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));

CREATE TABLE candidates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid UNIQUE REFERENCES users (id) ON DELETE SET NULL,
  name       text NOT NULL,
  email      text NOT NULL,
  phone      text,
  headline   text,
  resume_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX candidates_email_uq ON candidates (lower(email));

CREATE TABLE settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

-- 1. Hiring request (raised by a manager, decided by HR Admin: talent + budget together)
CREATE TABLE hiring_requests (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title            text NOT NULL,
  department       text NOT NULL,
  team             text,
  headcount        int NOT NULL DEFAULT 1 CHECK (headcount > 0),
  salary_min       numeric(12, 2),
  salary_max       numeric(12, 2),
  currency         text NOT NULL DEFAULT 'INR',
  budget           numeric(14, 2),
  target_join_date date,
  justification    text,
  status           text NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected', 'sent_back')),
  requester_id     uuid NOT NULL REFERENCES users (id),
  decided_by       uuid REFERENCES users (id),
  decided_at       timestamptz,
  decision_reason  text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_min <= salary_max)
);
CREATE INDEX hiring_requests_requester_idx ON hiring_requests (requester_id);
CREATE INDEX hiring_requests_status_idx ON hiring_requests (status);

-- 3. Job (an approved request turned into a published role)
CREATE TABLE jobs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id      uuid NOT NULL UNIQUE REFERENCES hiring_requests (id),
  title           text NOT NULL,
  description     text,
  department      text,
  location        text,
  employment_type text NOT NULL DEFAULT 'full_time'
                  CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'internship')),
  visibility      text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'internal')),
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'closed')),
  openings        int NOT NULL DEFAULT 1 CHECK (openings > 0),
  filled          int NOT NULL DEFAULT 0 CHECK (filled >= 0),
  created_by      uuid REFERENCES users (id),
  published_at    timestamptz,
  closed_at       timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_status_idx ON jobs (status);

-- 4. One pipeline for every source
CREATE TABLE applications (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id                     uuid NOT NULL REFERENCES jobs (id),
  candidate_id               uuid NOT NULL REFERENCES candidates (id),
  source                     text NOT NULL CHECK (source IN ('careers_site', 'referral', 'sourced')),
  stage                      text NOT NULL DEFAULT 'applied' CHECK (stage IN (
                               'applied', 'screening', 'shortlisted', 'interview', 'selected',
                               'offered', 'accepted', 'pre_boarding', 'joined', 'rejected', 'withdrawn')),
  cover_note                 text,
  resume_url                 text,
  screening_notes            text,
  rejection_reason           text,
  selection_exception_reason text,
  stage_changed_at           timestamptz NOT NULL DEFAULT now(),
  joined_at                  timestamptz,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, candidate_id)
);
CREATE INDEX applications_job_idx ON applications (job_id);
CREATE INDEX applications_stage_idx ON applications (stage);

-- 5. Interviews; every interviewer scores independently
CREATE TABLE interviews (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  round_name    text NOT NULL,
  mode          text NOT NULL CHECK (mode IN ('google_meet', 'zoom', 'in_person')),
  scheduled_at  timestamptz NOT NULL,
  duration_min  int NOT NULL DEFAULT 45,
  location      text,
  status        text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  reminded_at   timestamptz,
  created_by    uuid REFERENCES users (id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX interviews_application_idx ON interviews (application_id);

CREATE TABLE interview_panel (
  interview_id uuid NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users (id),
  PRIMARY KEY (interview_id, user_id)
);

CREATE TABLE scorecards (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interview_id   uuid NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
  interviewer_id uuid NOT NULL REFERENCES users (id),
  rating         int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  recommendation text NOT NULL CHECK (recommendation IN ('strong_yes', 'yes', 'no', 'strong_no')),
  strengths      text,
  concerns       text,
  submitted_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (interview_id, interviewer_id)
);

-- 6. Offers with two keys: manager, then HR Admin
CREATE TABLE offers (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id      uuid NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  salary              numeric(12, 2) NOT NULL CHECK (salary > 0),
  currency            text NOT NULL DEFAULT 'INR',
  joining_date        date,
  status              text NOT NULL DEFAULT 'pending_manager' CHECK (status IN (
                        'pending_manager', 'pending_hr', 'sent', 'accepted', 'declined',
                        'expired', 'rejected', 'withdrawn')),
  exception_reason    text,
  manager_approved_by uuid REFERENCES users (id),
  manager_approved_at timestamptz,
  hr_approved_by      uuid REFERENCES users (id),
  hr_approved_at      timestamptz,
  rejected_reason     text,
  sent_at             timestamptz,
  expires_at          timestamptz,
  responded_at        timestamptz,
  decline_reason      text,
  created_by          uuid REFERENCES users (id),
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX offers_one_live_per_application
  ON offers (application_id) WHERE status IN ('pending_manager', 'pending_hr', 'sent', 'accepted');

-- 7. Joining: pre-boarding checklist
CREATE TABLE onboarding_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  category      text NOT NULL CHECK (category IN ('document', 'verification', 'equipment', 'accounts')),
  title         text NOT NULL,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'done')),
  document_name text,
  completed_at  timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX onboarding_application_idx ON onboarding_items (application_id);

-- Referrals
CREATE TABLE referrals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id           uuid NOT NULL REFERENCES jobs (id),
  referrer_id      uuid NOT NULL REFERENCES users (id),
  candidate_id     uuid NOT NULL REFERENCES candidates (id),
  application_id   uuid REFERENCES applications (id) ON DELETE SET NULL,
  note             text,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'duplicate')),
  duplicate_of     uuid REFERENCES referrals (id),
  reward_amount    numeric(12, 2),
  reward_status    text NOT NULL DEFAULT 'none' CHECK (reward_status IN (
                     'none', 'retention_pending', 'eligible', 'approved', 'sent_to_payroll', 'paid', 'void')),
  retention_ends_at timestamptz,
  reward_approved_by uuid REFERENCES users (id),
  reward_approved_at timestamptz,
  payroll_sent_at  timestamptz,
  paid_at          timestamptz,
  payout_reference text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
-- the first referrer for a candidate + job gets the credit
CREATE UNIQUE INDEX referrals_first_credit_uq ON referrals (job_id, candidate_id) WHERE status = 'active';
CREATE INDEX referrals_referrer_idx ON referrals (referrer_id);

CREATE TABLE point_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id),
  referral_id uuid NOT NULL REFERENCES referrals (id) ON DELETE CASCADE,
  event       text NOT NULL CHECK (event IN ('accepted', 'shortlisted', 'interviewed', 'hired', 'stayed_on')),
  points      int NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referral_id, event) -- each milestone is awarded once
);
CREATE INDEX point_events_user_idx ON point_events (user_id);

CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users (id) ON DELETE CASCADE,
  email      text,
  title      text NOT NULL,
  body       text,
  link       text,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

-- Full audit trail
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users (id) ON DELETE SET NULL,
  actor_name  text,
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   uuid,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_entity_idx ON audit_log (entity_type, entity_id, created_at DESC);

INSERT INTO settings (key, value) VALUES
  ('referral_retention_days', '90'),
  ('referral_reward_amount', '83000'),
  ('offer_expiry_days', '7');
