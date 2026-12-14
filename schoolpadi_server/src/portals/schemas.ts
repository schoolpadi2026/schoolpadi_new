import { z } from "zod";

const cleanText = (max: number) => z.string().trim().min(1).max(max);
export const studentAdmissionNumberSchema = cleanText(64).refine((value) => !/[\u0000-\u001f\u007f]/.test(value));
const nullableEmail = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === ""
      ? null
      : typeof value === "string"
        ? value.trim()
        : value,
  z.email().nullable(),
);
const nullablePhone = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === ""
      ? null
      : typeof value === "string"
        ? value.trim()
        : value,
  z.string().max(32).nullable(),
);
const requiredEmail = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : value),
  z.email(),
);
export const adminSettingsSchema = z
  .object({
    name: cleanText(200),
    email: requiredEmail,
    phone: z.string().trim().min(1).max(32),
    address: z.string().trim().min(1).max(2000),
    academicYearId: z.uuid().optional(),
    termId: z.uuid().optional(),
  })
  .strict()
  .refine(
    (value) =>
      (value.academicYearId === undefined) === (value.termId === undefined),
    {
      message: "Academic year and term must be selected together.",
      path: ["termId"],
    },
  );
export const createClassSchema = z.object({ name: cleanText(100) }).strict();
export const createStaffSchema = z
  .object({
    fullName: cleanText(200),
    email: nullableEmail,
    phone: nullablePhone,
  })
  .strict();
export const createTeacherSchema = z.object({
  fullName: cleanText(200),
  email: requiredEmail,
  phone: nullablePhone,
}).strict();
export const updateStaffSchema = createStaffSchema
  .extend({ status: z.enum(["active", "inactive"]) })
  .strict();
export const staffAssignmentsQuerySchema = z
  .object({ academicYearId: z.uuid() })
  .strict();
export const staffAssignmentSchema = z
  .object({
    classId: z.uuid(),
    academicYearId: z.uuid(),
    classSubjectId: z.uuid().nullable().optional(),
  })
  .strict()
  .transform((value) => ({
    ...value,
    classSubjectId: value.classSubjectId ?? null,
  }));
const studentBirthDate = z.iso
  .date()
  .refine((value) => value <= new Date().toISOString().slice(0, 10), {
    message: "Date of birth cannot be in the future.",
  });
const guardianAdmissionSchema = z
  .object({
    fullName: cleanText(200),
    relationship: cleanText(40),
    email: nullableEmail,
    phone: nullablePhone,
  })
  .strict()
  .refine((value) => Boolean(value.email || value.phone), {
    message: "Provide a guardian email address or phone number.",
    path: ["phone"],
  });
const studentEnrollmentSchema = z
  .object({
    classId: z.uuid(),
    academicYearId: z.uuid(),
    enrolledOn: z.iso.date(),
  })
  .strict();
const studentProfileFields = {
  admissionNumber: studentAdmissionNumberSchema,
  firstName: cleanText(100),
  lastName: cleanText(100),
  gender: z.enum(["female", "male", "other"]).nullable(),
  dateOfBirth: studentBirthDate,
  guardian: guardianAdmissionSchema,
  enrollment: studentEnrollmentSchema,
};
export const createStudentSchema = z
  .object({
    ...studentProfileFields,
  })
  .strict()
  .refine((value) => Boolean(value.guardian.email), {
    message: "A valid parent or guardian email is required to activate the Student Portal account.",
    path: ["guardian", "email"],
  });
export const updateStudentSchema = z.object(studentProfileFields).strict();
const academicYearFields = {
  name: cleanText(40),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
};
export const createAcademicYearSchema = z
  .object(academicYearFields)
  .strict()
  .refine((value) => value.endsOn >= value.startsOn, {
    message: "End date must be on or after the start date.",
    path: ["endsOn"],
  });
export const updateAcademicYearSchema = z
  .object({
    ...academicYearFields,
    status: z.enum(["planned", "active", "closed"]),
  })
  .strict()
  .refine((value) => value.endsOn >= value.startsOn, {
    message: "End date must be on or after the start date.",
    path: ["endsOn"],
  });
const termFields = {
  name: cleanText(40),
  sequence: z.number().int().min(1).max(32767),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
};
export const createTermSchema = z
  .object(termFields)
  .strict()
  .refine((value) => value.endsOn >= value.startsOn, {
    message: "End date must be on or after the start date.",
    path: ["endsOn"],
  });
export const updateTermSchema = createTermSchema;
export const createSubjectSchema = z.object({ name: cleanText(120) }).strict();
export const updateSubjectSchema = z
  .object({ name: cleanText(120), active: z.boolean() })
  .strict();
export const classSubjectAssignmentSchema = z
  .object({ subjectId: z.uuid(), academicYearId: z.uuid() })
  .strict();
export const academicYearIdSchema = z.uuid();
export const resultsContextSchema = z.object({ academicYearId: z.uuid(), termId: z.uuid(), classId: z.uuid(), classSubjectId: z.uuid() }).strict();
export const createAssessmentSchema = resultsContextSchema.extend({ name: cleanText(160), component: z.enum(["ca", "exam", "other"]), maximumScore: z.number().finite().gt(0).max(99999.99), heldOn: z.iso.date().nullable().optional() }).strict();
export const assessmentScoresSchema = z.object({ scores: z.array(z.object({ studentId: z.uuid(), score: z.number().finite().min(0).max(99999.99).nullable() }).strict()).min(1).max(1000) }).strict().refine((value) => new Set(value.scores.map((item) => item.studentId)).size === value.scores.length, { message: "Each student may appear only once." });
export const attendanceSessionContextSchema = z.object({ classId: z.uuid(), academicYearId: z.uuid(), termId: z.uuid(), heldOn: z.iso.date() }).strict();
export const attendanceSessionQuerySchema = attendanceSessionContextSchema;
export const teacherRosterQuerySchema = z.object({
  classId: z.uuid(), academicYearId: z.uuid(),
  classSubjectId: z.preprocess((value) => value === 'null' ? null : value, z.uuid().nullable()),
}).strict();
export const attendanceMarksSchema = z.object({ records: z.array(z.object({ studentId: z.uuid(), status: z.enum(["present", "absent", "late", "excused"]) }).strict()).min(1).max(1000) }).strict().refine((value) => new Set(value.records.map((record) => record.studentId)).size === value.records.length, { message: "Each student may appear only once." });
const timetableFields = { classId: z.uuid(), academicYearId: z.uuid(), termId: z.uuid().nullable(), classSubjectId: z.uuid().nullable(), staffId: z.uuid().nullable(), weekday: z.number().int().min(1).max(5), startsAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/), endsAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/), label: cleanText(120) };
export const timetableEntrySchema = z.object(timetableFields).strict().refine((value) => value.startsAt < value.endsAt, { message: "End time must be after start time.", path: ["endsAt"] });
const moneyValue = z.string().regex(/^(0|[1-9]\d{0,9})(?:\.\d{1,2})?$/);
export const feeItemSchema = z.object({ academicYearId: z.uuid(), termId: z.uuid().nullable(), name: cleanText(120), amount: moneyValue, currency: z.string().regex(/^[A-Z]{3}$/) }).strict();
export const updateFeeItemSchema = feeItemSchema.extend({ active: z.boolean() }).strict();
export const feeItemsQuerySchema = z.object({ academicYearId: z.uuid() }).strict();
export const invoiceGenerationSchema = z.object({ academicYearId: z.uuid(), termId: z.uuid().nullable(), classId: z.uuid().nullable(), studentIds: z.array(z.uuid()).max(1000), feeItemIds: z.array(z.uuid()).min(1).max(100), dueOn: z.iso.date().nullable() }).strict().refine((value) => (value.classId !== null) !== (value.studentIds.length > 0), { message: "Choose either one class or one or more students." }).refine((value) => new Set(value.studentIds).size === value.studentIds.length, { message: "Each student may only be selected once." }).refine((value) => new Set(value.feeItemIds).size === value.feeItemIds.length, { message: "Each fee item may only be selected once." });
export const manualPaymentSchema = z.object({ amount: moneyValue.refine((value) => !/^0+(?:\.0{1,2})?$/.test(value), { message: "Payment amount must be greater than zero." }), method: cleanText(40), providerReference: z.string().trim().max(120).nullable() }).strict();
export const onlinePaymentSchema = z.object({ invoiceId: z.uuid(), amount: moneyValue.refine((value) => !/^0+(?:\.0{1,2})?$/.test(value), { message: "Payment amount must be greater than zero." }) }).strict();
export const paymentReferenceSchema = z.object({ reference: z.string().trim().min(1).max(120).regex(/^SP-[0-9a-f-]{36}$/i) }).strict();
export const classSubjectQuerySchema = z
  .object({ academicYearId: z.uuid() })
  .strict();
export const studentSettingsSchema = z
  .object({
    fullName: cleanText(200),
    parentEmail: nullableEmail,
    parentPhone: nullablePhone,
  })
  .strict();
const normalizedExamSchema = z
  .object({
    title: cleanText(160),
    className: cleanText(100),
    subject: cleanText(120).optional(),
    questions: z
      .array(
        z
          .object({
            prompt: cleanText(5000),
            options: z.array(cleanText(1000)).length(4),
            correctOptionIndex: z.number().int().min(0).max(3),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .transform((value) => ({ ...value, subject: value.subject ?? null }));
const portalBuilderExamSchema = z
  .object({
    title: cleanText(160),
    className: cleanText(100),
    questions: z
      .array(
        z
          .object({
            q: cleanText(5000),
            options: z.array(cleanText(1000)).length(4),
            answer: z.number().int().min(0).max(3),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .transform((value) => ({
    title: value.title,
    className: value.className,
    subject: null,
    questions: value.questions.map((question) => ({
      prompt: question.q,
      options: question.options,
      correctOptionIndex: question.answer,
    })),
  }));
export const createExamSchema = z.union([
  normalizedExamSchema,
  portalBuilderExamSchema,
]);
export const cbtExamUpdateSchema = createExamSchema;
export const examListQuerySchema = z
  .object({
    status: z
      .enum(["draft", "scheduled", "open", "closed", "published"])
      .optional(),
  })
  .strict();
export const answerSchema = z
  .object({ questionId: z.uuid(), optionId: z.uuid() })
  .strict();
export const publishExamSchema = z
  .object({
    startsAt: z.iso.datetime().nullable().optional(),
    endsAt: z.iso.datetime().nullable().optional(),
  })
  .strict()
  .refine((v) => (v.startsAt == null) === (v.endsAt == null), {
    message: "Both schedule boundaries must be set together.",
  })
  .refine(
    (v) => !v.startsAt || Date.parse(v.endsAt!) > Date.parse(v.startsAt),
    { message: "End time must be after start time." },
  );
export const uuidParamSchema = z.uuid();
