export type FeeStatus = 'not_invoiced' | 'paid' | 'part_paid' | 'due';

function decimalParts(value: number | string): { sign: number; integer: string; fraction: string } {
  const text = String(value).trim();
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new TypeError('Fee totals must be finite decimal values.');
  return { sign: match[1] === '-' ? -1 : 1, integer: match[2]!.replace(/^0+(?=\d)/, ''), fraction: (match[3] ?? '').replace(/0+$/, '') };
}

function compareDecimal(left: number | string, right: number | string): number {
  const a = decimalParts(left); const b = decimalParts(right);
  if (a.sign !== b.sign) return a.sign > b.sign ? 1 : -1;
  const integerCompare = a.integer.length === b.integer.length ? (a.integer === b.integer ? 0 : a.integer > b.integer ? 1 : -1) : Math.sign(a.integer.length - b.integer.length);
  const scale = Math.max(a.fraction.length, b.fraction.length);
  const fractionA = a.fraction.padEnd(scale, '0'); const fractionB = b.fraction.padEnd(scale, '0');
  const magnitude = integerCompare || (fractionA === fractionB ? 0 : fractionA > fractionB ? 1 : -1);
  return a.sign * Math.sign(magnitude);
}

export function studentFeeStatus(invoiceCount: number, invoiced: number | string, allocatedConfirmed: number | string): FeeStatus {
  if (invoiceCount <= 0) return 'not_invoiced';
  if (compareDecimal(allocatedConfirmed, invoiced) >= 0) return 'paid';
  if (compareDecimal(allocatedConfirmed, '0') > 0) return 'part_paid';
  return 'due';
}

export type AttendanceMark = 'present' | 'absent' | 'late' | 'excused';
export function attendanceRate(marks: AttendanceMark[]): number {
  const eligible = marks.filter((mark) => mark !== 'excused');
  if (!eligible.length) return 0;
  const attended = eligible.filter((mark) => mark === 'present' || mark === 'late').length;
  return Math.round((attended / eligible.length) * 1000) / 10;
}

export interface PublishedAssessmentRow extends Record<string, unknown> {
  subject: string;
  component: 'ca' | 'exam' | 'other';
  assessment: string;
  maximum_score: string | number;
  score: string | number | null;
  grade: string | null;
}

export function groupPublishedResults(rows: PublishedAssessmentRow[]) {
  const groups = new Map<string, PublishedAssessmentRow[]>();
  for (const row of rows) groups.set(row.subject, [...(groups.get(row.subject) ?? []), row]);
  return [...groups.entries()].map(([subject, assessments]) => {
    const caRows = assessments.filter((row) => row.component === 'ca');
    const examRows = assessments.filter((row) => row.component === 'exam');
    const sum = (items: PublishedAssessmentRow[]) => items.length && items.every((item) => item.score !== null)
      ? items.reduce((total, item) => total + Number(item.score), 0)
      : null;
    const grades = [...new Set(assessments.map((row) => row.grade).filter((grade): grade is string => grade !== null))];
    const hasUngraded = assessments.some((row) => row.grade === null);
    const ca = sum(caRows);
    const exam = sum(examRows);
    return {
      subject,
      ca,
      exam,
      // A total is only meaningful when both displayed components have scores.
      total: ca === null || exam === null ? null : ca + exam,
      grade: !hasUngraded && assessments.every((row) => row.score !== null) && grades.length === 1 ? grades[0] : null,
      assessments,
    };
  });
}
