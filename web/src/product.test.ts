import { describe, expect, it } from 'vitest'
import { en } from './i18n/en'
import { manifest } from './pwa/manifest'
import { PRODUCT_NAME } from './product'

describe('the product name', () => {
  it('is WhatsNext, written exactly so', () => {
    expect(PRODUCT_NAME).toBe('WhatsNext')
  })

  it('reaches the dictionary and the manifest', () => {
    expect(en.appName).toBe(PRODUCT_NAME)
    expect(manifest.name).toBe('WhatsNext')
    expect(manifest.short_name).toBe('WhatsNext')
  })

  it('opens the onboarding with the question alone, with no introduction', () => {
    expect(en.onboardingExams.title).toBe('Which exams are coming up?')
  })

  it('shows in the reminder instructions, and the character does not', () => {
    const text = JSON.stringify(en.notifications)
    expect(text).toContain('WhatsNext')
    expect(text).not.toContain('Archi')
  })
})
