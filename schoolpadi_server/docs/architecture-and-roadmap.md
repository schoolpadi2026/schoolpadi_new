# Architecture and roadmap

## Verified portal requirements

Inspected the read-only admin portal, student portal, and CBT component. Admin views: Dashboard, Students, Teachers, Classes, Results, Exams, Fees, Attendance, Timetable, Settings. Student views: Overview, Results, Exams, Fees, Attendance, Timetable, Settings. The student CBT flow has in-memory question navigation, answers, timer and submission. The admin exam builder creates a draft in local page state.

Displayed records, KPIs, fees, results, attendance, timetables and exam questions are hard-coded. No portal API calls, browser storage, server persistence, or shared admin/student data flow were found. Most buttons show toast-only placeholders. Authentication is not implemented in the inspected portal code and is not part of Stage 1.

## Architecture

Express 5 REST API with `/api/v1`, strict TypeScript, Zod environment validation, Sequelize 6 configured for PostgreSQL, route/controller/service separation, and shared 404/error middleware. The Sequelize instance is constructed but never authenticated. Health checks do not access the database. Model and migration directories remain empty pending design approval.

## Recommended data design (not implemented)

Candidate entities to review before modeling: School/Tenant; AcademicYear and Term; User, Role and school-scoped assignments; Student, Guardian, StudentGuardian, Staff, Class, Enrollment, Subject and class-teacher assignments; Assessment, GradeScale, Result and publication state; Exam, Question, Option, ExamAttempt and Answer; AttendanceSession and AttendanceRecord; FeeItem, Invoice, Payment and allocations; TimetableEntry; later Notification and AuditEvent. Apply tenant-scoped foreign keys and uniqueness, explicit archive/retention rules, and transactions for enrollment, result release and payment reconciliation.

## Roadmap

1. Stage 1 foundation (this scaffold only).
2. Approve domain relationships, tenancy, roles, retention and audit policy; then implement schema/migrations.
3. Authentication, authorization, tenant scoping and protected API.
4. Core students, guardians, staff, classes, subjects and enrollments.
5. Attendance and timetables.
6. Assessments, grading and published results.
7. CBT authoring, secure attempts, scoring and release.
8. Fees, invoices, payment provider, verified webhooks and reconciliation.
9. Reporting, notifications, exports and production hardening.

Frontend integration requires separate approval; no frontend files are changed in Stage 1.
