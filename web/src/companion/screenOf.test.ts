import { describe, expect, it } from 'vitest'
import { hasAnchor, screenOf } from './screenOf'

describe('screenOf', () => {
  it('maps the calendar by device', () => {
    expect(screenOf('/calendar', true)).toBe('calendarDesktop')
    expect(screenOf('/calendar', false)).toBe('calendarPhone')
  })
  it('maps the exam screens', () => {
    expect(screenOf('/exams', false)).toBe('exams')
    expect(screenOf('/exams/abc', false)).toBe('exam')
    expect(screenOf('/exams/abc/', false)).toBe('exam')
  })
  it('maps progress and settings', () => {
    expect(screenOf('/progress', true)).toBe('progress')
    expect(screenOf('/settings', true)).toBe('settings')
  })
  it('returns null for everything else', () => {
    expect(screenOf('/exams/a/b', false)).toBeNull()
    expect(screenOf('/settings/delete-account', false)).toBeNull()
    expect(screenOf('/', false)).toBeNull()
  })
})

describe('hasAnchor', () => {
  it('is false only on the screen that deletes the account', () => {
    expect(hasAnchor('/settings/delete-account')).toBe(false)
    expect(hasAnchor('/settings/delete-account/')).toBe(false)
    for (const path of ['/calendar', '/exams', '/exams/abc', '/progress', '/settings', '/settings/', '/']) expect(hasAnchor(path)).toBe(true)
  })
})
