-- Reuse the registration email outbox for per-account activation messages.
-- Failed terminal rows are used for expired or already-consumed activation links;
-- ciphertext is cleared so an unusable token is no longer retained.
ALTER TABLE registration_email_outbox
  DROP CONSTRAINT registration_email_outbox_school_id_key,
  DROP CONSTRAINT registration_email_outbox_status_check,
  DROP CONSTRAINT registration_email_outbox_check,
  DROP CONSTRAINT registration_email_outbox_check1,
  ADD COLUMN email_type varchar(32) NOT NULL DEFAULT 'school_registration'
    CHECK (email_type IN ('school_registration','student_activation'));

ALTER TABLE registration_email_outbox
  ADD CONSTRAINT registration_email_outbox_status_check
    CHECK (status IN ('pending','sending','sent','failed')),
  ADD CONSTRAINT registration_email_outbox_state_check CHECK (
    (status='sent' AND sent_at IS NOT NULL AND encrypted_payload IS NULL)
    OR (status='failed' AND sent_at IS NULL AND encrypted_payload IS NULL)
    OR (status IN ('pending','sending') AND sent_at IS NULL AND encrypted_payload IS NOT NULL)
  );

CREATE INDEX registration_email_outbox_user_idx
  ON registration_email_outbox(school_id,user_id,created_at DESC);

CREATE TABLE student_activation_tokens (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id) ON DELETE CASCADE,
  FOREIGN KEY(school_id,user_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE,
  CHECK(expires_at > created_at)
);

CREATE INDEX student_activation_tokens_expiry_idx
  ON student_activation_tokens(expires_at) WHERE used_at IS NULL;
