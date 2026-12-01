import { screen } from '@testing-library/react'
import { describe, it } from 'vitest'
import { createFakeAuth } from '../test/fakeAuth'
import { expectNoAxeViolations } from '../test/axe'
import { renderRoute } from '../test/renderRoute'
import { ARCHIE_SECTIONS } from './archieText'
import { devText, SECTIONS } from './devText'

const ALL_SECTIONS = [...SECTIONS, ...ARCHIE_SECTIONS]

// axe on the whole page takes more than 10s in jsdom, so each section is checked on its own, as a fragment
// (the page's landmarks and h1 are those of the shell, checked in the browser by the shots tool). The page
// is not in the shots build, so this is its only axe check.
describe('the components page: axe', { timeout: 20_000 }, () => {
  it.each(ALL_SECTIONS.map((section) => [section.id, section.title] as const))('section %s has no violations', async (_id, title) => {
    renderRoute('/dev/components', { auth: createFakeAuth(null) })
    await screen.findByRole('heading', { level: 1, name: devText.page.title }, { timeout: 4000 })

    await expectNoAxeViolations(screen.getByRole('region', { name: title }), { fragment: true })
  })
})
