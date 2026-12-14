import assert from 'node:assert/strict';
import test from 'node:test';
import { adminSettingsSchema, assessmentScoresSchema, attendanceMarksSchema, attendanceSessionContextSchema, classSubjectAssignmentSchema, createAcademicYearSchema, createAssessmentSchema, createClassSchema, createSubjectSchema, createStaffSchema, createTermSchema, createExamSchema, createStudentSchema, staffAssignmentSchema, studentSettingsSchema, timetableEntrySchema, updateAcademicYearSchema, updateStaffSchema, updateSubjectSchema, feeItemSchema, invoiceGenerationSchema, manualPaymentSchema } from '../portals/schemas.js';

test('attendance sessions and marks accept only existing attendance statuses and valid context', () => {
  const context = { classId:'11111111-1111-4111-8111-111111111111',academicYearId:'22222222-2222-4222-8222-222222222222',termId:'33333333-3333-4333-8333-333333333333',heldOn:'2026-10-12' };
  assert.equal(attendanceSessionContextSchema.safeParse(context).success,true);
  assert.equal(attendanceSessionContextSchema.safeParse({ ...context,heldOn:'not-a-date' }).success,false);
  assert.equal(attendanceMarksSchema.safeParse({ records:[{ studentId:'44444444-4444-4444-8444-444444444444',status:'present' }] }).success,true);
  assert.equal(attendanceMarksSchema.safeParse({ records:[{ studentId:'44444444-4444-4444-8444-444444444444',status:'excused' }] }).success,true);
  assert.equal(attendanceMarksSchema.safeParse({ records:[{ studentId:'44444444-4444-4444-8444-444444444444',status:'tardy' }] }).success,false);
  assert.equal(attendanceMarksSchema.safeParse({ records:[{ studentId:'44444444-4444-4444-8444-444444444444',status:'present' },{ studentId:'44444444-4444-4444-8444-444444444444',status:'absent' }] }).success,false);
});

test('timetable entries validate weekday and strictly increasing time ranges', () => {
  const entry = { classId:'11111111-1111-4111-8111-111111111111',academicYearId:'22222222-2222-4222-8222-222222222222',termId:null,classSubjectId:null,staffId:null,weekday:1,startsAt:'09:00',endsAt:'10:00',label:'Lesson' };
  assert.equal(timetableEntrySchema.safeParse(entry).success,true);
  assert.equal(timetableEntrySchema.safeParse({ ...entry,weekday:6 }).success,false);
  assert.equal(timetableEntrySchema.safeParse({ ...entry,startsAt:'10:00',endsAt:'09:00' }).success,false);
  assert.equal(timetableEntrySchema.safeParse({ ...entry,startsAt:'9am' }).success,false);
});

test('result assessments and scores validate scope fields, finite boundaries and zero values', () => {
  const context = { academicYearId:'11111111-1111-4111-8111-111111111111',termId:'22222222-2222-4222-8222-222222222222',classId:'33333333-3333-4333-8333-333333333333',classSubjectId:'44444444-4444-4444-8444-444444444444' };
  assert.equal(createAssessmentSchema.safeParse({ ...context,name:'Quiz 1',component:'ca',maximumScore:20,heldOn:null }).success,true);
  assert.equal(createAssessmentSchema.safeParse({ ...context,name:'Quiz 1',component:'ca',maximumScore:0 }).success,false);
  assert.equal(createAssessmentSchema.safeParse({ ...context,name:'Quiz 1',component:'ca',maximumScore:20,schoolId:'other' }).success,false);
  assert.equal(assessmentScoresSchema.safeParse({ scores:[{ studentId:'55555555-5555-4555-8555-555555555555',score:0 }] }).success,true);
  assert.equal(assessmentScoresSchema.safeParse({ scores:[{ studentId:'55555555-5555-4555-8555-555555555555',score:-1 }] }).success,false);
  assert.equal(assessmentScoresSchema.safeParse({ scores:[{ studentId:'55555555-5555-4555-8555-555555555555',score:10 },{ studentId:'55555555-5555-4555-8555-555555555555',score:11 }] }).success,false);
});

test('admin settings accept only the fields displayed in school settings', () => {
  const profile = { name:'School',email:'admin@school.test',phone:'08000000000',address:'Main Street' };
  assert.equal(adminSettingsSchema.safeParse(profile).success,true);
  assert.equal(adminSettingsSchema.safeParse({ ...profile,academicYearId:'11111111-1111-4111-8111-111111111111',termId:'22222222-2222-4222-8222-222222222222' }).success,true);
  assert.equal(adminSettingsSchema.safeParse({ ...profile,academicYearId:'11111111-1111-4111-8111-111111111111' }).success,false);
  assert.equal(adminSettingsSchema.safeParse({ ...profile,academicYearId:'not-a-uuid',termId:'22222222-2222-4222-8222-222222222222',schoolId:'other' }).success,false);
});

test('class creation accepts a trimmed bounded name and rejects extra identity fields', () => {
  assert.deepEqual(createClassSchema.parse({ name:'  JSS 1A  ' }), { name:'JSS 1A' });
  assert.equal(createClassSchema.safeParse({ name:'   ' }).success,false);
  assert.equal(createClassSchema.safeParse({ name:'A'.repeat(101) }).success,false);
  assert.equal(createClassSchema.safeParse({ name:'JSS 1A',schoolId:'other' }).success,false);
});

test('academic years and terms validate required dates, ranges, sequence and status', () => {
  assert.equal(createAcademicYearSchema.safeParse({ name:'2026/2027',startsOn:'2026-08-01',endsOn:'2027-07-31' }).success,true);
  assert.equal(createAcademicYearSchema.safeParse({ name:'2026/2027',startsOn:'2027-08-01',endsOn:'2027-07-31' }).success,false);
  assert.equal(updateAcademicYearSchema.safeParse({ name:'2026/2027',startsOn:'2026-08-01',endsOn:'2027-07-31',status:'closed' }).success,true);
  assert.equal(updateAcademicYearSchema.safeParse({ name:'2026/2027',startsOn:'2026-08-01',endsOn:'2027-07-31',status:'archived' }).success,false);
  assert.equal(createTermSchema.safeParse({ name:'First Term',sequence:1,startsOn:'2026-09-01',endsOn:'2026-12-15' }).success,true);
  assert.equal(createTermSchema.safeParse({ name:'First Term',sequence:0,startsOn:'2026-09-01',endsOn:'2026-12-15' }).success,false);
  assert.equal(createTermSchema.safeParse({ name:'First Term',sequence:1,startsOn:'2026-12-15',endsOn:'2026-09-01' }).success,false);
  assert.equal(createTermSchema.safeParse({ name:'First Term',sequence:1,startsOn:'2026-09-01',endsOn:'2026-12-15',schoolId:'other' }).success,false);
});

test('school subjects and class-subject assignment accept only supported fields', () => {
  assert.equal(createSubjectSchema.safeParse({ name:'Mathematics' }).success,true);
  assert.equal(createSubjectSchema.safeParse({ name:'Mathematics',schoolId:'other' }).success,false);
  assert.equal(updateSubjectSchema.safeParse({ name:'Mathematics',active:false }).success,true);
  assert.equal(updateSubjectSchema.safeParse({ name:'Mathematics',active:'false' }).success,false);
  assert.equal(classSubjectAssignmentSchema.safeParse({ subjectId:'11111111-1111-4111-8111-111111111111',academicYearId:'22222222-2222-4222-8222-222222222222' }).success,true);
  assert.equal(classSubjectAssignmentSchema.safeParse({ subjectId:'11111111-1111-4111-8111-111111111111',academicYearId:'22222222-2222-4222-8222-222222222222',schoolId:'other' }).success,false);
});

test('staff profiles validate optional contacts and supported staff statuses without identity fields', () => {
  assert.deepEqual(createStaffSchema.parse({ fullName:'  Ada Teacher ',email:' ada@example.test ',phone:' 08000000000 '}), { fullName:'Ada Teacher',email:'ada@example.test',phone:'08000000000' });
  assert.deepEqual(createStaffSchema.parse({ fullName:'Ada Teacher',email:'',phone:'' }), { fullName:'Ada Teacher',email:null,phone:null });
  assert.equal(createStaffSchema.safeParse({ fullName:'Ada Teacher',email:'invalid',phone:null }).success,false);
  assert.equal(createStaffSchema.safeParse({ fullName:'Ada Teacher',email:null,phone:null,schoolId:'forged',userId:'forged' }).success,false);
  assert.equal(updateStaffSchema.safeParse({ fullName:'Ada Teacher',email:null,phone:null,status:'inactive' }).success,true);
  assert.equal(updateStaffSchema.safeParse({ fullName:'Ada Teacher',email:null,phone:null,status:'admin' }).success,false);
});

test('teacher assignment permits class-wide or assigned class-subject scope and rejects extra authority fields', () => {
  const classWide = staffAssignmentSchema.parse({ classId:'11111111-1111-4111-8111-111111111111',academicYearId:'22222222-2222-4222-8222-222222222222' });
  assert.equal(classWide.classSubjectId,null);
  assert.equal(staffAssignmentSchema.safeParse({ classId:'11111111-1111-4111-8111-111111111111',academicYearId:'22222222-2222-4222-8222-222222222222',classSubjectId:'33333333-3333-4333-8333-333333333333' }).success,true);
  assert.equal(staffAssignmentSchema.safeParse({ classId:'11111111-1111-4111-8111-111111111111',academicYearId:'22222222-2222-4222-8222-222222222222',schoolId:'forged' }).success,false);
});

test('student settings do not allow class or student identity changes', () => {
  assert.equal(studentSettingsSchema.safeParse({fullName:'Student One',parentEmail:null,parentPhone:null}).success,true);
  assert.equal(studentSettingsSchema.safeParse({fullName:'Student One',parentEmail:null,parentPhone:null,studentId:'other',classId:'other'}).success,false);
});

test('student admission requires a valid guardian email for the activation message and never accepts an admin password', () => {
  const value = {
    admissionNumber:'ADM-1',firstName:'Ada',lastName:'Student',gender:null,dateOfBirth:'2015-04-03',
    guardian:{fullName:'Parent Student',relationship:'Parent',email:'parent@example.test',phone:null},
    enrollment:{classId:'11111111-1111-4111-8111-111111111111',academicYearId:'22222222-2222-4222-8222-222222222222',enrolledOn:'2026-08-15'},
  };
  assert.equal(createStudentSchema.safeParse(value).success,true);
  assert.equal(createStudentSchema.safeParse({...value,guardian:{...value.guardian,email:null}}).success,false);
  assert.equal(createStudentSchema.safeParse({...value,guardian:{...value.guardian,email:'invalid'}}).success,false);
  assert.equal(createStudentSchema.safeParse({...value,initialPassword:'AdminEnteredPassword123'}).success,false);
});

test('exam builder requires four options and a valid correct option index', () => {
  const base={title:'Science Test',className:'JSS 2A',subject:'Basic Science',questions:[{prompt:'Question?',options:['A','B','C','D'],correctOptionIndex:1}]};
  assert.equal(createExamSchema.safeParse(base).success,true);
  assert.equal(createExamSchema.safeParse({...base,questions:[{...base.questions[0]!,options:['A','B'],correctOptionIndex:1}]}).success,false);
  assert.equal(createExamSchema.safeParse({...base,questions:[{...base.questions[0]!,correctOptionIndex:4}]}).success,false);
  const frontend = createExamSchema.parse({ title:'Mathematics — First Term', className:'JSS 2A', questions:[{ q:'Question?', options:['A','B','C','D'], answer:2 }] });
  assert.equal(frontend.questions[0]?.prompt,'Question?');
  assert.equal(frontend.questions[0]?.correctOptionIndex,2);
});

test('fee workflows validate precise decimal amounts, period scope and unique billing targets', () => {
  const year='11111111-1111-4111-8111-111111111111', term='22222222-2222-4222-8222-222222222222', klass='33333333-3333-4333-8333-333333333333', fee='44444444-4444-4444-8444-444444444444', student='55555555-5555-4555-8555-555555555555';
  assert.equal(feeItemSchema.safeParse({academicYearId:year,termId:term,name:'Tuition',amount:'12500.50',currency:'NGN'}).success,true);
  assert.equal(feeItemSchema.safeParse({academicYearId:year,termId:term,name:'Tuition',amount:'-1',currency:'NGN'}).success,false);
  const invoice={academicYearId:year,termId:term,classId:klass,studentIds:[],feeItemIds:[fee],dueOn:'2026-12-01'};
  assert.equal(invoiceGenerationSchema.safeParse(invoice).success,true);
  assert.equal(invoiceGenerationSchema.safeParse({...invoice,studentIds:[student]}).success,false);
  assert.equal(invoiceGenerationSchema.safeParse({...invoice,classId:null,studentIds:[student,student]}).success,false);
  assert.equal(manualPaymentSchema.safeParse({amount:'0.00',method:'Cash',providerReference:null}).success,false);
  assert.equal(manualPaymentSchema.safeParse({amount:'25.50',method:'Bank transfer',providerReference:null}).success,true);
  assert.equal(manualPaymentSchema.safeParse({amount:'1.001',method:'Cash',providerReference:null}).success,false);
});
