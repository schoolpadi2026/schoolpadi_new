-- Academic setup names are school-scoped and compared without case or surrounding whitespace.
-- Refuse to install if existing records need an administrator to resolve duplicates first.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM academic_years
    GROUP BY school_id, lower(btrim(name)) HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add academic-year name constraint: resolve duplicate names within each school first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM terms
    GROUP BY school_id, academic_year_id, lower(btrim(name)) HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add term name constraint: resolve duplicate names within each academic year first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM subjects
    GROUP BY school_id, lower(btrim(name)) HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add subject name constraint: resolve duplicate names within each school first.';
  END IF;
END $$;

CREATE UNIQUE INDEX academic_years_school_name_ci_uidx
  ON academic_years(school_id, lower(btrim(name)));

CREATE UNIQUE INDEX terms_school_year_name_ci_uidx
  ON terms(school_id, academic_year_id, lower(btrim(name)));

CREATE UNIQUE INDEX subjects_school_name_ci_uidx
  ON subjects(school_id, lower(btrim(name)));
