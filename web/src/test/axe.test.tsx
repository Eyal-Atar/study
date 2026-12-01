import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { expectNoAxeViolations } from './axe'

describe('expectNoAxeViolations', () => {
  it('fails on an image without alt text and names the rule', async () => {
    render(
      <main>
        <h1>t</h1>
        <img src="a.png" />
      </main>,
    )

    await expect(expectNoAxeViolations()).rejects.toThrow(/image-alt/)
  })

  it('passes on a page with a main, an h1 and text', async () => {
    render(
      <main>
        <h1>t</h1>
        <p>x</p>
      </main>,
    )

    await expectNoAxeViolations()
  })

  it('text outside a landmark fails the page rules, and passes as a fragment', async () => {
    render(<p>ok</p>)

    await expect(expectNoAxeViolations()).rejects.toThrow(/region/)
    await expectNoAxeViolations(document.body, { fragment: true })
  })
})
