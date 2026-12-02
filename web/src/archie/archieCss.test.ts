// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CEREMONY_MS, sipPuff } from './emitters'

// Read from disk: Vitest does not load CSS content into tests.
const css = readFileSync(new URL('./archie.css', import.meta.url), 'utf8')
const indexCss = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

// The declarations of one rule, by its exact selector.
function rule(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(css)
  if (!match) throw new Error(`no rule for ${selector}`)
  return match[1] ?? ''
}

// S41 Task 2: the numbers of the gestures, as the plan fixed them.
describe('archie.css: the gestures of S41', () => {
  it('the hop and the breath take their time from tokens', () => {
    expect(rule('.archie-frame.archie-hop')).toContain('animation: archie-hop var(--duration-gesture) var(--ease-standard) 1;')
    expect(rule('.archie-frame > img.archie-breathe')).toContain('animation: archie-breathe var(--duration-breath) ease-in-out infinite;')
    expect(css).not.toContain('7s')
    expect(css).not.toContain('400ms')
  })

  // The fix wave: inside a sheet the hop waits out the first --duration-slow of the sheet's spring,
  // so it is seen once the sheet is (nearly) in place, not swallowed by its rise. Only there: the
  // hop of an Archi outside a sheet (the dev gallery, any page) starts at once, and the ready card
  // of the onboarding (BuildingStep) has a hop of its own that is not this rule.
  it('inside a sheet the hop waits --duration-slow; anywhere else it starts at once', () => {
    const safe = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'))
    expect(safe).toMatch(/\[data-sheet\] \.archie-frame\.archie-hop \{\s*animation-delay: var\(--duration-slow\);\s*\}/)
    expect(rule('.archie-frame.archie-hop')).not.toContain('delay')
  })

  it('the avatar breathes 3% over one breath, in a loop', () => {
    expect(rule('.archie-avatar > img.archie-breathe-bust')).toContain('animation: archie-breathe-bust var(--duration-breath) ease-in-out infinite;')
    expect(css).toMatch(/@keyframes archie-breathe-bust\s*\{\s*0%,\s*100%\s*\{\s*scale: 1;\s*\}\s*50%\s*\{\s*scale: 1\.03;\s*\}\s*\}/)
  })

  it('the wave, the tilt and the sip each last one ceremony, once', () => {
    expect(rule('.archie-frame.archie-wave')).toContain('animation: archie-wave var(--duration-ceremony) ease-in-out 1;')
    expect(rule('.archie-avatar > img.archie-wave')).toContain('animation: archie-nod var(--duration-ceremony) ease-in-out 1;')
    expect(rule('.archie-frame.archie-sip')).toContain('animation: archie-sip var(--duration-ceremony) ease-in-out 1;')
    // An avatar that breathes and tilts at once keeps both.
    expect(rule('.archie-avatar > img.archie-breathe-bust.archie-wave')).toMatch(
      /archie-breathe-bust var\(--duration-breath\) ease-in-out infinite,\s*archie-nod var\(--duration-ceremony\) ease-in-out 1;/,
    )
  })

  it('the wave and the sip grow from the line he stands on', () => {
    expect(rule('.archie-frame.archie-wave')).toContain('transform-origin: 50% 100%;')
    expect(rule('.archie-frame.archie-sip')).toContain('transform-origin: 50% 100%;')
  })

  it('he leans less the bigger he stands', () => {
    expect(rule(".archie-frame[data-size='card']")).toContain('--archie-wave: 3deg;')
    expect(rule(".archie-frame[data-size='scene']")).toContain('--archie-wave: 1.5deg;')
    expect(css).toMatch(/\.archie-avatar\s*\{\s*--archie-wave: 4deg;\s*\}/)
  })

  it('the wave goes -100%, +80%, -60%, +30% of the angle and is still for its first 16%', () => {
    const wave = /@keyframes archie-wave\s*\{([\s\S]*?)\n {4}\}/.exec(css)?.[1] ?? ''
    expect(wave).toMatch(/0%,\s*16%,\s*100%\s*\{\s*transform: skewX\(0deg\);/)
    expect(wave).toMatch(/30%\s*\{\s*transform: skewX\(calc\(var\(--archie-wave\) \* -1\)\);/)
    expect(wave).toMatch(/46%\s*\{\s*transform: skewX\(calc\(var\(--archie-wave\) \* 0\.8\)\);/)
    expect(wave).toMatch(/62%\s*\{\s*transform: skewX\(calc\(var\(--archie-wave\) \* -0\.6\)\);/)
    expect(wave).toMatch(/78%\s*\{\s*transform: skewX\(calc\(var\(--archie-wave\) \* 0\.3\)\);/)

    const nod = /@keyframes archie-nod\s*\{([\s\S]*?)\n {4}\}/.exec(css)?.[1] ?? ''
    expect(nod).toMatch(/0%,\s*16%,\s*100%\s*\{\s*rotate: 0deg;/)
    expect(nod).toMatch(/30%\s*\{\s*rotate: calc\(var\(--archie-wave\) \* -1\);/)
    expect(nod).toMatch(/78%\s*\{\s*rotate: calc\(var\(--archie-wave\) \* 0\.3\);/)
  })

  it('the sip is 2.5% at 55%, and still for its first 16%', () => {
    expect(css).toMatch(/@keyframes archie-sip\s*\{\s*0%,\s*16%,\s*100%\s*\{\s*scale: 1;\s*\}\s*55%\s*\{\s*scale: 1\.025;\s*\}\s*\}/)
  })

  it('the dots of a thought: 900ms each, starting at 240ms, 420ms and 600ms', () => {
    expect(css).toMatch(/\.archie-thought > span \{\s*animation: archie-thought calc\(var\(--duration-ceremony\) \* 0\.6\) var\(--ease-standard\) 1 both;/)
    expect(rule('.archie-thought > span:nth-child(1)')).toContain('animation-delay: var(--duration-slow);')
    expect(rule('.archie-thought > span:nth-child(2)')).toContain('animation-delay: calc(var(--duration-slow) * 1.75);')
    expect(rule('.archie-thought > span:nth-child(3)')).toContain('animation-delay: calc(var(--duration-slow) * 2.5);')
    // Invisible until they play, for everyone.
    expect(css).toMatch(/\.archie-thought > span \{\s*position: absolute;\s*aspect-ratio: 1;\s*border-radius: 50%;\s*opacity: 0;\s*\}/)
  })

  it('at work each line of ink takes half the time, and the second follows the first', () => {
    expect(rule(".archie-fx[data-pace='work'] .archie-ink path")).toContain('animation-duration: calc(var(--duration-ceremony) * 2);')
    expect(rule(".archie-fx[data-pace='work'] .archie-ink--second path")).toContain('animation-delay: var(--duration-ceremony);')
    expect(rule('.archie-ink--second')).toMatch(/left: 47%;\s*top: 74%;\s*width: calc\(8 \* var\(--archie-u\)\);/)
  })

  it('the curl of the sip lasts --duration-ceremony, the number index.css gives it', () => {
    const ceremony = /--duration-ceremony:\s*(\d+)ms/.exec(indexCss)?.[1]
    expect(Number(ceremony)).toBe(CEREMONY_MS)
    const puff = sipPuff()
    expect(puff.duration).toBe(CEREMONY_MS)
    expect(puff).toMatchObject({ shape: 'steam', motion: 'steam', x: 49.9, y: 30, size: 5 })
    expect(puff.vars['--peak']).toBe('0.9')
    expect(puff.vars['--dy']).toBe('calc(-9.00 * var(--archie-u))')
  })
})

// S29 Task 17: archie.css is imported by a component, so in the bundle it stands before index.css,
// and the first `@layer components` it opens would put that layer under Tailwind's base. Then the
// reset of base (margin: 0, border: 0) wins over the pieces of the motion layer, and each one sits
// half its size down and to the right of its place (the glow of the hand ended in a straight line
// at the edge of the sign-in art). The order is stated before the first block, as Tailwind states it.
describe('archie.css: the order of the layers', () => {
  it('states the order of the layers before it opens one', () => {
    const order = css.indexOf('@layer properties, theme, base, components, utilities;')
    const firstBlock = /@layer\s+[\w-]+\s*\{/.exec(css)?.index ?? -1
    expect(order).toBeGreaterThanOrEqual(0)
    expect(firstBlock).toBeGreaterThan(order)
  })
})
