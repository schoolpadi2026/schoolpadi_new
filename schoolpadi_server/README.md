# SchoolPadi Server

Independent Express 5 / TypeScript backend for the new SchoolPadi portals. This repository uses only its own PostgreSQL configuration; do not point `DB_*` settings at any existing/legacy SchoolPadi database.

## Database setup

Use Node.js 20.9+ and PostgreSQL. Ordinary/local database names must begin `schoolpadi_server_` (the default is `schoolpadi_server_dev`). For Supabase only, `DB_NAME=postgres` is allowed when `DB_ALLOW_SUPABASE_POSTGRES=true` and `DB_HOST` matches a Supabase direct or pooler hostname. The opt-in defaults to false. The guard is enforced both by database scripts and Sequelize before opening any database connection. Copy `.env.example` to `.env`, set the `DB_*` values for the dedicated database, set `DB_SSL=true` for Supabase/remote PostgreSQL TLS, replace the access-secret placeholder with a random secret of at least 32 characters, and set `AUTH_ALLOWED_ORIGINS` to the exact comma-separated browser origins serving the portals. Set `ACCESS_TOKEN_TTL_SECONDS` (60–1800 seconds) and `REFRESH_TOKEN_TTL_DAYS` (1–90 days) to the desired policy. `db:check` performs an authentication/read-only identity query only.

For Supabase PostgreSQL, Node.js must trust the project's server CA while still verifying the certificate chain and hostname. If Node reports an untrusted or self-signed certificate chain, download the CA certificate from the Supabase Dashboard: open the project, go to **Database → Settings → SSL Configuration**, and download the database certificate. Configure `DB_SSL=true` and `DB_SSL_CA_CERT_PATH` with the absolute path to that PEM certificate (use forward slashes in Windows paths, for example `C:/secure/supabase/project-ca.crt`). Keep the certificate file outside source control. The Sequelize TLS options pass this CA to node-postgres with `rejectUnauthorized: true`; node-postgres continues hostname verification against `DB_HOST`. Without a CA path, normal Node trusted roots are used.

For Supabase, add `DB_ALLOW_SUPABASE_POSTGRES=true` to `.env`. Accepted hosts are `db.<20-character-project-ref>.supabase.co` and Supabase pooler hosts such as `aws-0-eu-west-1.pooler.supabase.com`. The opt-in does not permit `postgres` on arbitrary hosts.

```powershell
npm install
npm run db:check
npm run db:migrate
npm run typecheck
npm run lint
npm run build
```

Migrations are ordered SQL files in `migrations/`, applied transactionally and tracked in `schema_migrations`. Add a new numbered migration for every schema change; never edit an already applied migration. The application does not authenticate to PostgreSQL or create/alter tables at startup. Do not use `sequelize.sync()`.

## Stage 5 portal API

All endpoints are under `/api/v1`. Successful responses use `{ "data": ... }`; validation errors use HTTP 400 and `{ "error": { "code": "VALIDATION_ERROR", "message": ..., "issues": [{ "path": [...], "code": ... }] } }`. Other errors use the common `{ error: { code, message } }` format. Admin routes require an access bearer token for the `admin` portal and the `school_admin` role. Student routes require a `student` portal bearer token and `student` role. School and student IDs are always taken from verified token/session context.

| Portal page | Method and endpoint | Request | Response data |
| --- | --- | --- | --- |
| Admin dashboard | `GET /portal/admin/dashboard` | none | Active student/staff/class counts and invoiced/confirmed payment totals |
| Students | `GET /portal/admin/students` | none | Student rows with admission number, name, active-year class, gender/status and fee status (`not_invoiced`, `due`, `part_paid`, `paid`) derived from current active-year invoices and confirmed allocations |
| Teachers | `GET /portal/admin/teachers` | none | Staff profiles with assigned subject/class names |
| Classes | `GET /portal/admin/classes` | none | Classes with active enrollment counts and assigned staff names |
| Results | `GET /portal/admin/results` | none | Published active-year/term class/subject average percentage, top student and its stored grade when source grades agree; no filters are present in the current UI |
| Publish results | `POST /portal/admin/results/publish` | none | Transactionally publishes finalized active-term assessments only when every active enrollee has a finalized score within that assessment's maximum; returns published counts, or `409` without publishing if records are absent/incomplete |
| Exams | `GET /portal/admin/exams?status=open` | optional status filter | CBT exam summaries and attempt counts |
| Create Exam | `POST /portal/admin/exams` | Frontend form shape: `{ title, className, questions: [{ q, options: [four strings], answer: 0 }] }`; API clients may instead send normalized `{ title, className, subject, questions: [{ prompt, options, correctOptionIndex }] }` | `201` draft summary; if subject is omitted it is derived only from an exact subject title or a leading `Subject — ...`/`Subject - ...` title; duration is 20 minutes |
| Exam detail/edit | `GET/PUT /portal/admin/exams/:examId` | PUT uses either accepted create shape | Full exam including correct choices for admins; edit only before any attempt |
| Publish/close/release | `POST /portal/admin/exams/:examId/publish`, `.../:examId/close`, `.../:examId/release-results` | publish accepts `{ startsAt, endsAt }` ISO dates or `{}` for immediate availability | Draft → scheduled/open → closed → published; release is a separate admin action |
| Attempts | `GET /portal/admin/exams/:examId/attempts`, `GET .../:examId/attempts/:attemptId` | none | School-scoped student attempts and grading details for school administrators |
| Fees | `GET /portal/admin/fees` | none | Active-academic-year invoice summary (`expected`, `collected`, `outstanding`, `collection_rate`), five largest student balances for the Admin dashboard, and the 20 most recent payments with payer, current class, amount, currency, method, date and raw status |
| Attendance | `GET /portal/admin/attendance` | none | One row per class for today in the school's timezone: marked, present, absent, late, excused and rate; only submitted sessions in the active year/term and active enrollments count |
| Timetable | `GET /portal/admin/timetable` | none | Active-year and active-term (or term-neutral) entries with class, subject, teacher, label, weekday number/name and start/end times; ordered by class, weekday and time |
| School settings | `GET /portal/admin/settings` | none | School profile and active academic year/term |
| Save school settings | `PUT /portal/admin/settings` | `{ name, email, phone, address, academicYear, termId }` | Updated settings; term/year activation is transactional and school scoped |
| Student overview | `GET /portal/student/overview` | none | Authenticated profile/current enrollment, published result groups, current fee summary, term attendance and rank/average values supported by published scores |
| Student results | `GET /portal/student/results` | none | Published active-term subject groups with CA, exam, total and stored grade. A component/total is `null` if missing or incomplete; grade is `null` if stored grades differ, are missing, or a published score is incomplete |
| Student report card data | `GET /portal/student/report-card` | none | Own current active-term school, student, class, year, term and published subject/assessment results; intended as data for the UI's report-card download |
| Student CBT list/start | `GET /portal/student/exams`, `POST /portal/student/exams/:examId/attempts` | none | Available matching exams; start creates or returns the single active attempt |
| Resume/save/submit | `GET /portal/student/exam-attempts/:attemptId`, `PUT .../:attemptId/answers` with `{ questionId, optionId }`, `POST .../:attemptId/submit` | The attempt ID is ownership checked against the authenticated student | Safe questions/options, saved answers, and idempotent server grading; no answer keys or unreleased scores |
| Released CBT result | `GET /portal/student/exam-attempts/:attemptId/result` | none | Own result only, and only after an administrator releases results |
| Student fees | `GET /portal/student/fees` | none | Own active-year/active-term invoices (term-neutral annual fees included), fee lines, complete payment history and summary. Invoice/summary `invoiced`, `paid`, `balance`, and `fee_status` are derived; currency and payment status are preserved |
| Student attendance | `GET /portal/student/attendance` | none | Authenticated student's submitted daily records for the school-local current week (`held_on`, raw status) and active-term attendance percentage |
| Student timetable | `GET /portal/student/timetable` | none | Active-year and active-term (or term-neutral) entries for the authenticated student's active enrolled class, with label/subject, optional teacher, weekday and times |
| Student profile | `GET /portal/student/settings` | none | Full name and primary guardian contact fields |
| Save student profile | `PUT /portal/student/settings` | `{ fullName, parentEmail, parentPhone }` | Updated profile; student/class identifiers cannot be supplied |

Representative corrected responses (decimal database amounts can be JSON strings to preserve PostgreSQL precision):

```json
{ "data": [{ "class": "JSS 2A", "subject": "Mathematics", "average": "76.25", "top_student": "Ada Student", "grade": "A" }] }
```

```json
{ "data": { "profile": { "full_name": "Ada Student", "class": "JSS 2A" }, "results": [{ "subject": "Mathematics", "ca": 18, "exam": 70, "total": 88, "grade": null }], "fees": { "invoices": [], "lines": [], "payments": [], "summary": { "invoiced": "0.00", "paid": "0.00", "balance": "0.00" } }, "attendance": { "records": [], "termAttendanceRate": "94.0" }, "stats": { "term_average": "88.00", "position": "4", "class_size": "32" } } }
```

```json
{ "data": { "school": { "name": "Example School", "code": "EXAMPLE" }, "student": { "id": "…", "admissionNumber": "ADM-01", "name": "Ada Student" }, "class": "JSS 2A", "academicYear": "2026/27", "term": "Second Term", "subjects": [{ "subject": "Mathematics", "ca": 18, "exam": 70, "total": 88, "grade": null, "assessments": [] }] } }
```

```json
{ "data": { "invoices": [{ "invoice_number": "INV-001", "currency": "NGN", "invoiced": "85000.00", "paid": "65000.00", "balance": "20000.00", "fee_status": "part_paid" }], "lines": [{ "invoice_id": "…", "description": "Tuition", "amount": "65000.00" }], "payments": [{ "currency": "NGN", "amount": "40000.00", "description": "Tuition", "status": "confirmed" }], "summary": { "invoice_count": "1", "invoiced": "85000.00", "paid": "65000.00", "balance": "20000.00", "fee_status": "part_paid" } } }
```

No endpoint accepts a client-supplied school ID or student ID for scoping. SQL is parameterized and tenant queries bind the authenticated school ID. Student-specific data queries also bind the student profile ID from the authenticated principal. Password hashes are not selected and no student response selects question-option correctness. Published-result endpoints filter by published status; a grade is left null when the schema data does not yield one unambiguous subject grade.

The frontend has no API client or API type contracts; displayed portal data remains hard-coded/local state. Results UI has a summary table and global “Publish Results” action but no filters, score-entry/editor form, individual result drilldown or publication status. Student Results shows current-term subject CA, Exam, total and grade, while “Report card” only displays a toast saying a PDF is downloading. Backend publication and report-card data routes are now available, but the frontend still needs API integration and PDF rendering/download wiring. Student, teacher and class creation, per-student attendance marking and timetable editing are not implemented. The current CBT frontend remains demo-only and is not integrated. Teacher messaging and fee reminders are UI placeholders. The student “Pay Now” action only changes local UI state; no payment provider exists and no endpoint marks a payment confirmed. The database has no grade scale, so the CBT flow stores numeric score and maximum possible points only and does not invent a grade.

### Attendance rules

- The Admin Attendance page shows today's school-local date totals per class: present, absent and attendance percentage. It has no class/date filters. Its “Mark Attendance” button only displays a toast; there is no mark, edit or submit workflow in the current UI, so no write endpoints were added.
- The Student Attendance page shows daily statuses and dates for the current school-local week plus the active-term attendance percentage. Student and class identifiers come from the authenticated principal and active enrollment; query-string identity is ignored.
- Only `submitted` attendance sessions are counted. A session's term must belong to its academic year, and it must match the active academic year/term for current-period views. Future-held dates are excluded from the Admin dashboard and Student term percentage using the school's local date.
- Existing statuses are `present`, `absent`, `late` and `excused`. Rate is `(present + late) / (present + absent + late) * 100`, rounded to one decimal place; excused marks are excluded. No eligible marks yields `0`. The Admin response separately reports `present`, `absent`, `late` and `excused` counts. The current Student UI styles only Present and Absent, so it needs status-label handling for `late` and `excused` when wired to the API.
- The dashboard attendance KPI uses the same eligible-mark formula across submitted records in the active year/term through today in the school's timezone. Duplicate student/session marks are prevented by the existing unique database constraint.

### Timetable rules

- Both timetable screens show a Monday–Friday weekly grid with time slots and text cells. The Admin subtitle identifies a class and its Edit button is toast-only; the Student screen labels its timetable “This Week's Timetable.” Neither has a day/class/year/term selector, and neither has a working create, edit or delete flow. The backend remains read-only for timetable data.
- `GET /portal/admin/timetable` lists current active-year entries for the school. `GET /portal/student/timetable` additionally requires the authenticated student's active enrollment and returns only that class/year. A row with no term is year-wide; a term-specific row is returned only when that term is active and belongs to the entry's academic year.
- The database stores weekdays as ISO-style small integers (`1` Monday through `5` Friday). Responses preserve `weekday` and add `weekday_name`; `starts_at` and `ends_at` preserve the PostgreSQL time value. Responses remain flat entries, so a future frontend API integration must group them by start time and weekday to render the existing grid.
- `label` supports visible non-subject slots such as Break or Assembly. Subject and teacher are resolved through same-school relationships and remain nullable; venue/room is not in the schema or visible UI. No room, recurrence, conflict or workload rules were added.

### Results and report-card rules

- The current Results pages expose no academic-year, term, class, student or subject filters. Admin summary and student result/report-card reads therefore use the active academic year and active term.
- `POST /portal/admin/results/publish` publishes only assessments already marked `final`. It locks eligible assessments, verifies that every active student in each assessment's class/year has a final or already-published non-null score no greater than the assessment maximum, then publishes the associated results and assessments in one transaction. A missing roster score or invalid score aborts the transaction. The publisher membership comes from the authenticated principal.
- Students see only their own `published` result rows. CA and examination totals are sums of stored scores; a category is `null` if there are no scores or any row in that category is incomplete, and the displayed total is `null` unless both CA and Exam totals are complete. Grades are not derived: only consistent stored grades are returned. There is no configured grade boundary, weighting, pass/fail rule or rounding policy.
- `GET /portal/student/report-card` returns the authenticated student's current-term school/profile/class/year context and published assessment data in one read-only repeatable-read transaction. It omits position, attendance and comments because the visible report-card action does not define those fields reliably. It returns JSON, not a rendered PDF; frontend PDF generation remains to be integrated.
- Existing CBT attempts remain separate from `Assessment` and `Result`. No automatic CBT-to-academic-result conversion occurs because the UI and schema do not define a mapping or weighting policy.

### Fees and payment rules

- The Admin Fees UI has no period selector. Admin totals use non-void invoices in the active academic year (across its terms); the recent-payment table is the latest 20 school payments. The Student UI has no selector and labels its section “Current Bill”, so student invoice totals use the active academic year and active term, plus invoices with no term. Student payment history remains all-time and belongs only to the authenticated student.
- `GET /portal/admin/fees` and `GET /portal/student/fees` run their related reads in a repeatable-read, read-only transaction. Summary and per-invoice paid amounts come from allocations attached to `confirmed` payments, matching both invoice/student and invoice/payment currency. Pending, failed and refunded records remain visible with their stored status where returned, but do not reduce balances.
- Amounts and aggregation remain PostgreSQL `numeric` values serialized as decimal strings; fee status comparisons use decimal string arithmetic. `fee_status` is `not_invoiced`, `paid`, `part_paid`, or `due`; invoice lifecycle `status` remains a separate stored field. Outstanding is `greatest(invoiced - confirmed allocations, 0)`.
- The school record has one configured currency and the current portal displays one currency. The schema stores invoice/payment currencies separately; a future fee/payment write service must validate them against each other and the school's configured currency. Existing summary rollups assume a single currency per school and do not convert currencies.
- Paystack checkout is available at `POST /portal/student/fees/payments`; authenticated students may verify a transaction at `POST /portal/student/fees/payments/verify`. The public `POST /payments/paystack/webhook` verifies Paystack HMAC SHA-512 signatures against the raw body. Pending transactions reserve invoice balance; only verified successful transactions are confirmed and allocated.
- Payment allocations remain tenant-scoped and unique per payment/invoice. The Paystack repository locks invoice/payment rows and confirms the payment and invoice status in one transaction; duplicate callback/webhook confirmation is idempotent.

### CBT lifecycle and rules

- `POST /portal/admin/exams` transactionally creates a draft plus its questions/options. The current UI has no description, duration or scheduling inputs; duration is therefore 20 minutes, and publish may receive optional paired `startsAt`/`endsAt` values. With no schedule, publication opens the exam immediately.
- Publish requires at least one question and exactly four options with exactly one correct option per question. Future start times produce `scheduled`; otherwise the exam is `open`. It can be closed only from `scheduled` or `open`; release is allowed only after close.
- Admin edits are allowed only while draft and before any attempt exists. Question/answer changes are transactional. Student list and attempt payloads select labels and IDs only, never the correctness flag or score fields.
- A student must have an active profile, enrollment, academic year and term matching the exam's class-subject. Start/resume/save/submit/result operations derive school and student from the authenticated session. A partial unique database index permits only one `in_progress` attempt per student/exam; completed attempts can be retried because the present UI does not configure an attempt limit.
- Start and save/submit lock the attempt/exam as needed. The deadline is calculated from PostgreSQL time as the earlier of start plus 20 minutes and the exam end time. The client cannot supply time, deadline or score. Repeated starts return the active attempt; repeated submissions return its existing score state.
- A server scheduler polls every 15 seconds and finalizes due attempts using database `clock_timestamp()`. The timer is only a wake-up mechanism. Request paths also finalize an expired attempt lazily. There is no dependency on browser timer behavior.
- Objective scoring is the sum of each correctly answered question's `points` (currently 1 per question); unanswered questions earn zero. Scores and maximum points are withheld from students until the administrator releases results. No grade is generated because no grade scale exists.
- Migration `003_cbt_active_attempts.sql` adds the one-active-attempt partial unique index and requires schedule boundaries to be both set or both absent. Apply it through the documented migration command before deploying CBT endpoints. This stage created the migration but did not execute it.

## Models

Models are initialized by `initializeModels(sequelize)` in `src/models/index.ts`; associations are registered there. `School` owns all tenant data. Tenant-owned foreign keys use `(school_id, id)` references in the SQL migration so cross-school references are rejected by PostgreSQL. User identity is separate from Student and Staff profiles; each profile's optional user must have a membership for the same school.

Schema covers:

- School and access: School, User, SchoolMembership, Role, MembershipRole.
- Profiles and placement: Student, Guardian, StudentGuardian, Staff, AcademicYear, Term, Class, Enrollment, Subject, ClassSubject, ClassTeacher.
- Academics and CBT: Assessment, Result, Exam, Question, QuestionOption, ExamAttempt, Answer.
- Attendance, billing, and schedule: AttendanceSession, AttendanceRecord, FeeItem, Invoice, InvoiceLine, Payment, PaymentAllocation, TimetableEntry.
- Authentication: AuthSession and AuthRefreshToken, added by migration 002. Memberships also gain an explicit `school_code_login` designation; at most one membership per school can use the school-code login path.

User password hashes and question-option correctness are excluded from default model serialization scopes. Payment records default to `pending`; only a later verified provider flow may mark them `confirmed`. Dashboard totals, invoice balances, and attendance/result summaries are derived from source records rather than duplicated columns.

## Authentication

Routes are under `/api/v1/auth`: `POST /admin/login`, `POST /student/login`, `GET /me`, `POST /refresh`, `POST /logout`, and `POST /logout-all`. Login and refresh return an access token in the response body and set an HttpOnly refresh-token cookie. Browser clients must use credentialed requests. Supply access tokens as `Authorization: Bearer <token>`. Refresh tokens are random opaque values; only SHA-256 hashes are stored. Each refresh token is single-use, and reuse revokes its session. Sessions have a fixed maximum lifetime and are revoked on logout or when a token is replayed.

The School Admin login identifier accepts an email or school code. Email login succeeds only for an active school administrator or active staff account with the exact `teacher` role; teachers must use their registered email. School-code login is available only for the explicitly designated membership (`school_memberships.school_code_login = true`) with `school_admin`; teachers cannot use it. Student login uses admission number and password; admission numbers are looked up case-insensitively within schools, and a collision across schools fails closed. Student memberships require the exact `student` role.

Authentication endpoints use generic credential failure responses and no-store cache headers. State-changing auth requests require an allowed `Origin`. Argon2id hashes passwords. Access authorization reloads the session, account, school, membership, staff/student profile, and roles on each request so disabling a user, membership, or staff profile takes effect immediately. General School Admin Portal routes require `school_admin`; role-specific `/portal/admin/teacher/*` endpoints require `teacher` and scope operations through the authenticated staff assignment. Student Portal routes use `requireAuth(repository, 'student')` plus `requireRole('student')`. Student portal handlers do not accept student IDs; they take identity from the authenticated principal and bind it in tenant-scoped SQL. `requireStudentOwner()` remains available for future routes that expose student-ID path parameters, but current portal routes do not use such parameters.

## Database invariants requiring service transactions

PostgreSQL foreign keys/checks enforce tenant ownership, unique membership/placement/result rows, score non-negativity, fixed-row amount/date/time checks, and that CBT answers reference a question/option for the same exam. CBT eligibility/window validation, exactly four options/one correct answer at publication, deadline grading and result release use locked service transactions because ordinary PostgreSQL CHECK constraints cannot inspect related rows. The partial unique index protects concurrent starts. Cross-row aggregates not part of CBT (allocation totals versus confirmed payment, invoice totals/balances, result score versus assessment maximum, attendance membership versus class enrollment, timetable overlap and term/year containment) require later service transactions or carefully maintained triggers. Never trust client-supplied payment status or client clocks for exam deadlines.

## Current scope

Migration 002 adds `auth_portal`, school-code membership designation, AuthSession, and AuthRefreshToken tables with tenant-scoped foreign keys and token-chain constraints. Apply it with the same ordered `npm run db:migrate` command; do not use `sequelize.sync()`.

Student Paystack payment initiation, verification, webhook handling, invoice allocation and portal checkout are implemented. They require the backend `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_CALLBACK_URL` and `PAYMENT_PAGE_URL`; configure deployed callback and payment page URLs to the frontend domain.

## Paystack deployment

Set `PAYSTACK_CALLBACK_URL` to the deployed frontend `/payment/callback` URL and `PAYMENT_PAGE_URL` to the Student Portal fees page. Production rejects localhost payment URLs. Register the publicly reachable `POST /api/v1/payments/paystack/webhook` URL in the Paystack Dashboard. Use a test key for sandbox validation and a live key only in the production backend environment. Keep both keys on the backend; never put the secret key in frontend configuration. Point the frontend API URL to this independent backend and include the frontend origin in `AUTH_ALLOWED_ORIGINS`.

## Student activation deployment

Set backend-only `FRONTEND_BASE_URL` to the exact public frontend origin (for example `https://school.example.com`). It is required for student admission and teacher creation, and must be an origin without a path, query, or fragment; production startup fails if it is missing or localhost. Activation links use this setting rather than the order of `AUTH_ALLOWED_ORIGINS`. Do not expose it as a `NEXT_PUBLIC_*` frontend variable; it is server configuration. Keep the frontend origin in `AUTH_ALLOWED_ORIGINS` as well for API origin checks.

Authentication and activation requests use shared Redis/Valkey fixed-window counters. Production requires the backend-only `REDIS_URL`; local development and isolated tests may omit it and use an in-memory store. Each request's related buckets are checked and incremented atomically with one Redis script. Rate-limit keys are HMAC digests, so raw IP addresses, login identifiers, cookies, and activation tokens are not placed in Redis keys or logged. If the store fails, or production client identity is unavailable or malformed, the middleware fails closed with `503 RATE_LIMITER_UNAVAILABLE`; exceeded limits return `429 RATE_LIMITED` with `Retry-After`.

Current policies are: admin login 120/IP/minute and 10/account+IP/15 minutes; student login 300/IP/minute and 10/admission+IP/15 minutes; student and staff activation 120/IP/minute and 5/token/minute; refresh 300/IP/minute and 60/refresh-cookie/minute; logout 120/IP/minute and 30/cookie/minute; password change 60/IP/minute and 10/user/15 minutes; logout-all 60/IP/minute and 10/user/minute. These are fixed windows. The in-memory store is for development/tests only and is not shared.

For Render, provision a Render Key Value service in the same workspace and region as the backend, then set the Render Web Service's `REDIS_URL` to that service's private/internal connection URL. Keep the URL (including any credentials) in Render environment settings; never commit or print it. Backend process restarts and multiple backend instances share counters while the Key Value service retains its data. The Key Value service itself must remain available; choose a plan/configuration with persistence appropriate to the required resilience, since counter state can reset if the store loses data.

For a standard public Render Web Service, client identity is read only from the `CF-Connecting-IP` header documented by Render's Cloudflare edge path. The backend does not enable Express proxy trust and ignores `X-Forwarded-For`. If the deployed service is private, sits behind a custom proxy/Worker, or uses a different ingress, verify that topology and header overwrite behavior before deployment; this checkout contains no service-specific Render configuration and cannot verify the live dashboard. Do not expose the origin through an alternate path that lets callers supply the trusted header.

Staging verification: confirm the deployed service is the expected public Render Web Service and `REDIS_URL` points to the same-region Key Value service; send repeated requests from one test client while varying a forged `X-Forwarded-For` header and confirm the same bucket is consumed; repeat from a second client and confirm separate identity; verify the configured endpoint returns 429 and `Retry-After` when its limit is exceeded; restart one backend instance and confirm the count remains; and, in staging only, interrupt shared-store connectivity and verify sensitive requests fail with 503 without reaching authentication. Do not use real credentials or expose client IPs or store URLs in test logs.

Apply `migrations/007_student_account_activation.sql` with the existing ordered migration command before deploying the activation API and worker. Do not run it against a live database without the normal backup/review procedure. It expands the existing outbox state check to include terminal `failed` rows. There is no down migration: for a code rollback, keep the expanded schema constraints; do not restore the old check while failed rows exist.

Student activation email payloads are encrypted in the existing registration outbox. The encrypted URL contains recoverable token material while queued; only a SHA-256 token hash is stored in the activation-token table. After successful delivery, the worker clears the encrypted payload. If the worker finds that a link has expired, is already used, or otherwise no longer matches an invited account, it marks that outbox entry failed and clears the ciphertext instead of retrying a stale URL. Automatic replacement links are not issued; failed activations are not yet surfaced in the admin UI and need an operational support process before broad deployment.

## Teacher account activation

Teachers use the existing School Admin Portal login and portal. Their staff record links to an invited user through `staff.user_id`; creation transactionally adds an invited school membership, only the exact `teacher` role, a SHA-256 activation-token hash and an encrypted staff-activation outbox message. Teachers sign in with their registered email after setting a password at `/admin/activate`. General school-management routes require `school_admin`; teacher-only routes are restricted to assigned classes, attendance, timetable and results. Teachers do not receive school-code login, finance, exam-management or result-publishing access.

Apply `migrations/008_staff_account_activation.sql` after migration 007 and before deploying teacher activation. It extends the same outbox email-type constraint and adds `staff_activation_tokens` with school-scoped staff and membership foreign keys. Leave rollback at the application-code layer while retaining the expanded schema; dropping the token table removes token history, and reverting the outbox constraint can fail while staff messages exist. No migration is run automatically during this implementation.

Student and staff activation email payloads are encrypted in the shared outbox. Queued URLs contain recoverable token material while encrypted; token tables contain only the hash. The worker clears payload ciphertext after delivery and fails/clears messages whose token is expired, used or detached from an invited account. It does not currently issue replacement tokens or surface failed activation messages in the admin interface, so expired or failed activations require an operational support process. Activation links use URL fragments; activation pages suppress the third-party chat script, clear the fragment early, and client error reporting strips query strings and fragments from recorded URLs.
