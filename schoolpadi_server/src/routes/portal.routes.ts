import { Router } from 'express';
import { requireAuth, requirePasswordChangeCompleted, requireRole } from '../auth/middleware.js';
import { SequelizeAuthRepository } from '../auth/repository.js';
import type { AuthRepository } from '../auth/repository.js';
import { PortalController } from '../portals/controller.js';
import { PortalRepository } from '../portals/repository.js';
import { TeacherProvisioningService } from '../portals/teacher-provisioning-service.js';
import { createRateLimiter, userKey } from '../auth/rate-limit.js';
import { rateLimitStore } from '../auth/rate-limit-store.js';
import type { RequestHandler } from 'express';
import { ActivationManagementService } from '../portals/activation-management-service.js';

const activationTargetKey=(request:import('express').Request)=>{
  const target=request.params.studentId ?? request.params.staffId;
  return target && request.auth ? `${request.auth.schoolId}:${target}` : null;
};
export const activationResendLimiter=createRateLimiter({policy:'activation-resend',store:rateLimitStore,rules:[
  {name:'ip',limit:30,windowMs:15*60_000},
  {name:'administrator',limit:10,windowMs:15*60_000,identity:userKey},
  {name:'target',limit:3,windowMs:60*60_000,identity:activationTargetKey},
]});

export function createPortalRouter(authRepository: AuthRepository = new SequelizeAuthRepository(), repository = new PortalRepository(), teacherProvisioning = new TeacherProvisioningService(repository), resendLimiter:RequestHandler=activationResendLimiter, activationManagement=new ActivationManagementService(repository)): Router {
  const controller=new PortalController(repository, undefined, undefined, teacherProvisioning, undefined, activationManagement);
  const admin=Router();
  admin.use(requireAuth(authRepository,'admin'),requirePasswordChangeCompleted);
  const schoolAdmin=Router();
  schoolAdmin.use(requireRole('school_admin'));
  schoolAdmin.get('/dashboard',controller.dashboard);
  schoolAdmin.get('/students',controller.students);
  schoolAdmin.post('/students',controller.createStudent);
  schoolAdmin.post('/students/:studentId/activation/resend',resendLimiter,controller.resendStudentActivation);
  schoolAdmin.get('/students/:studentId',controller.studentProfile);
  schoolAdmin.put('/students/:studentId',controller.updateStudent);
  schoolAdmin.get('/teachers',controller.teachers);
  schoolAdmin.post('/teachers',controller.createTeacher);
  schoolAdmin.post('/teachers/:staffId/activation/resend',resendLimiter,controller.resendTeacherActivation);
  schoolAdmin.get('/teachers/:staffId',controller.teacher);
  schoolAdmin.put('/teachers/:staffId',controller.updateTeacher);
  schoolAdmin.get('/teachers/:staffId/assignments',controller.teacherAssignments);
  schoolAdmin.post('/teachers/:staffId/assignments',controller.createTeacherAssignment);
  schoolAdmin.put('/teachers/:staffId/assignments/:assignmentId',controller.updateTeacherAssignment);
  schoolAdmin.delete('/teachers/:staffId/assignments/:assignmentId',controller.removeTeacherAssignment);
  schoolAdmin.get('/classes',controller.classes);
  schoolAdmin.post('/classes',controller.createClass);
  schoolAdmin.get('/classes/:classId/subjects',controller.classSubjectOptions);
  schoolAdmin.post('/classes/:classId/subjects',controller.assignClassSubject);
  schoolAdmin.delete('/classes/:classId/subjects/:assignmentId',controller.removeClassSubject);
  schoolAdmin.get('/academic-years',controller.academicYears);
  schoolAdmin.post('/academic-years',controller.createAcademicYear);
  schoolAdmin.put('/academic-years/:yearId',controller.updateAcademicYear);
  schoolAdmin.post('/academic-years/:yearId/terms',controller.createTerm);
  schoolAdmin.put('/academic-years/:yearId/terms/:termId',controller.updateTerm);
  schoolAdmin.get('/subjects',controller.subjects);
  schoolAdmin.post('/subjects',controller.createSubject);
  schoolAdmin.put('/subjects/:subjectId',controller.updateSubject);
  schoolAdmin.get('/results',controller.results);
  schoolAdmin.get('/results/assessments',controller.resultAssessments);
  schoolAdmin.post('/results/assessments',controller.createResultAssessment);
  schoolAdmin.put('/results/assessments/:assessmentId/scores',controller.saveResultScores);
  schoolAdmin.post('/results/assessments/:assessmentId/finalize',controller.finalizeResultAssessment);
  schoolAdmin.post('/results/publish',controller.publishResults);
  schoolAdmin.post('/exams',controller.adminCreateExam);
  schoolAdmin.get('/exams',controller.adminExams);
  schoolAdmin.get('/exams/:examId',controller.adminExamDetail);
  schoolAdmin.put('/exams/:examId',controller.adminUpdateExam);
  schoolAdmin.post('/exams/:examId/publish',controller.adminPublishExam);
  schoolAdmin.post('/exams/:examId/close',controller.adminCloseExam);
  schoolAdmin.post('/exams/:examId/release-results',controller.adminReleaseExam);
  schoolAdmin.get('/exams/:examId/attempts',controller.adminExamAttempts);
  schoolAdmin.get('/exams/:examId/attempts/:attemptId',controller.adminExamAttempt);
  schoolAdmin.get('/fees',controller.fees);
  schoolAdmin.get('/fees/items',controller.feeItems);
  schoolAdmin.post('/fees/items',controller.createFeeItem);
  schoolAdmin.put('/fees/items/:feeItemId',controller.updateFeeItem);
  schoolAdmin.get('/fees/invoices',controller.adminInvoices);
  schoolAdmin.post('/fees/invoices',controller.generateInvoices);
  schoolAdmin.post('/fees/invoices/:invoiceId/payments',controller.recordManualPayment);
  schoolAdmin.get('/attendance',controller.attendance);
  schoolAdmin.get('/attendance/session',controller.getAttendanceSession);
  schoolAdmin.post('/attendance/sessions',controller.openAttendanceSession);
  schoolAdmin.put('/attendance/sessions/:sessionId/records',controller.saveAttendanceRecords);
  schoolAdmin.get('/timetable',controller.timetable);
  schoolAdmin.post('/timetable',controller.createTimetableEntry);
  schoolAdmin.put('/timetable/:entryId',controller.updateTimetableEntry);
  schoolAdmin.get('/settings',controller.settings);
  schoolAdmin.put('/settings',controller.updateSettings);
  const teacher=Router();
  teacher.use(requireRole('teacher'));
  teacher.get('/assignments',controller.teacherAssignmentsForSelf);
  teacher.get('/students',controller.teacherStudentsForSelf);
  teacher.get('/timetable',controller.teacherTimetableForSelf);
  teacher.get('/attendance/session',controller.teacherAttendanceSession);
  teacher.post('/attendance/sessions',controller.teacherOpenAttendanceSession);
  teacher.put('/attendance/sessions/:sessionId/records',controller.teacherSaveAttendanceRecords);
  teacher.get('/results/assessments',controller.teacherResultAssessments);
  teacher.post('/results/assessments',controller.teacherCreateResultAssessment);
  teacher.put('/results/assessments/:assessmentId/scores',controller.teacherSaveResultScores);
  teacher.post('/results/assessments/:assessmentId/finalize',controller.teacherFinalizeResultAssessment);
  admin.use('/teacher',teacher);
  admin.use(schoolAdmin);

  const student=Router();
  student.use(requireAuth(authRepository,'student'),requireRole('student'));
  student.get('/overview',controller.overview);
  student.get('/results',controller.studentResults);
  student.get('/report-card',controller.studentReportCard);
  student.get('/exams',controller.availableExams);
  student.post('/exams/:examId/attempts',controller.startExam);
  student.get('/exam-attempts/:attemptId',controller.resumeExam);
  student.put('/exam-attempts/:attemptId/answers',controller.saveExamAnswer);
  student.post('/exam-attempts/:attemptId/submit',controller.submitExam);
  student.get('/exam-attempts/:attemptId/result',controller.studentExamResult);
  student.get('/fees',controller.studentFees);
  student.post('/fees/payments',controller.initializeStudentPayment);
  student.post('/fees/payments/verify',controller.verifyStudentPayment);
  student.get('/attendance',controller.studentAttendance);
  student.get('/timetable',controller.studentTimetable);
  student.get('/settings',controller.studentSettings);
  student.put('/settings',controller.updateStudentSettings);

  const router=Router();
  router.use('/admin',admin);
  router.use('/student',student);
  return router;
}

export const portalRouter=createPortalRouter();
