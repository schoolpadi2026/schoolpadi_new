-- Keep staff contact identities unique within a school and prevent repeated teacher assignments.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM staff
    WHERE email IS NOT NULL AND btrim(email) <> ''
    GROUP BY school_id, lower(btrim(email)) HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add staff email constraint: resolve duplicate staff emails within each school first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM class_teachers
    WHERE class_subject_id IS NULL
    GROUP BY school_id, staff_id, class_id, academic_year_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add class teacher constraint: resolve repeated class-wide assignments first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM class_teachers
    WHERE class_subject_id IS NOT NULL
    GROUP BY school_id, staff_id, class_id, class_subject_id, academic_year_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add class-subject teacher constraint: resolve repeated assignments first.';
  END IF;
END $$;

CREATE UNIQUE INDEX staff_school_email_ci_uidx
  ON staff(school_id, lower(btrim(email)))
  WHERE email IS NOT NULL AND btrim(email) <> '';

CREATE UNIQUE INDEX class_teachers_class_wide_uidx
  ON class_teachers(school_id, staff_id, class_id, academic_year_id)
  WHERE class_subject_id IS NULL;

CREATE UNIQUE INDEX class_teachers_subject_uidx
  ON class_teachers(school_id, staff_id, class_id, class_subject_id, academic_year_id)
  WHERE class_subject_id IS NOT NULL;
