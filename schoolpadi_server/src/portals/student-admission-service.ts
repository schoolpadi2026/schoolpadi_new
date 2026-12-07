import { hashPassword } from "../auth/passwords.js";
import type { createStudentSchema, updateStudentSchema } from "./schemas.js";
import type { z } from "zod";
import { PortalRepository } from "./repository.js";

export class StudentAdmissionService {
  constructor(private readonly repository: PortalRepository) {}

  async admit(schoolId: string, input: z.infer<typeof createStudentSchema>) {
    // Hash before opening the transaction; only the hash reaches the repository.
    const passwordHash = await hashPassword(input.initialPassword);
    const { initialPassword: _initialPassword, ...profile } = input;
    void _initialPassword;
    return this.repository.createStudent(schoolId, profile, passwordHash);
  }

  update(
    schoolId: string,
    studentId: string,
    input: z.infer<typeof updateStudentSchema>,
  ) {
    return this.repository.updateStudent(schoolId, studentId, input);
  }
}
