ALTER TABLE users
  ADD COLUMN full_name varchar(200),
  ADD COLUMN must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN temporary_password_expires_at timestamptz;

CREATE TABLE school_registration_details (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  contact_name varchar(200) NOT NULL,
  school_level varchar(20),
  approximate_students varchar(80),
  referral_source varchar(40),
  message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE registration_email_outbox (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient varchar(320) NOT NULL,
  encrypted_payload text,
  status varchar(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error_code varchar(80),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
  CHECK ((status = 'sent') = (encrypted_payload IS NULL))
);
CREATE INDEX registration_email_outbox_due_idx ON registration_email_outbox(next_attempt_at) WHERE status='pending';
