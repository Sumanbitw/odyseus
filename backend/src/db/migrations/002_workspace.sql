-- Screens that sit beside the hiring journey: talent pools, messages,
-- automations, integrations, the workforce plan, and Compass chat.

CREATE TABLE talent_pools (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  description     text NOT NULL DEFAULT '',
  owner_id        uuid NOT NULL REFERENCES users (id),
  last_contact_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX talent_pools_name_uq ON talent_pools (lower(name));

CREATE TABLE talent_pool_members (
  pool_id      uuid NOT NULL REFERENCES talent_pools (id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES candidates (id) ON DELETE CASCADE,
  added_by     uuid REFERENCES users (id),
  added_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pool_id, candidate_id)
);

CREATE TABLE message_templates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key        text NOT NULL UNIQUE,
  group_name text NOT NULL,
  name       text NOT NULL,
  subject    text NOT NULL,
  body       text NOT NULL,
  active     boolean NOT NULL DEFAULT true,
  version    int NOT NULL DEFAULT 1,
  locale     text NOT NULL DEFAULT 'English',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE outbound_messages (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id    uuid REFERENCES message_templates (id) ON DELETE SET NULL,
  application_id uuid REFERENCES applications (id) ON DELETE SET NULL,
  candidate_id   uuid REFERENCES candidates (id) ON DELETE SET NULL,
  to_email       text NOT NULL,
  to_name        text NOT NULL,
  subject        text NOT NULL,
  status         text NOT NULL CHECK (status IN ('delivered', 'opened', 'failed')),
  tries          int NOT NULL DEFAULT 1 CHECK (tries > 0),
  error          text,
  correlation    text NOT NULL,
  sent_by        uuid REFERENCES users (id) ON DELETE SET NULL,
  sent_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbound_messages_sent_idx ON outbound_messages (sent_at DESC);

CREATE TABLE automations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  trigger     text NOT NULL,
  condition   text NOT NULL DEFAULT 'Always',
  action      text NOT NULL,
  escalate    text NOT NULL DEFAULT '',
  enabled     boolean NOT NULL DEFAULT false,
  runs        int NOT NULL DEFAULT 0,
  last_run_at timestamptz,
  version     int NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE integrations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         text NOT NULL UNIQUE,
  name         text NOT NULL,
  category     text NOT NULL,
  status       text NOT NULL DEFAULT 'available'
               CHECK (status IN ('available', 'connected', 'needs_attention')),
  note         text NOT NULL DEFAULT '',
  last_sync_at timestamptz
);

CREATE TABLE workforce_plan (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department        text NOT NULL,
  fiscal_year       int NOT NULL,
  planned_headcount int NOT NULL CHECK (planned_headcount >= 0),
  occupied          int NOT NULL CHECK (occupied >= 0),
  budget            numeric(14, 2) NOT NULL DEFAULT 0 CHECK (budget >= 0),
  notes             text,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (department, fiscal_year)
);

CREATE TABLE compass_messages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('user', 'assistant')),
  content    text NOT NULL,
  sources    jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX compass_messages_user_idx ON compass_messages (user_id, created_at);

INSERT INTO settings (key, value) VALUES ('compass_enabled', 'true')
ON CONFLICT (key) DO NOTHING;
