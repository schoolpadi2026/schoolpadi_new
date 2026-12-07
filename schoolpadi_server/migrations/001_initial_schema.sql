CREATE TYPE school_status AS ENUM ('active','suspended');
CREATE TYPE account_status AS ENUM ('invited','active','locked','disabled');
CREATE TYPE membership_status AS ENUM ('invited','active','disabled');
CREATE TYPE student_status AS ENUM ('active','inactive','graduated','withdrawn');
CREATE TYPE staff_status AS ENUM ('active','inactive');
CREATE TYPE year_status AS ENUM ('planned','active','closed');
CREATE TYPE enrollment_status AS ENUM ('active','completed','withdrawn');
CREATE TYPE assessment_component AS ENUM ('ca','exam','other');
CREATE TYPE record_status AS ENUM ('draft','final','published');
CREATE TYPE exam_status AS ENUM ('draft','scheduled','open','closed','published');
CREATE TYPE attempt_status AS ENUM ('in_progress','submitted','scored','void');
CREATE TYPE attendance_status AS ENUM ('open','submitted');
CREATE TYPE attendance_mark AS ENUM ('present','absent','late','excused');
CREATE TYPE invoice_status AS ENUM ('issued','part_paid','paid','void');
CREATE TYPE payment_status AS ENUM ('pending','confirmed','failed','refunded');

CREATE TABLE schools (
 id uuid PRIMARY KEY, name varchar(200) NOT NULL, code varchar(40) NOT NULL UNIQUE,
 email varchar(320) NOT NULL, phone varchar(32) NOT NULL, address text NOT NULL,
 status school_status NOT NULL DEFAULT 'active', timezone varchar(64) NOT NULL DEFAULT 'Africa/Lagos',
 currency char(3) NOT NULL DEFAULT 'NGN', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id)
);
CREATE TABLE users (
 id uuid PRIMARY KEY, email varchar(320), password_hash text NOT NULL, status account_status NOT NULL DEFAULT 'invited',
 last_login_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id)
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email)) WHERE email IS NOT NULL;
CREATE TABLE school_memberships (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), user_id uuid NOT NULL REFERENCES users(id),
 status membership_status NOT NULL DEFAULT 'invited', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id), UNIQUE(school_id,user_id)
);
CREATE INDEX school_memberships_user_idx ON school_memberships(user_id,status);
CREATE TABLE roles (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), name varchar(40) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id), UNIQUE(school_id,name)
);
CREATE TABLE membership_roles (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), school_membership_id uuid NOT NULL,
 role_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,school_membership_id,role_id),
 FOREIGN KEY(school_id,school_membership_id) REFERENCES school_memberships(school_id,id),
 FOREIGN KEY(school_id,role_id) REFERENCES roles(school_id,id)
);
CREATE TABLE academic_years (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), name varchar(40) NOT NULL,
 starts_on date NOT NULL, ends_on date NOT NULL, status year_status NOT NULL DEFAULT 'planned',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 UNIQUE(school_id,name), CHECK(starts_on <= ends_on)
);
CREATE UNIQUE INDEX one_active_academic_year_per_school ON academic_years(school_id) WHERE status = 'active';
CREATE TABLE terms (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), academic_year_id uuid NOT NULL,
 name varchar(40) NOT NULL, sequence smallint NOT NULL CHECK(sequence > 0), starts_on date NOT NULL, ends_on date NOT NULL,
 status year_status NOT NULL DEFAULT 'planned', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id), UNIQUE(school_id,academic_year_id,sequence), FOREIGN KEY(school_id,academic_year_id) REFERENCES academic_years(school_id,id),
 CHECK(starts_on <= ends_on)
);
CREATE UNIQUE INDEX one_active_term_per_year ON terms(school_id,academic_year_id) WHERE status = 'active';
CREATE TABLE classes (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), name varchar(100) NOT NULL, active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id), UNIQUE(school_id,name)
);
CREATE TABLE subjects (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), name varchar(120) NOT NULL, active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id), UNIQUE(school_id,name)
);
CREATE TABLE students (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), user_id uuid REFERENCES users(id), admission_number varchar(64) NOT NULL,
 first_name varchar(100) NOT NULL, last_name varchar(100) NOT NULL, gender varchar(32), status student_status NOT NULL DEFAULT 'active',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id), UNIQUE(school_id,admission_number),
 FOREIGN KEY(school_id,user_id) REFERENCES school_memberships(school_id,user_id)
);
CREATE INDEX students_name_idx ON students(school_id,last_name,first_name);
CREATE TABLE guardians (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), full_name varchar(200), email varchar(320), phone varchar(32),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id)
);
CREATE TABLE student_guardians (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), student_id uuid NOT NULL, guardian_id uuid NOT NULL,
 relationship varchar(40), is_primary boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,student_id,guardian_id), FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id),
 FOREIGN KEY(school_id,guardian_id) REFERENCES guardians(school_id,id)
);
CREATE UNIQUE INDEX one_primary_guardian_per_student ON student_guardians(school_id,student_id) WHERE is_primary;
CREATE TABLE staff (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), user_id uuid, full_name varchar(200) NOT NULL,
 email varchar(320), phone varchar(32), status staff_status NOT NULL DEFAULT 'active', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id), FOREIGN KEY(school_id,user_id) REFERENCES school_memberships(school_id,user_id)
);
CREATE TABLE enrollments (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), student_id uuid NOT NULL, class_id uuid NOT NULL, academic_year_id uuid NOT NULL,
 status enrollment_status NOT NULL DEFAULT 'active', enrolled_on date NOT NULL, left_on date, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id), UNIQUE(school_id,student_id,academic_year_id), FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id),
 FOREIGN KEY(school_id,class_id) REFERENCES classes(school_id,id), FOREIGN KEY(school_id,academic_year_id) REFERENCES academic_years(school_id,id),
 CHECK(left_on IS NULL OR left_on >= enrolled_on)
);
CREATE INDEX enrollments_class_year_idx ON enrollments(school_id,academic_year_id,class_id,status);
CREATE TABLE class_subjects (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), class_id uuid NOT NULL, subject_id uuid NOT NULL, academic_year_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id), UNIQUE(school_id,class_id,id), UNIQUE(school_id,class_id,subject_id,academic_year_id),
 FOREIGN KEY(school_id,class_id) REFERENCES classes(school_id,id), FOREIGN KEY(school_id,subject_id) REFERENCES subjects(school_id,id),
 FOREIGN KEY(school_id,academic_year_id) REFERENCES academic_years(school_id,id)
);
CREATE TABLE class_teachers (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), staff_id uuid NOT NULL, class_id uuid NOT NULL,
 class_subject_id uuid, academic_year_id uuid NOT NULL, is_primary boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 FOREIGN KEY(school_id,staff_id) REFERENCES staff(school_id,id), FOREIGN KEY(school_id,class_id) REFERENCES classes(school_id,id),
 FOREIGN KEY(school_id,class_id,class_subject_id) REFERENCES class_subjects(school_id,class_id,id), FOREIGN KEY(school_id,academic_year_id) REFERENCES academic_years(school_id,id)
);
CREATE TABLE assessments (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), term_id uuid NOT NULL, class_subject_id uuid NOT NULL,
 name varchar(160) NOT NULL, component assessment_component NOT NULL, maximum_score numeric(7,2) NOT NULL CHECK(maximum_score > 0),
 held_on date, status record_status NOT NULL DEFAULT 'draft', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 FOREIGN KEY(school_id,term_id) REFERENCES terms(school_id,id), FOREIGN KEY(school_id,class_subject_id) REFERENCES class_subjects(school_id,id)
);
CREATE TABLE results (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), assessment_id uuid NOT NULL, student_id uuid NOT NULL,
 score numeric(7,2) CHECK(score >= 0), grade varchar(12), status record_status NOT NULL DEFAULT 'draft', published_at timestamptz,
 published_by_membership_id uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 UNIQUE(school_id,assessment_id,student_id), FOREIGN KEY(school_id,assessment_id) REFERENCES assessments(school_id,id),
 FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id), FOREIGN KEY(school_id,published_by_membership_id) REFERENCES school_memberships(school_id,id)
);
CREATE TABLE exams (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), class_subject_id uuid NOT NULL, term_id uuid NOT NULL,
 title varchar(160) NOT NULL, duration_minutes smallint NOT NULL CHECK(duration_minutes > 0), status exam_status NOT NULL DEFAULT 'draft',
 starts_at timestamptz, ends_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 FOREIGN KEY(school_id,class_subject_id) REFERENCES class_subjects(school_id,id), FOREIGN KEY(school_id,term_id) REFERENCES terms(school_id,id),
 CHECK(ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE TABLE questions (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), exam_id uuid NOT NULL, position smallint NOT NULL CHECK(position > 0), prompt text NOT NULL,
 points numeric(7,2) NOT NULL DEFAULT 1 CHECK(points > 0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id), UNIQUE(school_id,exam_id,position), UNIQUE(school_id,exam_id,id), FOREIGN KEY(school_id,exam_id) REFERENCES exams(school_id,id)
);
CREATE TABLE question_options (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), question_id uuid NOT NULL, position smallint NOT NULL CHECK(position > 0),
 label text NOT NULL, is_correct boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id), UNIQUE(school_id,question_id,position), UNIQUE(school_id,question_id,id), FOREIGN KEY(school_id,question_id) REFERENCES questions(school_id,id)
);
CREATE UNIQUE INDEX one_correct_option_per_question ON question_options(school_id,question_id) WHERE is_correct;
CREATE TABLE exam_attempts (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), exam_id uuid NOT NULL, student_id uuid NOT NULL, started_at timestamptz NOT NULL,
 deadline_at timestamptz NOT NULL, submitted_at timestamptz, status attempt_status NOT NULL DEFAULT 'in_progress', score numeric(7,2) CHECK(score >= 0),
 grade varchar(12), published_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id), UNIQUE(school_id,exam_id,id),
 FOREIGN KEY(school_id,exam_id) REFERENCES exams(school_id,id), FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id),
 CHECK(deadline_at > started_at), CHECK(submitted_at IS NULL OR submitted_at >= started_at)
);
CREATE INDEX exam_attempts_student_idx ON exam_attempts(school_id,student_id,status);
CREATE TABLE answers (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), exam_id uuid NOT NULL, exam_attempt_id uuid NOT NULL, question_id uuid NOT NULL,
 selected_option_id uuid, awarded_score numeric(7,2) CHECK(awarded_score >= 0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,exam_attempt_id,question_id), FOREIGN KEY(school_id,exam_id,exam_attempt_id) REFERENCES exam_attempts(school_id,exam_id,id),
 FOREIGN KEY(school_id,exam_id,question_id) REFERENCES questions(school_id,exam_id,id),
 FOREIGN KEY(school_id,question_id,selected_option_id) REFERENCES question_options(school_id,question_id,id)
);
CREATE TABLE attendance_sessions (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), class_id uuid NOT NULL, academic_year_id uuid NOT NULL, term_id uuid NOT NULL,
 held_on date NOT NULL, taken_by_membership_id uuid NOT NULL, status attendance_status NOT NULL DEFAULT 'open',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id), UNIQUE(school_id,class_id,held_on),
 FOREIGN KEY(school_id,class_id) REFERENCES classes(school_id,id), FOREIGN KEY(school_id,academic_year_id) REFERENCES academic_years(school_id,id),
 FOREIGN KEY(school_id,term_id) REFERENCES terms(school_id,id), FOREIGN KEY(school_id,taken_by_membership_id) REFERENCES school_memberships(school_id,id)
);
CREATE TABLE attendance_records (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), attendance_session_id uuid NOT NULL, student_id uuid NOT NULL,
 status attendance_mark NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 UNIQUE(school_id,attendance_session_id,student_id), FOREIGN KEY(school_id,attendance_session_id) REFERENCES attendance_sessions(school_id,id),
 FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id)
);
CREATE TABLE fee_items (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), academic_year_id uuid NOT NULL, term_id uuid,
 name varchar(120) NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount >= 0), currency char(3) NOT NULL DEFAULT 'NGN', active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 FOREIGN KEY(school_id,academic_year_id) REFERENCES academic_years(school_id,id), FOREIGN KEY(school_id,term_id) REFERENCES terms(school_id,id)
);
CREATE TABLE invoices (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), student_id uuid NOT NULL, academic_year_id uuid NOT NULL, term_id uuid,
 invoice_number varchar(64) NOT NULL, status invoice_status NOT NULL DEFAULT 'issued', issued_at timestamptz NOT NULL DEFAULT now(), due_on date, currency char(3) NOT NULL DEFAULT 'NGN',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id), UNIQUE(school_id,invoice_number),
 FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id), FOREIGN KEY(school_id,academic_year_id) REFERENCES academic_years(school_id,id),
 FOREIGN KEY(school_id,term_id) REFERENCES terms(school_id,id)
);
CREATE INDEX invoices_student_status_idx ON invoices(school_id,student_id,status,due_on);
CREATE TABLE invoice_lines (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), invoice_id uuid NOT NULL, fee_item_id uuid,
 description varchar(200) NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount >= 0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id), FOREIGN KEY(school_id,invoice_id) REFERENCES invoices(school_id,id), FOREIGN KEY(school_id,fee_item_id) REFERENCES fee_items(school_id,id)
);
CREATE TABLE payments (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), student_id uuid NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount > 0),
 currency char(3) NOT NULL DEFAULT 'NGN', method varchar(40), status payment_status NOT NULL DEFAULT 'pending', provider_reference varchar(120), paid_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id)
);
CREATE UNIQUE INDEX payments_provider_reference_unique ON payments(provider_reference) WHERE provider_reference IS NOT NULL;
CREATE INDEX payments_student_date_idx ON payments(school_id,student_id,paid_at DESC);
CREATE TABLE payment_allocations (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), payment_id uuid NOT NULL, invoice_id uuid NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount > 0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,payment_id,invoice_id),
 FOREIGN KEY(school_id,payment_id) REFERENCES payments(school_id,id), FOREIGN KEY(school_id,invoice_id) REFERENCES invoices(school_id,id)
);
CREATE TABLE timetable_entries (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES schools(id), class_id uuid NOT NULL, class_subject_id uuid, staff_id uuid,
 academic_year_id uuid NOT NULL, term_id uuid, weekday smallint NOT NULL CHECK(weekday BETWEEN 1 AND 5), starts_at time NOT NULL, ends_at time NOT NULL,
 label varchar(120) NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(school_id,id),
 FOREIGN KEY(school_id,class_id) REFERENCES classes(school_id,id), FOREIGN KEY(school_id,class_id,class_subject_id) REFERENCES class_subjects(school_id,class_id,id),
 FOREIGN KEY(school_id,staff_id) REFERENCES staff(school_id,id), FOREIGN KEY(school_id,academic_year_id) REFERENCES academic_years(school_id,id),
 FOREIGN KEY(school_id,term_id) REFERENCES terms(school_id,id), CHECK(starts_at < ends_at)
);
CREATE INDEX timetable_class_idx ON timetable_entries(school_id,class_id,academic_year_id,weekday,starts_at);

CREATE INDEX terms_year_idx ON terms(school_id,academic_year_id);
CREATE INDEX results_student_idx ON results(school_id,student_id,assessment_id);
CREATE INDEX attendance_student_idx ON attendance_records(school_id,student_id,attendance_session_id);
