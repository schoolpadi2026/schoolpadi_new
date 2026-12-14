import type { Request, Response } from "express";
import { z } from 'zod';
import { PortalRepository } from "./repository.js";
import {
  academicYearIdSchema,
  adminSettingsSchema,
  classSubjectAssignmentSchema,
  classSubjectQuerySchema,
  createAcademicYearSchema,
  createClassSchema,
  createExamSchema,
  resultsContextSchema,
  createAssessmentSchema,
  assessmentScoresSchema,
  attendanceMarksSchema,
  attendanceSessionContextSchema,
  attendanceSessionQuerySchema,
  createTeacherSchema,
  createStudentSchema,
  createSubjectSchema,
  createTermSchema,
  staffAssignmentSchema,
  staffAssignmentsQuerySchema,
  studentSettingsSchema,
  timetableEntrySchema,
  teacherRosterQuerySchema,
  updateAcademicYearSchema,
  updateSubjectSchema,
  updateStaffSchema,
  updateStudentSchema,
  updateTermSchema,
  feeItemSchema,
  updateFeeItemSchema,
  feeItemsQuerySchema,
  invoiceGenerationSchema,
  manualPaymentSchema,
  onlinePaymentSchema,
  paymentReferenceSchema,
} from "./schemas.js";
import { PaystackService } from './paystack.js';
import { CbtRepository } from "./cbt-repository.js";
import { StudentAdmissionService } from "./student-admission-service.js";
import { TeacherProvisioningService } from './teacher-provisioning-service.js';
import { ActivationManagementService } from './activation-management-service.js';
import {
  answerSchema,
  examListQuerySchema,
  publishExamSchema,
  uuidParamSchema,
} from "./schemas.js";

export class PortalController {
  constructor(
    private readonly repository: PortalRepository,
    private readonly cbt = new CbtRepository(),
    private readonly studentAdmission = new StudentAdmissionService(repository),
    private readonly teacherProvisioning = new TeacherProvisioningService(repository),
    private readonly payments = new PaystackService(repository),
    private readonly activationManagement = new ActivationManagementService(repository),
  ) {}
  private school(request: Request): string {
    return request.auth!.schoolId;
  }
  private student(request: Request): string {
    return request.auth!.studentId!;
  }
  private staff(request: Request): string {
    return request.auth!.staffId!;
  }
  private async teacherAccess(request: Request, response: Response, classId: string, yearId: string, classSubjectId?: string | null): Promise<boolean> {
    const allowed = await this.repository.teacherCanTeach(this.school(request), this.staff(request), classId, yearId, classSubjectId);
    if (!allowed) response.status(403).json({ error: { code: 'TEACHER_ASSIGNMENT_REQUIRED', message: 'You are not assigned to this class or subject.' } });
    return allowed;
  }
  private async teacherAttendanceAccess(request: Request, response: Response, classId: string, yearId: string): Promise<boolean> {
    const allowed = await this.repository.teacherCanManageAttendance(this.school(request), this.staff(request), classId, yearId);
    if (!allowed) response.status(403).json({ error: { code: 'TEACHER_CLASS_WIDE_ASSIGNMENT_REQUIRED', message: 'A class-wide assignment is required to manage attendance for this class.' } });
    return allowed;
  }
  private async send(response: Response, value: Promise<unknown>) {
    response.json({ data: await value });
  }
  private async mutation(
    response: Response,
    action: Promise<unknown>,
    options: {
      status?: number;
      duplicateCode?: string;
      duplicateMessage?: string;
    } = {},
  ) {
    try {
      const data = await action;
      if (data === null || data === false) {
        response
          .status(404)
          .json({
            error: {
              code: "NOT_FOUND",
              message: "The requested school record was not found.",
            },
          });
        return;
      }
      response.status(options.status ?? 200).json({ data });
    } catch (error) {
      const wrapped = error as {
        code?: unknown;
        original?: { code?: unknown };
        parent?: { code?: unknown };
      };
      const databaseCode =
        wrapped?.code ?? wrapped?.original?.code ?? wrapped?.parent?.code;
      if (databaseCode === "23505" && options.duplicateCode) {
        response
          .status(409)
          .json({
            error: {
              code: options.duplicateCode,
              message:
                options.duplicateMessage ??
                "A record with these details already exists.",
            },
          });
        return;
      }
      if (databaseCode === "23503") {
        response
          .status(409)
          .json({
            error: {
              code: "RECORD_IN_USE",
              message: "This record is in use and cannot be removed.",
            },
          });
        return;
      }
      const code = error instanceof Error ? error.message : "";
      const errors: Record<string, { status: number; message: string }> = {
        FRONTEND_BASE_URL_NOT_CONFIGURED: {
          status: 503,
          message: "Student activation links are unavailable because the frontend base URL is not configured.",
        },
        TEACHER_EMAIL_ALREADY_REGISTERED: {
          status: 409,
          message: "This email is already associated with a SchoolPadi account. Use a different email or resolve the existing account first.",
        },
        TEACHER_EMAIL_IMMUTABLE: {
          status: 409,
          message: "A teacher's login email cannot be changed here because it is their School Admin Portal sign-in identifier.",
        },
        NOT_FOUND: {
          status: 404,
          message: "The requested school record was not found.",
        },
        ACTIVE_YEAR_REQUIRES_SETTINGS: {
          status: 409,
          message:
            "Select an academic year and term together in Settings to activate this year.",
        },
        ACTIVE_YEAR_SWITCH_REQUIRED: {
          status: 409,
          message:
            "Select a different academic year and term in Settings before closing this active year.",
        },
        ACADEMIC_YEAR_HAS_ACTIVE_TERM: {
          status: 409,
          message:
            "Select a different active term before changing this academic year status.",
        },
        YEAR_DATES_CONFLICT: {
          status: 422,
          message: "The academic-year dates must contain all of its terms.",
        },
        ACADEMIC_YEAR_CLOSED: {
          status: 409,
          message: "Terms cannot be added to a closed academic year.",
        },
        TERM_OUTSIDE_ACADEMIC_YEAR: {
          status: 422,
          message: "Term dates must fall within the academic-year dates.",
        },
        CLASS_SUBJECT_REFERENCE_INVALID: {
          status: 422,
          message:
            "Choose an active class, subject and available academic year from this school.",
        },
        TIMETABLE_REFERENCE_INVALID: {
          status: 422,
          message: "Choose a class, subject, teacher and academic period configured for this school.",
        },
        TIMETABLE_CONFLICT: {
          status: 409,
          message: "This class or staff member already has a timetable entry during that time.",
        },
        FEE_CONTEXT_INVALID: { status: 422, message: "Choose an open academic year and a term belonging to that year." },
        INVOICE_CONTEXT_INVALID: { status: 422, message: "Choose the active academic year and an active term belonging to that year." },
        FEE_ITEMS_INVALID: { status: 422, message: "Choose active fee items for the selected period using one currency." },
        INVOICE_STUDENTS_INVALID: { status: 422, message: "Choose active students with enrollment in the selected academic year." },
        INVOICE_NOT_PAYABLE: { status: 409, message: "This invoice is void or already paid." },
        PAYMENT_EXCEEDS_BALANCE: { status: 422, message: "Payment amount exceeds the invoice balance." },
        TEACHER_ASSIGNMENT_REFERENCE_INVALID: {
          status: 422,
          message: "Choose an active teacher, class and available academic year from this school.",
        },
        TEACHER_ASSIGNMENT_SUBJECT_INVALID: {
          status: 422,
          message: "The selected subject must already be assigned to this class for that academic year.",
        },
        STUDENT_ENROLLMENT_REFERENCE_INVALID: {
          status: 422,
          message: "Choose an active class and an available academic year from this school, with an enrollment date inside that year.",
        },
        STUDENT_ROLE_NOT_CONFIGURED: {
          status: 409,
          message: "This school is not configured for Student Portal accounts. Ask a school administrator to complete account setup.",
        },
        ACTIVATION_ALREADY_ACTIVE: { status: 409, message: "This account is already activated." },
        ACTIVATION_UNAVAILABLE: { status: 409, message: "This account is not eligible for a new activation invitation." },
        ACTIVATION_EMAIL_REQUIRED: { status: 422, message: "A valid guardian or staff email is required to send an activation invitation." },
      };
      const mapped = errors[code];
      if (mapped) {
        response
          .status(mapped.status)
          .json({ error: { code, message: mapped.message } });
        return;
      }
      throw error;
    }
  }
  dashboard = (req: Request, res: Response) =>
    this.send(res, this.repository.dashboard(this.school(req)));
  students = (req: Request, res: Response) =>
    this.send(res, this.repository.students(this.school(req)));
  studentProfile = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.studentId);
    if (!id.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid student ID." } }); return; }
    const data = await this.repository.studentProfile(this.school(req), id.data);
    if (!data) { res.status(404).json({ error: { code: "NOT_FOUND", message: "Student not found in this school." } }); return; }
    res.json({ data });
  };
  resendStudentActivation = async (req:Request,res:Response) => {
    const id=uuidParamSchema.safeParse(req.params.studentId);
    if(!id.success){res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid student ID.'}});return;}
    await this.mutation(res,this.activationManagement.resendStudent(this.school(req),id.data),{status:201});
  };
  createStudent = async (req: Request, res: Response) => {
    const guardianEmail = req.body && typeof req.body === 'object' && 'guardian' in req.body
      && req.body.guardian && typeof req.body.guardian === 'object' ? req.body.guardian.email : null;
    if (typeof guardianEmail !== 'string' || !z.email().safeParse(guardianEmail.trim()).success) {
      res.status(422).json({ error: { code: "STUDENT_ACTIVATION_EMAIL_REQUIRED", message: "Enter a valid parent or guardian email to send the Student Portal activation link." } });
      return;
    }
    const body = createStudentSchema.safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid student admission details.", issues: body.error.issues.map(({ path, code }) => ({ path: path.map(String), code })) } }); return; }
    await this.mutation(res, this.studentAdmission.admit(this.school(req), body.data), { status: 201, duplicateCode: "STUDENT_ADMISSION_ALREADY_EXISTS", duplicateMessage: "A student with this admission number already exists in this school." });
  };
  updateStudent = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.studentId), body = updateStudentSchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid student details." } }); return; }
    await this.mutation(res, this.studentAdmission.update(this.school(req), id.data, body.data), { duplicateCode: "STUDENT_ADMISSION_ALREADY_EXISTS", duplicateMessage: "A student with this admission number already exists in this school." });
  };
  teachers = (req: Request, res: Response) =>
    this.send(res, this.repository.teachers(this.school(req)));
  teacher = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.staffId);
    if (!id.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid staff ID." } }); return; }
    const data = await this.repository.teacher(this.school(req), id.data);
    if (!data) { res.status(404).json({ error: { code: "NOT_FOUND", message: "Staff member not found in this school." } }); return; }
    res.json({ data });
  };
  resendTeacherActivation = async (req:Request,res:Response) => {
    const id=uuidParamSchema.safeParse(req.params.staffId);
    if(!id.success){res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid staff ID.'}});return;}
    await this.mutation(res,this.activationManagement.resendTeacher(this.school(req),id.data),{status:201});
  };
  createTeacher = async (req: Request, res: Response) => {
    const body = createTeacherSchema.safeParse(req.body);
    if (!body.success) {
      const emailIssue = body.error.issues.some(({ path }) => path[0] === 'email');
      res.status(emailIssue ? 422 : 400).json({ error: { code: emailIssue ? 'TEACHER_EMAIL_REQUIRED' : 'VALIDATION_ERROR', message: emailIssue ? 'Enter a valid teacher email address to provision the School Admin Portal account.' : 'Invalid teacher details.', issues: body.error.issues.map(({ path, code }) => ({ path: path.map(String), code })) } });
      return;
    }
    await this.mutation(res, this.teacherProvisioning.create(this.school(req), body.data), { status: 201, duplicateCode: "STAFF_EMAIL_ALREADY_EXISTS", duplicateMessage: "A staff record with this email already exists in this school." });
  };
  updateTeacher = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.staffId), body = updateStaffSchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid staff details." } }); return; }
    await this.mutation(res, this.repository.updateTeacher(this.school(req), id.data, body.data), { duplicateCode: "STAFF_EMAIL_ALREADY_EXISTS", duplicateMessage: "A staff record with this email already exists in this school." });
  };
  teacherAssignments = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.staffId), query = staffAssignmentsQuerySchema.safeParse(req.query);
    if (!id.success || !query.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "A valid academicYearId is required." } }); return; }
    const data = await this.repository.teacherAssignments(this.school(req), id.data, query.data.academicYearId);
    if (!data) { res.status(404).json({ error: { code: "NOT_FOUND", message: "Staff member or academic year not found in this school." } }); return; }
    res.json({ data });
  };
  createTeacherAssignment = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.staffId), body = staffAssignmentSchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid teacher assignment." } }); return; }
    await this.mutation(res, this.repository.createTeacherAssignment(this.school(req), id.data, body.data), { status: 201, duplicateCode: "TEACHER_ASSIGNMENT_ALREADY_EXISTS", duplicateMessage: "This teacher is already assigned to that class or subject for the academic year." });
  };
  updateTeacherAssignment = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.staffId), assignment = uuidParamSchema.safeParse(req.params.assignmentId), body = staffAssignmentSchema.safeParse(req.body);
    if (!id.success || !assignment.success || !body.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid teacher assignment." } }); return; }
    await this.mutation(res, this.repository.updateTeacherAssignment(this.school(req), id.data, assignment.data, body.data), { duplicateCode: "TEACHER_ASSIGNMENT_ALREADY_EXISTS", duplicateMessage: "This teacher is already assigned to that class or subject for the academic year." });
  };
  removeTeacherAssignment = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.staffId), assignment = uuidParamSchema.safeParse(req.params.assignmentId);
    if (!id.success || !assignment.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid teacher assignment ID." } }); return; }
    const removed = await this.repository.removeTeacherAssignment(this.school(req), id.data, assignment.data);
    if (!removed) { res.status(404).json({ error: { code: "NOT_FOUND", message: "Teacher assignment not found." } }); return; }
    res.status(204).end();
  };
  classes = (req: Request, res: Response) =>
    this.send(res, this.repository.classes(this.school(req)));
  createClass = async (req: Request, res: Response) => {
    const parsed = createClassSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request body validation failed.",
            issues: parsed.error.issues.map(({ path, code }) => ({
              path: path.map(String),
              code,
            })),
          },
        });
      return;
    }
    try {
      res
        .status(201)
        .json({
          data: await this.repository.createClass(
            this.school(req),
            parsed.data.name,
          ),
        });
    } catch (error) {
      const databaseCode =
        (
          error as {
            code?: unknown;
            original?: { code?: unknown };
            parent?: { code?: unknown };
          }
        )?.code ??
        (error as { original?: { code?: unknown } })?.original?.code ??
        (error as { parent?: { code?: unknown } })?.parent?.code;
      if (databaseCode === "23505") {
        res
          .status(409)
          .json({
            error: {
              code: "CLASS_ALREADY_EXISTS",
              message: "A class with this name already exists.",
            },
          });
        return;
      }
      throw error;
    }
  };
  academicYears = (req: Request, res: Response) =>
    this.send(res, this.repository.academicYears(this.school(req)));
  createAcademicYear = async (req: Request, res: Response) => {
    const parsed = createAcademicYearSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request body validation failed.",
            issues: parsed.error.issues.map(({ path, code }) => ({
              path: path.map(String),
              code,
            })),
          },
        });
      return;
    }
    await this.mutation(
      res,
      this.repository.createAcademicYear(this.school(req), parsed.data),
      {
        status: 201,
        duplicateCode: "ACADEMIC_YEAR_ALREADY_EXISTS",
        duplicateMessage:
          "An academic year with this name already exists in this school.",
      },
    );
  };
  updateAcademicYear = async (req: Request, res: Response) => {
    const id = academicYearIdSchema.safeParse(req.params.yearId),
      body = updateAcademicYearSchema.safeParse(req.body);
    if (!id.success || !body.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid academic-year details.",
          },
        });
      return;
    }
    await this.mutation(
      res,
      this.repository.updateAcademicYear(this.school(req), id.data, body.data),
      {
        duplicateCode: "ACADEMIC_YEAR_ALREADY_EXISTS",
        duplicateMessage:
          "An academic year with this name already exists in this school.",
      },
    );
  };
  createTerm = async (req: Request, res: Response) => {
    const id = academicYearIdSchema.safeParse(req.params.yearId),
      body = createTermSchema.safeParse(req.body);
    if (!id.success || !body.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid term details." },
        });
      return;
    }
    await this.mutation(
      res,
      this.repository.createTerm(this.school(req), id.data, body.data),
      {
        status: 201,
        duplicateCode: "TERM_ALREADY_EXISTS",
        duplicateMessage:
          "A term with this name or sequence already exists in this academic year.",
      },
    );
  };
  updateTerm = async (req: Request, res: Response) => {
    const year = academicYearIdSchema.safeParse(req.params.yearId),
      term = academicYearIdSchema.safeParse(req.params.termId),
      body = updateTermSchema.safeParse(req.body);
    if (!year.success || !term.success || !body.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid term details." },
        });
      return;
    }
    await this.mutation(
      res,
      this.repository.updateTerm(
        this.school(req),
        year.data,
        term.data,
        body.data,
      ),
      {
        duplicateCode: "TERM_ALREADY_EXISTS",
        duplicateMessage:
          "A term with this name or sequence already exists in this academic year.",
      },
    );
  };
  subjects = (req: Request, res: Response) =>
    this.send(res, this.repository.subjects(this.school(req)));
  createSubject = async (req: Request, res: Response) => {
    const parsed = createSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request body validation failed.",
            issues: parsed.error.issues.map(({ path, code }) => ({
              path: path.map(String),
              code,
            })),
          },
        });
      return;
    }
    await this.mutation(
      res,
      this.repository.createSubject(this.school(req), parsed.data.name),
      {
        status: 201,
        duplicateCode: "SUBJECT_ALREADY_EXISTS",
        duplicateMessage:
          "A subject with this name already exists in this school.",
      },
    );
  };
  updateSubject = async (req: Request, res: Response) => {
    const id = academicYearIdSchema.safeParse(req.params.subjectId),
      body = updateSubjectSchema.safeParse(req.body);
    if (!id.success || !body.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid subject details.",
          },
        });
      return;
    }
    await this.mutation(
      res,
      this.repository.updateSubject(this.school(req), id.data, body.data),
      {
        duplicateCode: "SUBJECT_ALREADY_EXISTS",
        duplicateMessage:
          "A subject with this name already exists in this school.",
      },
    );
  };
  classSubjectOptions = async (req: Request, res: Response) => {
    const classId = academicYearIdSchema.safeParse(req.params.classId),
      query = classSubjectQuerySchema.safeParse(req.query);
    if (!classId.success || !query.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "A valid academicYearId is required.",
          },
        });
      return;
    }
    const data = await this.repository.classSubjectOptions(
      this.school(req),
      classId.data,
      query.data.academicYearId,
    );
    if (!data) {
      res
        .status(404)
        .json({
          error: {
            code: "NOT_FOUND",
            message: "Class or academic year not found in this school.",
          },
        });
      return;
    }
    res.json({ data });
  };
  assignClassSubject = async (req: Request, res: Response) => {
    const classId = academicYearIdSchema.safeParse(req.params.classId),
      body = classSubjectAssignmentSchema.safeParse(req.body);
    if (!classId.success || !body.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid class-subject assignment.",
          },
        });
      return;
    }
    await this.mutation(
      res,
      this.repository.assignClassSubject(
        this.school(req),
        classId.data,
        body.data,
      ),
      {
        status: 201,
        duplicateCode: "CLASS_SUBJECT_ALREADY_ASSIGNED",
        duplicateMessage:
          "This subject is already assigned to the class for that academic year.",
      },
    );
  };
  removeClassSubject = async (req: Request, res: Response) => {
    const classId = academicYearIdSchema.safeParse(req.params.classId),
      assignmentId = academicYearIdSchema.safeParse(req.params.assignmentId);
    if (!classId.success || !assignmentId.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid assignment ID.",
          },
        });
      return;
    }
    try {
      const removed = await this.repository.removeClassSubject(
        this.school(req),
        classId.data,
        assignmentId.data,
      );
      if (!removed) {
        res
          .status(404)
          .json({
            error: {
              code: "NOT_FOUND",
              message: "Class-subject assignment not found.",
            },
          });
        return;
      }
      res.status(204).end();
    } catch (error) {
      const wrapped = error as {
        code?: unknown;
        original?: { code?: unknown };
        parent?: { code?: unknown };
      };
      if (
        (wrapped?.code ?? wrapped?.original?.code ?? wrapped?.parent?.code) ===
        "23503"
      ) {
        res
          .status(409)
          .json({
            error: {
              code: "CLASS_SUBJECT_IN_USE",
              message:
                "This assignment is referenced by academic records and cannot be removed.",
            },
          });
        return;
      }
      throw error;
    }
  };
  results = (req: Request, res: Response) =>
    this.send(res, this.repository.results(this.school(req)));
  resultAssessments = async (req: Request, res: Response) => {
    const parsed = resultsContextSchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid academic year, term, class and class subject are required.' } }); return; }
    try { await this.send(res, this.repository.resultAssessments(this.school(req), parsed.data)); }
    catch (error) { if (error instanceof Error && error.message === 'RESULTS_CONTEXT_INVALID') { res.status(422).json({ error: { code: error.message, message: 'The selected term, class, subject and academic year do not match.' } }); return; } throw error; }
  };
  createResultAssessment = async (req: Request, res: Response) => {
    const parsed = createAssessmentSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Assessment details are invalid.', issues: parsed.error.issues.map(({ path, code }) => ({ path: path.map(String), code })) } }); return; }
    try { res.status(201).json({ data: await this.repository.createResultAssessment(this.school(req), parsed.data) }); }
    catch (error) { if (error instanceof Error && ['RESULTS_CONTEXT_INVALID','RESULTS_ROSTER_EMPTY'].includes(error.message)) { res.status(422).json({ error: { code: error.message, message: error.message === 'RESULTS_ROSTER_EMPTY' ? 'No active students are enrolled in this class for the selected year.' : 'The selected term, class, subject and academic year do not match.' } }); return; } throw error; }
  };
  saveResultScores = async (req: Request, res: Response) => {
    const id = academicYearIdSchema.safeParse(req.params.assessmentId), body = assessmentScoresSchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Assessment or score data is invalid.' } }); return; }
    try { res.json({ data: await this.repository.saveResultScores(this.school(req), id.data, body.data.scores) }); }
    catch (error) { if (error instanceof Error && ['ASSESSMENT_NOT_EDITABLE','SCORE_OUT_OF_RANGE','STUDENT_NOT_IN_ROSTER'].includes(error.message)) { const messages: Record<string,string> = { ASSESSMENT_NOT_EDITABLE: 'Scores can only be changed while the assessment is a draft.', SCORE_OUT_OF_RANGE: 'A score exceeds the assessment maximum.', STUDENT_NOT_IN_ROSTER: 'A selected student is not enrolled in this class.' }; res.status(error.message === 'ASSESSMENT_NOT_EDITABLE' ? 409 : 422).json({ error: { code: error.message, message: messages[error.message] } }); return; } throw error; }
  };
  finalizeResultAssessment = async (req: Request, res: Response) => {
    const id = academicYearIdSchema.safeParse(req.params.assessmentId);
    if (!id.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'A valid assessment ID is required.' } }); return; }
    try { res.json({ data: await this.repository.finalizeResultAssessment(this.school(req), id.data) }); }
    catch (error) { if (error instanceof Error && ['ASSESSMENT_NOT_EDITABLE','RESULTS_INCOMPLETE'].includes(error.message)) { res.status(error.message === 'ASSESSMENT_NOT_EDITABLE' ? 409 : 422).json({ error: { code: error.message, message: error.message === 'RESULTS_INCOMPLETE' ? 'Enter a valid score for every currently enrolled student before finalizing.' : 'This assessment is not in draft status.' } }); return; } throw error; }
  };
  publishResults = async (req: Request, res: Response) => {
    try {
      res.json({
        data: await this.repository.publishResults(
          this.school(req),
          req.auth!.membershipId,
        ),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message === "RESULTS_NOT_READY" ||
          error.message === "RESULTS_INCOMPLETE")
      ) {
        res
          .status(409)
          .json({
            error: {
              code: error.message,
              message:
                error.message === "RESULTS_NOT_READY"
                  ? "No finalized results are ready to publish."
                  : "Results are incomplete or outside their maximum scores; nothing was published.",
            },
          });
        return;
      }
      throw error;
    }
  };
  exams = (req: Request, res: Response) =>
    this.send(res, this.repository.exams(this.school(req)));
  createExam = async (req: Request, res: Response) => {
    const parsed = createExamSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request body validation failed.",
            issues: parsed.error.issues.map(({ path, code }) => ({
              path: path.map(String),
              code,
            })),
          },
        });
      return;
    }
    try {
      res
        .status(201)
        .json({
          data: await this.repository.createExam(this.school(req), parsed.data),
        });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "CLASS_SUBJECT_NOT_FOUND"
      ) {
        res
          .status(422)
          .json({
            error: {
              code: "CLASS_SUBJECT_NOT_FOUND",
              message:
                "The selected class and subject are not configured for the active academic term.",
            },
          });
        return;
      }
      throw error;
    }
  };
  private async cbtAction(
    res: Response,
    action: Promise<unknown>,
    status = 200,
  ) {
    try {
      const data = await action;
      if (data === null) {
        res
          .status(404)
          .json({
            error: { code: "NOT_FOUND", message: "CBT record not found." },
          });
        return;
      }
      res.status(status).json({ data });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const statuses: Record<string, number> = {
        CLASS_SUBJECT_NOT_FOUND: 422,
        EXAM_NOT_EDITABLE: 409,
        EXAM_NOT_PUBLISHABLE: 409,
        EXAM_NOT_CLOSABLE: 409,
        EXAM_NOT_RELEASABLE: 409,
        INVALID_SCHEDULE: 400,
        EXAM_UNAVAILABLE: 404,
        ATTEMPT_NOT_FOUND: 404,
        ATTEMPT_CLOSED: 409,
        INVALID_ANSWER: 400,
      };
      if (statuses[code]) {
        res
          .status(statuses[code]!)
          .json({
            error: { code, message: code.replaceAll("_", " ").toLowerCase() },
          });
        return;
      }
      throw error;
    }
  }
  adminExams = async (req: Request, res: Response) => {
    const parsed = examListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid exam filters." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.listAdmin(this.school(req), parsed.data.status),
    );
  };
  adminCreateExam = async (req: Request, res: Response) => {
    const parsed = createExamSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request body validation failed.",
          },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.create(this.school(req), parsed.data),
      201,
    );
  };
  adminExamDetail = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.examId);
    if (!id.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid exam ID." },
        });
      return;
    }
    await this.cbtAction(res, this.cbt.detail(this.school(req), id.data));
  };
  adminUpdateExam = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.examId),
      body = createExamSchema.safeParse(req.body);
    if (!id.success || !body.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid exam update." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.updateDraft(this.school(req), id.data, body.data),
    );
  };
  adminPublishExam = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.examId),
      body = publishExamSchema.safeParse(req.body ?? {});
    if (!id.success || !body.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid schedule." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.publish(
        this.school(req),
        id.data,
        body.data.startsAt ?? null,
        body.data.endsAt ?? null,
      ),
    );
  };
  adminCloseExam = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.examId);
    if (!id.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid exam ID." },
        });
      return;
    }
    await this.cbtAction(res, this.cbt.close(this.school(req), id.data));
  };
  adminReleaseExam = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.examId);
    if (!id.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid exam ID." },
        });
      return;
    }
    await this.cbtAction(res, this.cbt.release(this.school(req), id.data));
  };
  adminExamAttempts = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.examId);
    if (!id.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid exam ID." },
        });
      return;
    }
    await this.cbtAction(res, this.cbt.listAttempts(this.school(req), id.data));
  };
  adminExamAttempt = async (req: Request, res: Response) => {
    const exam = uuidParamSchema.safeParse(req.params.examId),
      attempt = uuidParamSchema.safeParse(req.params.attemptId);
    if (!exam.success || !attempt.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid attempt ID." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.adminAttempt(this.school(req), exam.data, attempt.data),
    );
  };
  availableExams = (req: Request, res: Response) =>
    this.cbtAction(
      res,
      this.cbt.listAvailable(this.school(req), this.student(req)),
    );
  startExam = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.examId);
    if (!id.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid exam ID." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.start(this.school(req), this.student(req), id.data),
      201,
    );
  };
  resumeExam = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.attemptId);
    if (!id.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid attempt ID." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.resume(this.school(req), this.student(req), id.data),
    );
  };
  saveExamAnswer = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.attemptId),
      body = answerSchema.safeParse(req.body);
    if (!id.success || !body.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid answer." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.saveAnswer(
        this.school(req),
        this.student(req),
        id.data,
        body.data,
      ),
    );
  };
  submitExam = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.attemptId);
    if (!id.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid attempt ID." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.submit(this.school(req), this.student(req), id.data),
    );
  };
  studentExamResult = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.attemptId);
    if (!id.success) {
      res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid attempt ID." },
        });
      return;
    }
    await this.cbtAction(
      res,
      this.cbt.studentResult(this.school(req), this.student(req), id.data),
    );
  };
  fees = (req: Request, res: Response) =>
    this.send(res, this.repository.fees(this.school(req)));
  feeItems = async (req: Request, res: Response) => {
    const parsed = feeItemsQuerySchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "A valid academic year is required." } }); return; }
    await this.send(res, this.repository.feeItems(this.school(req), parsed.data.academicYearId));
  };
  createFeeItem = async (req: Request, res: Response) => {
    const parsed = feeItemSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter a valid fee name, amount, currency and academic period." } }); return; }
    await this.mutation(res, this.repository.createFeeItem(this.school(req), parsed.data), { status: 201, duplicateCode: "FEE_ITEM_DUPLICATE", duplicateMessage: "A fee with this name already exists for that period." });
  };
  updateFeeItem = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.feeItemId), parsed = updateFeeItemSchema.safeParse(req.body);
    if (!id.success || !parsed.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter valid fee details." } }); return; }
    await this.mutation(res, this.repository.updateFeeItem(this.school(req), id.data, parsed.data), { duplicateCode: "FEE_ITEM_DUPLICATE", duplicateMessage: "A fee with this name already exists for that period." });
  };
  adminInvoices = async (req: Request, res: Response) => {
    const parsed = feeItemsQuerySchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "A valid academic year is required." } }); return; }
    await this.send(res, this.repository.adminInvoices(this.school(req), parsed.data.academicYearId));
  };
  generateInvoices = async (req: Request, res: Response) => {
    const parsed = invoiceGenerationSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Choose an academic period, class or students, and at least one fee." } }); return; }
    await this.mutation(res, this.repository.generateInvoices(this.school(req), parsed.data), { status: 201 });
  };
  recordManualPayment = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.invoiceId), parsed = manualPaymentSchema.safeParse(req.body);
    if (!id.success || !parsed.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter a valid positive payment amount, method and optional reference." } }); return; }
    await this.mutation(res, this.repository.recordManualPayment(this.school(req), id.data, parsed.data), { status: 201, duplicateCode: "PAYMENT_REFERENCE_DUPLICATE", duplicateMessage: "That payment reference has already been recorded." });
  };
  attendance = (req: Request, res: Response) =>
    this.send(res, this.repository.attendance(this.school(req)));
  getAttendanceSession = async (req: Request, res: Response) => {
    const parsed = attendanceSessionQuerySchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Valid class, academic year, term and attendance date are required." } }); return; }
    try { await this.send(res, this.repository.attendanceSession(this.school(req), parsed.data)); }
    catch (error) {
      if (error instanceof Error && ["ATTENDANCE_CONTEXT_INVALID", "ATTENDANCE_SESSION_CONFLICT"].includes(error.message)) {
        res.status(error.message === "ATTENDANCE_CONTEXT_INVALID" ? 422 : 409).json({ error: { code: error.message, message: error.message === "ATTENDANCE_CONTEXT_INVALID" ? "The selected class, active academic period and date do not match." : "Attendance already exists for this class and date under another academic period." } }); return;
      }
      throw error;
    }
  };
  openAttendanceSession = async (req: Request, res: Response) => {
    const parsed = attendanceSessionContextSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Attendance session details are invalid." } }); return; }
    try { res.status(201).json({ data: await this.repository.openAttendanceSession(this.school(req), req.auth!.membershipId, parsed.data) }); }
    catch (error) {
      if (error instanceof Error && ["ATTENDANCE_CONTEXT_INVALID", "ATTENDANCE_ROSTER_EMPTY"].includes(error.message)) {
        res.status(422).json({ error: { code: error.message, message: error.message === "ATTENDANCE_ROSTER_EMPTY" ? "There are no active students enrolled in this class for the selected year." : "The selected class, active academic period and date do not match." } }); return;
      }
      const databaseError = error as { code?: string; original?: { code?: string }; parent?: { code?: string } };
      if ((databaseError.code ?? databaseError.original?.code ?? databaseError.parent?.code) === "23505") { res.status(409).json({ error: { code: "ATTENDANCE_SESSION_EXISTS", message: "An attendance session already exists for this class and date." } }); return; }
      throw error;
    }
  };
  saveAttendanceRecords = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.sessionId), body = attendanceMarksSchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Attendance records are invalid." } }); return; }
    try { res.json({ data: await this.repository.saveAttendanceRecords(this.school(req), id.data, body.data.records) }); }
    catch (error) {
      if (error instanceof Error && ["ATTENDANCE_SESSION_NOT_FOUND", "ATTENDANCE_ROSTER_MISMATCH"].includes(error.message)) { res.status(error.message === "ATTENDANCE_SESSION_NOT_FOUND" ? 404 : 422).json({ error: { code: error.message, message: error.message === "ATTENDANCE_SESSION_NOT_FOUND" ? "Attendance session not found in this school." : "Submit exactly one attendance mark for every currently enrolled student in the session class." } }); return; }
      throw error;
    }
  };
  timetable = (req: Request, res: Response) =>
    this.send(res, this.repository.timetable(this.school(req)));
  teacherAssignmentsForSelf = (req: Request, res: Response) => this.send(res, this.repository.teacherAssignmentsForSelf(this.school(req), this.staff(req)));
  teacherStudentsForSelf = async (req: Request, res: Response) => {
    const query = teacherRosterQuerySchema.safeParse(req.query);
    if (!query.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'A valid class, academic year and assignment subject are required.' } }); return; }
    const rows = await this.repository.teacherStudents(this.school(req), this.staff(req), query.data.classId, query.data.academicYearId, query.data.classSubjectId);
    if (!rows) { res.status(403).json({ error: { code: 'TEACHER_ASSIGNMENT_REQUIRED', message: 'You are not assigned to this class.' } }); return; }
    res.json({ data: rows });
  };
  teacherTimetableForSelf = (req: Request, res: Response) => this.send(res, this.repository.teacherTimetable(this.school(req), this.staff(req)));
  teacherAttendanceSession = async (req: Request, res: Response) => {
    const parsed = attendanceSessionQuerySchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid class, academic year, term and attendance date are required.' } }); return; }
    if (!await this.teacherAttendanceAccess(req, res, parsed.data.classId, parsed.data.academicYearId)) return;
    await this.mutation(res, this.repository.attendanceSession(this.school(req), parsed.data));
  };
  teacherOpenAttendanceSession = async (req: Request, res: Response) => {
    const parsed = attendanceSessionContextSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Attendance session details are invalid.' } }); return; }
    if (!await this.teacherAttendanceAccess(req, res, parsed.data.classId, parsed.data.academicYearId)) return;
    await this.mutation(res, this.repository.openAttendanceSession(this.school(req), req.auth!.membershipId, parsed.data), { status: 201 });
  };
  teacherSaveAttendanceRecords = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.sessionId), body = attendanceMarksSchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Attendance records are invalid.' } }); return; }
    const session = await this.repository.teacherAttendanceSessionContext(this.school(req), this.staff(req), id.data);
    if (!session) { res.status(403).json({ error: { code: 'TEACHER_CLASS_WIDE_ASSIGNMENT_REQUIRED', message: 'A class-wide assignment is required to manage attendance for this session.' } }); return; }
    await this.mutation(res, this.repository.saveAttendanceRecords(this.school(req), id.data, body.data.records));
  };
  teacherResultAssessments = async (req: Request, res: Response) => {
    const parsed = resultsContextSchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid result context is required.' } }); return; }
    if (!await this.teacherAccess(req, res, parsed.data.classId, parsed.data.academicYearId, parsed.data.classSubjectId)) return;
    await this.mutation(res, this.repository.resultAssessments(this.school(req), parsed.data));
  };
  teacherCreateResultAssessment = async (req: Request, res: Response) => {
    const parsed = createAssessmentSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Assessment details are invalid.' } }); return; }
    if (!await this.teacherAccess(req, res, parsed.data.classId, parsed.data.academicYearId, parsed.data.classSubjectId)) return;
    await this.mutation(res, this.repository.createResultAssessment(this.school(req), parsed.data), { status: 201 });
  };
  teacherSaveResultScores = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.assessmentId), body = assessmentScoresSchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Assessment or score data is invalid.' } }); return; }
    const context = await this.repository.teacherAssessmentContext(this.school(req), id.data);
    if (!context || !await this.teacherAccess(req, res, context.class_id, context.academic_year_id, context.class_subject_id)) return;
    await this.mutation(res, this.repository.saveResultScores(this.school(req), id.data, body.data.scores));
  };
  teacherFinalizeResultAssessment = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.assessmentId);
    if (!id.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'A valid assessment ID is required.' } }); return; }
    const context = await this.repository.teacherAssessmentContext(this.school(req), id.data);
    if (!context || !await this.teacherAccess(req, res, context.class_id, context.academic_year_id, context.class_subject_id)) return;
    await this.mutation(res, this.repository.finalizeResultAssessment(this.school(req), id.data));
  };
  createTimetableEntry = async (req: Request, res: Response) => {
    const body = timetableEntrySchema.safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Timetable entry details are invalid.", issues: body.error.issues.map(({ path, code }) => ({ path: path.map(String), code })) } }); return; }
    await this.mutation(res, this.repository.createTimetableEntry(this.school(req), body.data), { status: 201 });
  };
  updateTimetableEntry = async (req: Request, res: Response) => {
    const id = uuidParamSchema.safeParse(req.params.entryId), body = timetableEntrySchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Timetable entry details are invalid." } }); return; }
    await this.mutation(res, this.repository.updateTimetableEntry(this.school(req), id.data, body.data));
  };
  settings = (req: Request, res: Response) =>
    this.send(res, this.repository.settings(this.school(req)));
  updateSettings = async (req: Request, res: Response) => {
    const parsed = adminSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request body validation failed.",
            issues: parsed.error.issues.map(({ path, code }) => ({
              path: path.map(String),
              code,
            })),
          },
        });
      return;
    }
    try {
      await this.repository.updateSettings(this.school(req), parsed.data);
      res.json({ data: await this.repository.settings(this.school(req)) });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "ACADEMIC_CONTEXT_INVALID"
      ) {
        res
          .status(422)
          .json({
            error: {
              code: "ACADEMIC_CONTEXT_INVALID",
              message:
                "Choose an available academic year and a term within that year.",
            },
          });
        return;
      }
      throw error;
    }
  };
  overview = async (req: Request, res: Response) => {
    const student = this.student(req);
    const profile = await this.repository.studentOverview(
      this.school(req),
      student,
    );
    if (!profile) {
      res
        .status(404)
        .json({
          error: { code: "NOT_FOUND", message: "Student profile not found." },
        });
      return;
    }
    const [results, fees, attendance, stats] = await Promise.all([
      this.repository.studentResults(this.school(req), student),
      this.repository.studentFees(this.school(req), student),
      this.repository.studentAttendance(this.school(req), student),
      this.repository.studentOverviewStats(this.school(req), student),
    ]);
    res.json({
      data: {
        profile,
        results,
        fees,
        attendance,
        stats: stats[0] ?? {
          term_average: null,
          position: null,
          class_size: null,
        },
      },
    });
  };
  studentResults = (req: Request, res: Response) =>
    this.send(
      res,
      this.repository.studentResults(this.school(req), this.student(req)),
    );
  studentReportCard = async (req: Request, res: Response) => {
    const report = await this.repository.studentReportCard(
      this.school(req),
      this.student(req),
    );
    if (!report) {
      res
        .status(404)
        .json({
          error: {
            code: "NOT_FOUND",
            message: "Student report card is unavailable.",
          },
        });
      return;
    }
    res.json({ data: report });
  };
  studentExams = (req: Request, res: Response) =>
    this.send(
      res,
      this.repository.studentExams(this.school(req), this.student(req)),
    );
  studentFees = (req: Request, res: Response) =>
    this.send(
      res,
      this.repository.studentFees(this.school(req), this.student(req)),
    );
  studentAttendance = (req: Request, res: Response) =>
    this.send(
      res,
      this.repository.studentAttendance(this.school(req), this.student(req)),
    );
  studentTimetable = (req: Request, res: Response) =>
    this.send(
      res,
      this.repository.studentTimetable(this.school(req), this.student(req)),
    );
  studentSettings = (req: Request, res: Response) =>
    this.send(
      res,
      this.repository.studentContacts(this.school(req), this.student(req)),
    );
  updateStudentSettings = async (req: Request, res: Response) => {
    const parsed = studentSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request body validation failed.",
            issues: parsed.error.issues.map(({ path, code }) => ({
              path: path.map(String),
              code,
            })),
          },
        });
      return;
    }
    try {
      await this.repository.updateStudentSettings(
        this.school(req),
        this.student(req),
        parsed.data,
      );
      res.json({
        data: await this.repository.studentContacts(
          this.school(req),
          this.student(req),
        ),
      });
    } catch (error) {
      if (error instanceof Error && error.message === "NOT_FOUND") {
        res
          .status(404)
          .json({
            error: { code: "NOT_FOUND", message: "Student profile not found." },
          });
        return;
      }
      throw error;
    }
  };
  initializeStudentPayment = async (req: Request, res: Response) => {
    const body = onlinePaymentSchema.safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter an invoice and a positive payment amount.' } }); return; }
    const contacts = req.auth?.email ? null : await this.repository.studentContacts(this.school(req), this.student(req));
    const email = req.auth?.email ?? (typeof contacts?.parentEmail === 'string' ? contacts.parentEmail : null);
    if (!email) { res.status(422).json({ error: { code: 'PAYMENT_EMAIL_REQUIRED', message: 'Add a valid email address to your student account before paying online.' } }); return; }
    try { res.status(201).json({ data: await this.payments.initialize({ school: this.school(req), student: this.student(req), invoice: body.data.invoiceId, amount: body.data.amount, email }) }); }
    catch (error) { this.paymentError(res, error); }
  };
  verifyStudentPayment = async (req: Request, res: Response) => {
    const body = paymentReferenceSchema.safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter a valid payment reference.' } }); return; }
    try { res.json({ data: await this.payments.verify(body.data.reference, this.school(req), this.student(req)) }); }
    catch (error) { this.paymentError(res, error); }
  };
  private paymentError(response: Response, error: unknown) {
    const code = error instanceof Error ? error.message : '';
    const mapped: Record<string, [number, string]> = {
      PAYMENTS_NOT_CONFIGURED: [503, 'Online payments are not configured.'],
      PAYMENT_NOT_FOUND: [404, 'Payment reference not found for this student.'],
      INVOICE_NOT_PAYABLE: [409, 'This invoice is not eligible for payment.'],
      PAYMENT_EXCEEDS_BALANCE: [422, 'Payment amount exceeds the current invoice balance.'],
      PAYMENT_AMOUNT_INVALID: [422, 'Enter a valid payment amount.'],
      PAYSTACK_REQUEST_FAILED: [502, 'Paystack could not process the request. Try again later.'],
      PAYSTACK_RESPONSE_INVALID: [502, 'Paystack returned an invalid checkout response.'],
      PAYSTACK_TRANSACTION_MISMATCH: [409, 'The transaction details do not match this payment. Contact your school.'],
    };
    const [status, message] = mapped[code] ?? [500, 'Unable to process this payment.'];
    response.status(status).json({ error: { code: mapped[code] ? code : 'PAYMENT_ERROR', message } });
  }
}
