-- Reuse the existing encrypted notification outbox for staff activation.
ALTER TABLE registration_email_outbox
  DROP CONSTRAINT registration_email_outbox_email_type_check,
  ADD CONSTRAINT registration_email_outbox_email_type_check
    CHECK (email_type IN ('school_registration','student_activation','staff_activation'));

CREATE TABLE staff_activation_tokens (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(school_id,staff_id) REFERENCES staff(school_id,id) ON DELETE CASCADE,
  FOREIGN KEY(school_id,user_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE,
  CHECK(expires_at > created_at)
);

CREATE INDEX staff_activation_tokens_expiry_idx
  ON staff_activation_tokens(expires_at) WHERE used_at IS NULL;
