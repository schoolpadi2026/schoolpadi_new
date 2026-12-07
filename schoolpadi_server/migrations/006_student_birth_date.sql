-- Keep existing profiles migratable; admission APIs require DOB for all new records.
ALTER TABLE students ADD COLUMN date_of_birth date;
