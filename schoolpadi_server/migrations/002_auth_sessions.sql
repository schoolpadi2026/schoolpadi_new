CREATE TYPE auth_portal AS ENUM ('admin','student');

ALTER TABLE school_memberships
  ADD COLUMN school_code_login boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT school_memberships_school_id_id_user_id_key UNIQUE (school_id,id,user_id);
CREATE UNIQUE INDEX one_school_code_login_membership_per_school
  ON school_memberships(school_id) WHERE school_code_login;
CREATE UNIQUE INDEX one_student_account_per_school ON students(school_id,user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX one_staff_account_per_school ON staff(school_id,user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX schools_code_ci_unique ON schools(lower(code));
CREATE UNIQUE INDEX students_admission_ci_unique ON students(school_id,lower(admission_number));

CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES schools(id),
  user_id uuid NOT NULL REFERENCES users(id),
  membership_id uuid NOT NULL,
  portal_type auth_portal NOT NULL,
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  revoke_reason varchar(80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(school_id,id),
  FOREIGN KEY(school_id,membership_id,user_id) REFERENCES school_memberships(school_id,id,user_id),
  CHECK(expires_at > created_at)
);
CREATE INDEX auth_sessions_user_active_idx ON auth_sessions(school_id,user_id,expires_at) WHERE revoked_at IS NULL;
CREATE INDEX auth_sessions_membership_active_idx ON auth_sessions(school_id,membership_id,expires_at) WHERE revoked_at IS NULL;

CREATE TABLE auth_refresh_tokens (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES schools(id),
  auth_session_id uuid NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  replaced_by_id uuid,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(school_id,id),
  FOREIGN KEY(school_id,auth_session_id) REFERENCES auth_sessions(school_id,id) ON DELETE CASCADE,
  FOREIGN KEY(school_id,replaced_by_id) REFERENCES auth_refresh_tokens(school_id,id),
  CHECK(expires_at > created_at),
  CHECK(replaced_by_id IS NULL OR consumed_at IS NOT NULL)
);
CREATE INDEX auth_refresh_session_idx ON auth_refresh_tokens(school_id,auth_session_id,expires_at);
