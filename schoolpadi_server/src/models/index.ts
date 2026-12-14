import { DataTypes, Model, ModelStatic, Sequelize } from 'sequelize';

type Field = 'uuid' | 'text' | 'short' | 'short20' | 'short40' | 'short80' | 'email' | 'long' | 'date' | 'time' | 'timestamp' | 'bool' | 'json' | 'money' | 'score' | 'small' | 'integer' | 'enum';
type Spec = { name: string; fields: Record<string, Field>; enums?: Record<string, string[]>; sensitive?: string[] };

const specs: Spec[] = [
  { name: 'School', fields: { name: 'short', code: 'short', email: 'short', phone: 'short', address: 'text', status: 'enum', timezone: 'short', currency: 'short' }, enums: { status: ['active','suspended'] } },
  { name: 'User', fields: { email: 'short', full_name: 'short', password_hash: 'text', status: 'enum', must_change_password: 'bool', temporary_password_expires_at: 'timestamp', last_login_at: 'timestamp' }, enums: { status: ['invited','active','locked','disabled'] }, sensitive: ['password_hash'] },
  { name: 'SchoolRegistrationDetail', fields: { school_id: 'uuid', contact_name: 'short', school_level: 'short20', approximate_students: 'short80', referral_source: 'short40', message: 'text' } },
  { name: 'RegistrationEmailOutbox', fields: { school_id: 'uuid', user_id: 'uuid', email_type: 'short40', recipient: 'email', encrypted_payload: 'text', status: 'short20', attempts: 'integer', next_attempt_at: 'timestamp', last_error_code: 'short80', sent_at: 'timestamp' }, sensitive: ['encrypted_payload'] },
  { name: 'StudentActivationToken', fields: { school_id: 'uuid', student_id: 'uuid', user_id: 'uuid', token_hash: 'short', expires_at: 'timestamp', used_at: 'timestamp' }, sensitive: ['token_hash'] },
  { name: 'StaffActivationToken', fields: { school_id: 'uuid', staff_id: 'uuid', user_id: 'uuid', token_hash: 'short', expires_at: 'timestamp', used_at: 'timestamp' }, sensitive: ['token_hash'] },
  { name: 'SchoolMembership', fields: { school_id: 'uuid', user_id: 'uuid', status: 'enum', school_code_login: 'bool' }, enums: { status: ['invited','active','disabled'] } },
  { name: 'Role', fields: { school_id: 'uuid', name: 'short' } },
  { name: 'MembershipRole', fields: { school_id: 'uuid', school_membership_id: 'uuid', role_id: 'uuid' } },
  { name: 'Student', fields: { school_id: 'uuid', user_id: 'uuid', admission_number: 'short', first_name: 'short', last_name: 'short', gender: 'short', date_of_birth: 'date', status: 'enum' }, enums: { status: ['active','inactive','graduated','withdrawn'] } },
  { name: 'Guardian', fields: { school_id: 'uuid', full_name: 'short', email: 'short', phone: 'short' } },
  { name: 'StudentGuardian', fields: { school_id: 'uuid', student_id: 'uuid', guardian_id: 'uuid', relationship: 'short', is_primary: 'bool' } },
  { name: 'Staff', fields: { school_id: 'uuid', user_id: 'uuid', full_name: 'short', email: 'short', phone: 'short', status: 'enum' }, enums: { status: ['active','inactive'] } },
  { name: 'AcademicYear', fields: { school_id: 'uuid', name: 'short', starts_on: 'date', ends_on: 'date', status: 'enum' }, enums: { status: ['planned','active','closed'] } },
  { name: 'Term', fields: { school_id: 'uuid', academic_year_id: 'uuid', name: 'short', sequence: 'small', starts_on: 'date', ends_on: 'date', status: 'enum' }, enums: { status: ['planned','active','closed'] } },
  { name: 'Class', fields: { school_id: 'uuid', name: 'short', active: 'bool' } },
  { name: 'Enrollment', fields: { school_id: 'uuid', student_id: 'uuid', class_id: 'uuid', academic_year_id: 'uuid', status: 'enum', enrolled_on: 'date', left_on: 'date' }, enums: { status: ['active','completed','withdrawn'] } },
  { name: 'Subject', fields: { school_id: 'uuid', name: 'short', active: 'bool' } },
  { name: 'ClassSubject', fields: { school_id: 'uuid', class_id: 'uuid', subject_id: 'uuid', academic_year_id: 'uuid' } },
  { name: 'ClassTeacher', fields: { school_id: 'uuid', staff_id: 'uuid', class_id: 'uuid', class_subject_id: 'uuid', academic_year_id: 'uuid', is_primary: 'bool' } },
  { name: 'Assessment', fields: { school_id: 'uuid', term_id: 'uuid', class_subject_id: 'uuid', name: 'short', component: 'enum', maximum_score: 'score', held_on: 'date', status: 'enum' }, enums: { component: ['ca','exam','other'], status: ['draft','final','published'] } },
  { name: 'Result', fields: { school_id: 'uuid', assessment_id: 'uuid', student_id: 'uuid', score: 'score', grade: 'short', status: 'enum', published_at: 'timestamp', published_by_membership_id: 'uuid' }, enums: { status: ['draft','final','published'] } },
  { name: 'Exam', fields: { school_id: 'uuid', class_subject_id: 'uuid', term_id: 'uuid', title: 'short', duration_minutes: 'small', status: 'enum', starts_at: 'timestamp', ends_at: 'timestamp' }, enums: { status: ['draft','scheduled','open','closed','published'] } },
  { name: 'Question', fields: { school_id: 'uuid', exam_id: 'uuid', position: 'small', prompt: 'text', points: 'score' } },
  { name: 'QuestionOption', fields: { school_id: 'uuid', question_id: 'uuid', position: 'small', label: 'text', is_correct: 'bool' }, sensitive: ['is_correct'] },
  { name: 'ExamAttempt', fields: { school_id: 'uuid', exam_id: 'uuid', student_id: 'uuid', started_at: 'timestamp', deadline_at: 'timestamp', submitted_at: 'timestamp', status: 'enum', score: 'score', grade: 'short', published_at: 'timestamp' }, enums: { status: ['in_progress','submitted','scored','void'] } },
  { name: 'Answer', fields: { school_id: 'uuid', exam_id: 'uuid', exam_attempt_id: 'uuid', question_id: 'uuid', selected_option_id: 'uuid', awarded_score: 'score' } },
  { name: 'AttendanceSession', fields: { school_id: 'uuid', class_id: 'uuid', academic_year_id: 'uuid', term_id: 'uuid', held_on: 'date', taken_by_membership_id: 'uuid', status: 'enum' }, enums: { status: ['open','submitted'] } },
  { name: 'AttendanceRecord', fields: { school_id: 'uuid', attendance_session_id: 'uuid', student_id: 'uuid', status: 'enum' }, enums: { status: ['present','absent','late','excused'] } },
  { name: 'FeeItem', fields: { school_id: 'uuid', academic_year_id: 'uuid', term_id: 'uuid', name: 'short', amount: 'money', currency: 'short', active: 'bool' } },
  { name: 'Invoice', fields: { school_id: 'uuid', student_id: 'uuid', academic_year_id: 'uuid', term_id: 'uuid', invoice_number: 'short', status: 'enum', issued_at: 'timestamp', due_on: 'date', currency: 'short' }, enums: { status: ['issued','part_paid','paid','void'] } },
  { name: 'InvoiceLine', fields: { school_id: 'uuid', invoice_id: 'uuid', fee_item_id: 'uuid', description: 'short', amount: 'money' } },
  { name: 'Payment', fields: { school_id: 'uuid', student_id: 'uuid', amount: 'money', currency: 'short', method: 'short', status: 'enum', provider_reference: 'short', paid_at: 'timestamp' }, enums: { status: ['pending','confirmed','failed','refunded'] } },
  { name: 'PaymentAllocation', fields: { school_id: 'uuid', payment_id: 'uuid', invoice_id: 'uuid', amount: 'money' } },
  { name: 'TimetableEntry', fields: { school_id: 'uuid', class_id: 'uuid', class_subject_id: 'uuid', staff_id: 'uuid', academic_year_id: 'uuid', term_id: 'uuid', weekday: 'small', starts_at: 'time', ends_at: 'time', label: 'short' } },
  { name: 'AuthSession', fields: { school_id: 'uuid', user_id: 'uuid', membership_id: 'uuid', portal_type: 'enum', expires_at: 'timestamp', last_seen_at: 'timestamp', revoked_at: 'timestamp', revoke_reason: 'short' }, enums: { portal_type: ['admin','student'] } },
  { name: 'AuthRefreshToken', fields: { school_id: 'uuid', auth_session_id: 'uuid', token_hash: 'short', expires_at: 'timestamp', consumed_at: 'timestamp', replaced_by_id: 'uuid', revoked_at: 'timestamp' }, sensitive: ['token_hash'] },
];
const nullableFields: Record<string, string[]> = {
  User: ['email','full_name','last_login_at','temporary_password_expires_at'], SchoolRegistrationDetail: ['school_level','approximate_students','referral_source','message'], RegistrationEmailOutbox: ['encrypted_payload','last_error_code','sent_at'], StudentActivationToken: ['used_at'], Student: ['user_id','gender','date_of_birth'], Guardian: ['full_name','email','phone'],
  Staff: ['user_id','email','phone'], ClassTeacher: ['class_subject_id'], Assessment: ['held_on'],
  Result: ['score','grade','published_at','published_by_membership_id'], Exam: ['starts_at','ends_at'],
  ExamAttempt: ['submitted_at','score','grade','published_at'], Answer: ['selected_option_id','awarded_score'],
  FeeItem: ['term_id'], Invoice: ['term_id','due_on'], InvoiceLine: ['fee_item_id'],
  Payment: ['method','provider_reference','paid_at'], TimetableEntry: ['class_subject_id','staff_id','term_id'],
  AuthSession: ['last_seen_at','revoked_at','revoke_reason'], AuthRefreshToken: ['consumed_at','replaced_by_id','revoked_at'],
};

const fieldType = (sequelize: Sequelize, spec: Spec, field: string, kind: Field) => {
  if (kind === 'enum') return DataTypes.ENUM(...(spec.enums?.[field] ?? []));
  const types: Record<Exclude<Field, 'enum'>, unknown> = {
    uuid: DataTypes.UUID, text: DataTypes.TEXT, short: DataTypes.STRING(200), short20: DataTypes.STRING(20), short40: DataTypes.STRING(40), short80: DataTypes.STRING(80), email: DataTypes.STRING(320), long: DataTypes.STRING(255),
    date: DataTypes.DATEONLY, time: DataTypes.TIME, timestamp: DataTypes.DATE, bool: DataTypes.BOOLEAN,
    json: DataTypes.JSONB, money: DataTypes.DECIMAL(12, 2), score: DataTypes.DECIMAL(7, 2), small: DataTypes.SMALLINT, integer: DataTypes.INTEGER,
  };
  void sequelize;
  return types[kind];
};

export function initializeModels(sequelize: Sequelize): Record<string, ModelStatic<Model>> {
  const models: Record<string, ModelStatic<Model>> = {};
  for (const spec of specs) {
    const attributes: Record<string, object> = {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      ...Object.fromEntries(Object.entries(spec.fields).map(([field, kind]) => [field, {
        type: fieldType(sequelize, spec, field, kind),
        allowNull: nullableFields[spec.name]?.includes(field) ?? false,
      }])) ,
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    };
    const tableNames: Record<string, string> = { Class: 'classes', Staff: 'staff', School: 'schools', User: 'users', RegistrationEmailOutbox: 'registration_email_outbox' };
    models[spec.name] = sequelize.define(spec.name, attributes as never, {
      tableName: tableNames[spec.name] ?? `${spec.name.replace(/[A-Z]/g, (m, i) => i ? `_${m.toLowerCase()}` : m.toLowerCase())}s`,
      underscored: true, timestamps: true, defaultScope: { attributes: { exclude: spec.sensitive ?? [] } },
    }) as unknown as ModelStatic<Model>;
    if (spec.sensitive?.length) {
      models[spec.name]!.prototype.toJSON = function safeToJSON() {
        const values = this.get({ plain: true }) as Record<string, unknown>;
        for (const key of spec.sensitive ?? []) delete values[key];
        return values;
      };
    }
  }
  const relations: Array<[string,string,string,string]> = [
    ['School','Role','id','school_id'],['School','MembershipRole','id','school_id'],['School','Guardian','id','school_id'],['School','StudentGuardian','id','school_id'],['School','SchoolRegistrationDetail','id','school_id'],['School','RegistrationEmailOutbox','id','school_id'],['School','StudentActivationToken','id','school_id'],['School','StaffActivationToken','id','school_id'],
    ['School','Term','id','school_id'],['School','Enrollment','id','school_id'],['School','ClassSubject','id','school_id'],['School','ClassTeacher','id','school_id'],
    ['School','Assessment','id','school_id'],['School','Result','id','school_id'],['School','Exam','id','school_id'],['School','Question','id','school_id'],
    ['School','QuestionOption','id','school_id'],['School','ExamAttempt','id','school_id'],['School','Answer','id','school_id'],
    ['School','AttendanceSession','id','school_id'],['School','AttendanceRecord','id','school_id'],['School','Invoice','id','school_id'],
    ['School','InvoiceLine','id','school_id'],['School','Payment','id','school_id'],['School','PaymentAllocation','id','school_id'],['School','TimetableEntry','id','school_id'],['School','AuthSession','id','school_id'],['School','AuthRefreshToken','id','school_id'],
    ['School','SchoolMembership','id','school_id'],['User','SchoolMembership','id','user_id'],['User','RegistrationEmailOutbox','id','user_id'],['User','StudentActivationToken','id','user_id'],['Student','StudentActivationToken','id','student_id'],['User','StaffActivationToken','id','user_id'],['Staff','StaffActivationToken','id','staff_id'],['SchoolMembership','MembershipRole','id','school_membership_id'],['Role','MembershipRole','id','role_id'],['User','AuthSession','id','user_id'],['SchoolMembership','AuthSession','id','membership_id'],['AuthSession','AuthRefreshToken','id','auth_session_id'],['AuthRefreshToken','AuthRefreshToken','id','replaced_by_id'],
    ['School','Student','id','school_id'],['User','Student','id','user_id'],['School','Staff','id','school_id'],['User','Staff','id','user_id'],['Student','StudentGuardian','id','student_id'],['Guardian','StudentGuardian','id','guardian_id'],
    ['School','AcademicYear','id','school_id'],['AcademicYear','Term','id','academic_year_id'],['School','Class','id','school_id'],['School','Subject','id','school_id'],['Student','Enrollment','id','student_id'],['Class','Enrollment','id','class_id'],['AcademicYear','Enrollment','id','academic_year_id'],['Class','ClassSubject','id','class_id'],['Subject','ClassSubject','id','subject_id'],['ClassSubject','ClassTeacher','id','class_subject_id'],['Staff','ClassTeacher','id','staff_id'],
    ['ClassSubject','Assessment','id','class_subject_id'],['Term','Assessment','id','term_id'],['Assessment','Result','id','assessment_id'],['Student','Result','id','student_id'],['ClassSubject','Exam','id','class_subject_id'],['Term','Exam','id','term_id'],['Exam','Question','id','exam_id'],['Question','QuestionOption','id','question_id'],['Exam','ExamAttempt','id','exam_id'],['Student','ExamAttempt','id','student_id'],['ExamAttempt','Answer','id','exam_attempt_id'],['Exam','Answer','id','exam_id'],['Question','Answer','id','question_id'],['QuestionOption','Answer','id','selected_option_id'],
    ['Class','AttendanceSession','id','class_id'],['AttendanceSession','AttendanceRecord','id','attendance_session_id'],['Student','AttendanceRecord','id','student_id'],['School','FeeItem','id','school_id'],['Student','Invoice','id','student_id'],['Invoice','InvoiceLine','id','invoice_id'],['FeeItem','InvoiceLine','id','fee_item_id'],['Student','Payment','id','student_id'],['Payment','PaymentAllocation','id','payment_id'],['Invoice','PaymentAllocation','id','invoice_id'],['Class','TimetableEntry','id','class_id'],['ClassSubject','TimetableEntry','id','class_subject_id'],['Staff','TimetableEntry','id','staff_id'],
  ];
  for (const [parent, child, sourceKey, foreignKey] of relations) {
    models[parent]!.hasMany(models[child]!, { foreignKey, sourceKey, constraints: false });
    models[child]!.belongsTo(models[parent]!, { foreignKey, targetKey: sourceKey, constraints: false });
  }
  return models;
}

export type SchoolPadiModels = ReturnType<typeof initializeModels>;
