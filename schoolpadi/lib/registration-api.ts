import { apiRequest } from './schoolpadi-auth-api'

export interface SchoolRegistrationInput {
  school: string
  contact: string
  email: string
  phone: string
  level: string
  students: string
  source: string
  message: string
}

export interface SchoolRegistrationResult {
  emailStatus: 'sent' | 'pending'
}

export function registerSchool(input: SchoolRegistrationInput): Promise<SchoolRegistrationResult> {
  return apiRequest('/registration/schools', {
    method: 'POST',
    body: JSON.stringify({
      ...input,
      level: input.level || null,
      students: input.students || null,
      source: input.source || null,
      message: input.message || null,
    }),
  }, { authenticated: false, retryOnUnauthorized: false })
}
