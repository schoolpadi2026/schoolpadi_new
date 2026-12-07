import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test, { afterEach } from 'node:test'
import ts from 'typescript'

const authSource = await readFile(new URL('../lib/schoolpadi-auth-api.ts', import.meta.url), 'utf8')
const authCompiled = ts.transpile(authSource, { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 })
const authUrl = `data:text/javascript;base64,${Buffer.from(authCompiled).toString('base64')}`
const registrationSource = (await readFile(new URL('../lib/registration-api.ts', import.meta.url), 'utf8'))
  .replace("from './schoolpadi-auth-api'", `from '${authUrl}'`)
const registrationCompiled = ts.transpile(registrationSource, { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 })
const registration = await import(`data:text/javascript;base64,${Buffer.from(registrationCompiled).toString('base64')}`)

const originalFetch = globalThis.fetch
const originalApiUrl = process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL
afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL
  else process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = originalApiUrl
})

test('school registration posts existing enquiry fields to the public registration API without auth', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'http://localhost:4000/api/v1'
  let observedUrl = ''
  let observedInit
  globalThis.fetch = async (input, init) => {
    observedUrl = String(input)
    observedInit = init
    return new Response(JSON.stringify({ data: { emailStatus: 'sent' } }), { status: 201, headers: { 'content-type': 'application/json' } })
  }

  const result = await registration.registerSchool({
    school: 'Bright School', contact: 'School Owner', email: 'owner@example.test', phone: '+2348012345678',
    level: '', students: '250', source: '', message: '',
  })
  assert.equal(result.emailStatus, 'sent')
  assert.equal(observedUrl, 'http://localhost:4000/api/v1/registration/schools')
  assert.equal(observedInit?.method, 'POST')
  assert.equal(observedInit?.headers?.get('Authorization'), null)
  assert.deepEqual(JSON.parse(String(observedInit?.body)), {
    school: 'Bright School', contact: 'School Owner', email: 'owner@example.test', phone: '+2348012345678',
    level: null, students: '250', source: null, message: null,
  })
})
