-- Enforce a single active attempt for a student and examination under concurrent starts.
CREATE UNIQUE INDEX exam_attempts_one_active_per_student
  ON exam_attempts (school_id, exam_id, student_id)
  WHERE status = 'in_progress';

-- Scheduling boundaries are either both configured or both absent (immediate availability).
ALTER TABLE exams
  ADD CONSTRAINT exams_schedule_boundaries_pair_check
  CHECK ((starts_at IS NULL) = (ends_at IS NULL));
