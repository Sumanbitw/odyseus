-- Contact and compensation details captured from a résumé, plus the file itself.
-- bytes live here so a résumé can be opened without an external link.

CREATE TABLE resume_files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name   text NOT NULL,
  mime        text NOT NULL,
  bytes       bytea NOT NULL,
  uploaded_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE candidates
  ADD COLUMN linkedin_url     text,
  ADD COLUMN current_ctc      text,
  ADD COLUMN expected_ctc     text,
  ADD COLUMN notice_period    text,
  ADD COLUMN current_location text,
  ADD COLUMN resume_file_id   uuid REFERENCES resume_files (id) ON DELETE SET NULL;

ALTER TABLE applications
  ADD COLUMN resume_file_id uuid REFERENCES resume_files (id) ON DELETE SET NULL;
