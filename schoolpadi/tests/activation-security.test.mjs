import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const rootLayout = await readFile(new URL('../app/layout.tsx', import.meta.url), 'utf8')

for (const portal of ['student', 'admin']) {
  const layout = await readFile(new URL(`../app/${portal}/activate/layout.tsx`, import.meta.url), 'utf8')
  const page = await readFile(new URL(`../app/${portal}/activate/page.tsx`, import.meta.url), 'utf8')

  test(`${portal} activation route keeps activation handling first-party and removes the fragment`, () => {
    assert.match(layout, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/)
    assert.match(layout, /referrer:\s*'no-referrer'/)
    assert.doesNotMatch(layout, /next\/script|<Script|script src/i)
    assert.doesNotMatch(page, /__schoolpadiActivationToken|localStorage|sessionStorage|document\.cookie|console\.(log|error)/)
    assert.doesNotMatch(page, /https?:\/\/|<Script|script src/i)
    assert.match(page, /new URLSearchParams\(window\.location\.hash\.slice\(1\)\)\.get\('token'\)/)
    assert.match(page, /history\.replaceState\(null,\s*'',\s*`\$\{window\.location\.pathname\}\$\{window\.location\.search\}`\)/)
    assert.ok(page.indexOf('history.replaceState') < page.indexOf('setToken('), 'fragment should be cleared before storing token in component state')
    assert.match(page, /submitting\.current \|\| saving/)
    assert.match(page, /if \(!token\)/)
  })
}

test('activation routes cannot load the external chat script through the shared root layout', () => {
  assert.doesNotMatch(rootLayout, /ExternalChatScript|apps\.abacus\.ai/)
  assert.doesNotMatch(rootLayout, /<script[^>]+src=/i)
})
