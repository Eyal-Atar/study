import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { Archie, type ArchieMood, type ArchieSize } from './Archie'
import { MOOD_ART } from './moods'

type Entrance = NonNullable<Parameters<typeof Archie>[0]['entrance']>

const MOODS: ArchieMood[] = ['intentions', 'eureka', 'wisdom', 'flow', 'rest', 'joy']
const SIZES: ArchieSize[] = ['avatar', 'card', 'scene']

// The pixel size of the large file of each mood (src/assets/archie/{mood}-900.webp), read from
// the files themselves: the cut-outs are transparent, and each has its own proportions.
const LARGE: Record<ArchieMood, readonly [number, number]> = {
  intentions: [653, 645],
  eureka: [582, 543],
  wisdom: [892, 630],
  flow: [634, 506],
  rest: [900, 599],
  joy: [702, 654],
}

// Anything that would put Archie back in a box: a fill, a gradient, a rounded corner, a shadow.
const BOXED = /^(bg-|from-|to-|via-|rounded|shadow|ring|border|outline)/

function classesOf(el: Element) {
  return [...el.classList]
}

// A stand-in for IntersectionObserver: jsdom has none. Each instance keeps its callback and the
// elements it watches, so a test can say when an element enters or leaves the screen.
class FakeObserver {
  static instances: FakeObserver[] = []
  readonly elements = new Set<Element>()
  readonly callback: IntersectionObserverCallback
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
    FakeObserver.instances.push(this)
  }
  observe(el: Element) {
    this.elements.add(el)
  }
  unobserve(el: Element) {
    this.elements.delete(el)
  }
  disconnect() {
    this.elements.clear()
  }
  takeRecords() {
    return []
  }
}

// Tells every observer that watches the element whether it is on screen now.
function setInView(el: Element, isIntersecting: boolean) {
  act(() => {
    for (const io of FakeObserver.instances) {
      if (!io.elements.has(el)) continue
      const entry = { target: el, isIntersecting } as unknown as IntersectionObserverEntry
      io.callback([entry], io as unknown as IntersectionObserver)
    }
  })
}

// prefers-reduced-motion as the system answers it; every other query is false.
function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
}

function motionLayer(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-part="motion"]')
}

beforeEach(() => {
  FakeObserver.instances = []
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  mockReducedMotion(false)
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Archie', () => {
  describe.each(SIZES)('size %s', (size) => {
    it.each(MOODS)('%s shows the illustration named by en.archie.alt', (mood) => {
      render(<Archie mood={mood} size={size} />)

      expect(screen.getByRole('img', { name: en.archie.alt[mood] })).toBeInTheDocument()
    })
  })

  // S39: Archie has no sky, no frame and no circle. He sits on whatever surface is behind him.
  describe.each(SIZES)('size %s has no background and no frame', (size) => {
    it.each(MOODS)('%s: no fill, gradient, rounded corner or shadow on any element', (mood) => {
      const { container } = render(<Archie mood={mood} size={size} />)
      const root = container.firstElementChild
      if (!root) throw new Error('nothing rendered')

      for (const el of [root, ...root.querySelectorAll('*')]) {
        expect(classesOf(el).filter((name) => BOXED.test(name))).toEqual([])
        expect(el.getAttribute('style') ?? '').not.toMatch(/background|box-shadow|border/)
      }
    })

    it.each(MOODS)('%s: the image has the size of its own cut-out, in its two real widths', (mood) => {
      render(<Archie mood={mood} size={size} />)
      const [width, height] = LARGE[mood]

      const img = screen.getByRole('img', { name: en.archie.alt[mood] })
      expect(img).toHaveAttribute('width', String(width))
      expect(img).toHaveAttribute('height', String(height))
      const widths = (img.getAttribute('srcset') ?? '').split(',').map((part) => part.trim().split(/\s+/)[1])
      expect(widths).toEqual(['450w', `${String(width)}w`])
    })
  })

  it.each(['card', 'scene'] as const)('a %s clips nothing: neither the frame nor the motion layer hides overflow', (size) => {
    for (const mood of MOODS) {
      const { container, unmount } = render(<Archie mood={mood} size={size} />)
      const root = container.firstElementChild
      if (!root) throw new Error('nothing rendered')

      for (const el of [root, ...root.querySelectorAll('*')]) {
        expect(classesOf(el).filter((name) => name.startsWith('overflow-'))).toEqual([])
      }
      unmount()
    }
  })

  it('a scene is never wider than its art, and a card has no cap of its own', () => {
    for (const mood of MOODS) {
      const { container, unmount } = render(
        <>
          <Archie mood={mood} size="scene" />
          <Archie mood={mood} size="card" />
        </>,
      )
      const scene = container.querySelector<HTMLElement>('[data-size="scene"]')
      const card = container.querySelector<HTMLElement>('[data-size="card"]')

      expect(scene?.style.maxWidth).toBe(`${String(LARGE[mood][0])}px`)
      expect(card?.style.maxWidth).toBe('')
      unmount()
    }
  })

  // The avatar is a bust: the head and the shoulders, cut out of the same image. The crop lies
  // inside the image, so the box never shows an empty band beside or above him.
  it.each(MOODS)('the avatar of %s is a crop inside the image', (mood) => {
    const { bust, width, height } = MOOD_ART[mood]

    expect(bust.x).toBeGreaterThanOrEqual(0)
    expect(bust.y).toBeGreaterThanOrEqual(0)
    expect(bust.x + bust.size).toBeLessThanOrEqual(1)
    // The crop is a square: its height is the same number of pixels as its width.
    expect(bust.y + (bust.size * width) / height).toBeLessThanOrEqual(1)
    // The head fills the avatar: the crop is under half the width of the cut-out.
    expect(bust.size).toBeLessThan(0.5)
  })

  it('the avatar places the image by percent of its box, so it follows any size', () => {
    render(<Archie mood="joy" size="avatar" />)
    const { bust, width, height } = MOOD_ART.joy

    const img = screen.getByRole('img', { name: en.archie.alt.joy })
    expect(parseFloat(img.style.width)).toBeCloseTo(100 / bust.size, 1)
    expect(parseFloat(img.style.left)).toBeCloseTo((-bust.x / bust.size) * 100, 1)
    expect(parseFloat(img.style.top)).toBeCloseTo((-bust.y / bust.size) * (height / width) * 100, 1)
  })

  it('a decorative Archie has an empty alt, so a screen reader skips it', () => {
    const { container } = render(<Archie mood="joy" decorative />)

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
  })

  it('eager loads at once, for an Archie that is always above the fold (the logo)', () => {
    render(<Archie mood="joy" size="avatar" eager />)

    expect(screen.getByRole('img', { name: en.archie.alt.joy })).toHaveAttribute('loading', 'eager')
  })

  it('the avatar asks for a width close to what it shows, so a phone takes the small file', () => {
    render(<Archie mood="joy" size="avatar" />)

    expect(screen.getByRole('img', { name: en.archie.alt.joy })).toHaveAttribute('sizes', '128px')
  })

  it('loads lazily and asynchronously, from webp in two widths', () => {
    render(<Archie mood="rest" />)

    const img = screen.getByRole('img', { name: en.archie.alt.rest })
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('decoding', 'async')
    const widths = (img.getAttribute('srcset') ?? '').split(',').map((part) => part.trim().split(/\s+/))
    expect(widths).toHaveLength(2)
    expect(widths.map(([, w]) => w)).toEqual(['450w', '900w'])
    for (const [url] of widths) expect(url).toMatch(/\.webp$/)
    expect(img).toHaveAttribute('sizes')
  })

  it('the avatar has no motion layer', () => {
    const { container } = render(<Archie mood="joy" size="avatar" />)

    expect(motionLayer(container)).toBeNull()
  })

  it.each(['card', 'scene'] as const)('a %s has a motion layer hidden from assistive tech, marked with its mood', (size) => {
    for (const mood of MOODS) {
      const { container, unmount } = render(<Archie mood={mood} size={size} />)

      const layer = motionLayer(container)
      expect(layer).not.toBeNull()
      expect(layer).toHaveAttribute('aria-hidden', 'true')
      expect(layer).toHaveAttribute('data-mood', mood)
      unmount()
    }
  })

  it('the layer starts when the frame comes into view and stops when it leaves', () => {
    const { container } = render(<Archie mood="eureka" />)
    const layer = motionLayer(container)
    const frame = layer?.parentElement
    if (!layer || !frame) throw new Error('no motion layer')
    expect(layer).not.toHaveAttribute('data-playing')

    setInView(frame, true)
    expect(layer).toHaveAttribute('data-playing')
    // The emitters run: particles appear in the layer.
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(layer.querySelector('[data-part="particles"]')?.childElementCount).toBeGreaterThan(0)

    setInView(frame, false)
    expect(layer).not.toHaveAttribute('data-playing')
    // Stopped: no new particles once it has left the screen.
    const count = layer.querySelector('[data-part="particles"]')?.childElementCount
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(layer.querySelector('[data-part="particles"]')?.childElementCount).toBe(count)
  })

  it('under prefers-reduced-motion the layer never plays, not even in view', () => {
    mockReducedMotion(true)
    const { container } = render(<Archie mood="flow" size="scene" />)
    const layer = motionLayer(container)
    const frame = layer?.parentElement
    if (!layer || !frame) throw new Error('no motion layer')

    setInView(frame, true)
    act(() => {
      vi.advanceTimersByTime(5000)
    })

    expect(layer).not.toHaveAttribute('data-playing')
    expect(layer.querySelector('[data-part="particles"]')?.childElementCount ?? 0).toBe(0)
  })

  it('under prefers-reduced-motion nothing breathes either: the illustration stands still', () => {
    mockReducedMotion(true)
    const { container } = render(<Archie mood="joy" />)
    const frame = container.firstElementChild
    if (!frame) throw new Error('nothing rendered')

    setInView(frame, true)

    expect(container.querySelector('img')).not.toHaveClass('archie-breathe')
  })

  it('the motion layer measures in the scale of the art, whatever the width of the cut-out', () => {
    const { container } = render(<Archie mood="eureka" />)
    const frame = container.firstElementChild as HTMLElement

    // One unit is 9 pixels of the art: 900 / 582 of a percent of the frame's width.
    expect(frame.style.getPropertyValue('--archie-u')).toBe('1.5464cqw')
  })

  it('the layer does not take clicks', () => {
    const { container } = render(<Archie mood="wisdom" />)

    expect(motionLayer(container)).toHaveClass('pointer-events-none')
  })

  it('passes className to the outer element, so the place that uses it sizes it', () => {
    const { container } = render(<Archie mood="joy" size="avatar" className="size-16" />)

    expect(container.firstElementChild).toHaveClass('size-16')
  })

  // S33 Task 6: the hop entrance, once, on the frame.
  describe('entrance="hop"', () => {
    it.each(['card', 'scene'] as const)('a %s hops once: archie-hop on the frame, off at animationend', (size) => {
      const { container } = render(<Archie mood="joy" size={size} entrance="hop" />)
      const frame = container.firstElementChild as HTMLElement
      expect(frame).toHaveClass('archie-hop')

      // jsdom has no AnimationEvent, so React listens to the prefixed name here; send both.
      fireEvent(frame, new Event('webkitAnimationEnd', { bubbles: true }))
      fireEvent(frame, new Event('animationend', { bubbles: true }))
      expect(frame).not.toHaveClass('archie-hop')
    })

    it('without entrance there is no hop', () => {
      const { container } = render(<Archie mood="joy" size="card" />)
      expect(container.firstElementChild).not.toHaveClass('archie-hop')
    })

    it('does not hop for someone who asked for reduced motion', () => {
      mockReducedMotion(true)
      const { container } = render(<Archie mood="joy" size="card" entrance="hop" />)
      expect(container.firstElementChild).not.toHaveClass('archie-hop')
    })

    it('an avatar ignores it', () => {
      const { container } = render(<Archie mood="joy" size="avatar" entrance="hop" />)
      expect(container.firstElementChild).not.toHaveClass('archie-hop')
    })
  })
})

// jsdom has no AnimationEvent, so React listens to the prefixed name here; send both.
function endAnimation(el: Element) {
  fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }))
  fireEvent(el, new Event('animationend', { bubbles: true }))
}

function avatarOf(container: HTMLElement) {
  const span = container.firstElementChild as HTMLElement
  const img = span.querySelector('img')
  if (!img) throw new Error('no image')
  return { span, img }
}

// S41 Task 2: the six states. Everything that moves him is asked for in props and built here.
describe('Archie in motion (S41)', () => {
  describe('an avatar that breathes', () => {
    it('breathes only while it is on screen', () => {
      const { container } = render(<Archie mood="joy" size="avatar" breathes />)
      const { span, img } = avatarOf(container)

      expect(span).toHaveAttribute('data-breathes')
      expect(img).not.toHaveClass('archie-breathe-bust')

      setInView(span, true)
      expect(img).toHaveClass('archie-breathe-bust')

      setInView(span, false)
      expect(img).not.toHaveClass('archie-breathe-bust')
    })

    it('without breathes it stands still, also on screen', () => {
      const { container } = render(<Archie mood="joy" size="avatar" />)
      const { span, img } = avatarOf(container)

      setInView(span, true)

      expect(span).not.toHaveAttribute('data-breathes')
      expect(img).not.toHaveClass('archie-breathe-bust')
    })

    it('does not breathe for someone who asked for reduced motion', () => {
      mockReducedMotion(true)
      const { container } = render(<Archie mood="joy" size="avatar" breathes />)
      const { span, img } = avatarOf(container)

      setInView(span, true)

      expect(img).not.toHaveClass('archie-breathe-bust')
    })

    it('moves from the middle of the base of its bust', () => {
      const { container } = render(<Archie mood="joy" size="avatar" />)

      expect(avatarOf(container).img.style.transformOrigin).toBe('51.60% 45.58%')
    })
  })

  describe('entrance="wave"', () => {
    it.each(['joy', 'eureka'] as const)('an avatar of %s tilts its head once', (mood) => {
      const { container } = render(<Archie mood={mood} size="avatar" entrance="wave" />)
      const { span, img } = avatarOf(container)
      expect(img).toHaveClass('archie-wave')
      expect(span).toHaveAttribute('data-entrance', 'wave')

      endAnimation(img)

      expect(img).not.toHaveClass('archie-wave')
      expect(span).not.toHaveAttribute('data-entrance')
    })

    it('an avatar keeps breathing after the tilt', () => {
      const { container } = render(<Archie mood="joy" size="avatar" entrance="wave" breathes />)
      const { span, img } = avatarOf(container)
      setInView(span, true)
      expect(img).toHaveClass('archie-wave', 'archie-breathe-bust')

      endAnimation(img)

      expect(img).not.toHaveClass('archie-wave')
      expect(img).toHaveClass('archie-breathe-bust')
    })

    it('an avatar does not tilt for someone who asked for reduced motion', () => {
      mockReducedMotion(true)
      const { container } = render(<Archie mood="joy" size="avatar" entrance="wave" />)
      const { span, img } = avatarOf(container)

      expect(img).not.toHaveClass('archie-wave')
      expect(span).not.toHaveAttribute('data-entrance')
    })

    it.each(['hop', 'sip', 'ponder'] as const)('an avatar ignores %s', (entrance) => {
      for (const mood of MOODS) {
        const { container, unmount } = render(<Archie mood={mood} size="avatar" entrance={entrance} />)
        const { span, img } = avatarOf(container)

        expect(span).not.toHaveAttribute('data-entrance')
        expect(img.className).toBe('')
        unmount()
      }
    })

    it('an avatar with scenery (rest) does not tilt', () => {
      const { container } = render(<Archie mood="rest" size="avatar" entrance="wave" />)
      const { span, img } = avatarOf(container)

      expect(img).not.toHaveClass('archie-wave')
      expect(span).not.toHaveAttribute('data-entrance')
    })

    const STANDING = (['card', 'scene'] as const).flatMap((size) => (['joy', 'eureka'] as const).map((mood) => [size, mood] as const))

    it.each(STANDING)('a %s of %s leans once, until the animation of the frame itself ends', (size, mood) => {
      const { container } = render(<Archie mood={mood} size={size} entrance="wave" />)
      const frame = container.firstElementChild as HTMLElement
      expect(frame).toHaveClass('archie-wave')
      expect(frame).toHaveAttribute('data-entrance', 'wave')
      expect(frame).not.toHaveClass('archie-hop')

      // A particle that ends its way bubbles its animationend up to the frame: not the end of the wave.
      setInView(frame, true)
      const particle = frame.querySelector('.archie-p')
      if (!particle) throw new Error('no particle')
      endAnimation(particle)
      expect(frame).toHaveClass('archie-wave')

      endAnimation(frame)
      expect(frame).not.toHaveClass('archie-wave')
      expect(frame).not.toHaveAttribute('data-entrance')
    })

    it('a card does not lean for someone who asked for reduced motion', () => {
      mockReducedMotion(true)
      const { container } = render(<Archie mood="joy" entrance="wave" />)
      const frame = container.firstElementChild as HTMLElement

      expect(frame).not.toHaveClass('archie-wave')
      expect(frame).not.toHaveAttribute('data-entrance')
    })

    it.each(['wisdom', 'intentions', 'flow', 'rest'] as const)('a cut with scenery (%s) does not lean', (mood) => {
      const { container } = render(<Archie mood={mood} entrance="wave" />)
      const frame = container.firstElementChild as HTMLElement

      expect(frame).not.toHaveClass('archie-wave')
      expect(frame).not.toHaveAttribute('data-entrance')
    })
  })

  describe('entrance="sip"', () => {
    it.each(['card', 'scene'] as const)('a %s of rest takes one breath over the cup, with one more curl of steam', (size) => {
      const { container, rerender } = render(<Archie mood="rest" size={size} entrance="sip" />)
      const frame = container.firstElementChild as HTMLElement
      expect(frame).toHaveClass('archie-sip')
      expect(frame).toHaveAttribute('data-entrance', 'sip')
      expect(frame.querySelectorAll('.archie-steam')).toHaveLength(0)

      // The two cups steam at once, and the sip adds its own curl.
      setInView(frame, true)
      expect(frame.querySelectorAll('.archie-steam')).toHaveLength(3)

      rerender(<Archie mood="rest" size={size} entrance="sip" />)
      expect(frame.querySelectorAll('.archie-steam')).toHaveLength(3)

      // Leaving the screen and coming back starts the cups again, not the sip.
      setInView(frame, false)
      setInView(frame, true)
      expect(frame.querySelectorAll('.archie-steam')).toHaveLength(5)

      endAnimation(frame)
      expect(frame).not.toHaveClass('archie-sip')
      expect(frame).not.toHaveAttribute('data-entrance')
    })

    it('the curl of the sip goes like every particle, when its animation ends', () => {
      const { container } = render(<Archie mood="rest" entrance="sip" />)
      const frame = container.firstElementChild as HTMLElement
      setInView(frame, true)
      const steam = [...frame.querySelectorAll('.archie-steam')]
      const puff = steam.find((el) => (el as HTMLElement).style.animationDuration === '1500ms')
      if (!puff) throw new Error('no curl of the sip')

      endAnimation(puff)

      expect(frame.querySelectorAll('.archie-steam')).toHaveLength(2)
      expect(frame).toHaveClass('archie-sip')
    })

    it('without sip the two cups steam alone', () => {
      const { container } = render(<Archie mood="rest" />)
      const frame = container.firstElementChild as HTMLElement

      setInView(frame, true)

      expect(frame.querySelectorAll('.archie-steam')).toHaveLength(2)
      expect(frame).not.toHaveClass('archie-sip')
    })

    it('no sip and no extra steam for someone who asked for reduced motion', () => {
      mockReducedMotion(true)
      const { container } = render(<Archie mood="rest" entrance="sip" />)
      const frame = container.firstElementChild as HTMLElement

      setInView(frame, true)

      expect(frame).not.toHaveClass('archie-sip')
      expect(frame).not.toHaveAttribute('data-entrance')
      expect(frame.querySelectorAll('.archie-steam')).toHaveLength(0)
    })

    it('only rest sips', () => {
      const { container } = render(<Archie mood="joy" entrance="sip" />)
      const frame = container.firstElementChild as HTMLElement

      setInView(frame, true)

      expect(frame).not.toHaveClass('archie-sip')
      expect(frame).not.toHaveAttribute('data-entrance')
      expect(frame.querySelectorAll('.archie-steam')).toHaveLength(0)
    })
  })

  describe('entrance="ponder"', () => {
    it.each(['card', 'scene'] as const)('a %s of flow shows three dots of a thought, gone when the last one ends', (size) => {
      const { container } = render(<Archie mood="flow" size={size} entrance="ponder" />)
      const frame = container.firstElementChild as HTMLElement
      expect(frame).toHaveAttribute('data-entrance', 'ponder')
      expect(classesOf(frame).filter((name) => /^archie-(hop|wave|sip|ponder)$/.test(name))).toEqual([])

      const thought = motionLayer(container)?.querySelector<HTMLElement>('[data-part="thought"]')
      if (!thought) throw new Error('no thought')
      expect(thought).toHaveClass('archie-thought')
      const dots = [...thought.children] as HTMLElement[]
      expect(dots).toHaveLength(3)
      expect(dots.map((dot) => [dot.style.left, dot.style.top])).toEqual([
        ['54.5%', '13.5%'],
        ['58.5%', '9%'],
        ['65%', '2.5%'],
      ])
      // Each dot is at least 3px wide and high: in a banner row the frame is about 87px, and the
      // units alone make specks of 2 to 3.6px. A bigger frame keeps the sizes of the units.
      const sizes = [
        'max(calc(2.20 * var(--archie-u)), 3px)',
        'max(calc(3.00 * var(--archie-u)), 3px)',
        'max(calc(4.00 * var(--archie-u)), 3px)',
      ]
      expect(dots.map((dot) => dot.style.width)).toEqual(sizes)
      expect(dots.map((dot) => dot.style.height)).toEqual(sizes)
      for (const dot of dots) expect(dot).toHaveClass('archie-paper')
      expect(dots.map((dot) => dot.getAttribute('data-thought'))).toEqual([null, null, 'last'])

      // The first dots end before the last: the thought is still there.
      endAnimation(dots[0] as HTMLElement)
      endAnimation(dots[1] as HTMLElement)
      expect(frame).toHaveAttribute('data-entrance', 'ponder')
      expect(container.querySelector('[data-part="thought"]')).not.toBeNull()

      endAnimation(dots[2] as HTMLElement)
      expect(frame).not.toHaveAttribute('data-entrance')
      expect(container.querySelector('[data-part="thought"]')).toBeNull()
    })

    it('no dots for someone who asked for reduced motion', () => {
      mockReducedMotion(true)
      const { container } = render(<Archie mood="flow" entrance="ponder" />)

      expect(container.firstElementChild).not.toHaveAttribute('data-entrance')
      expect(container.querySelector('[data-part="thought"]')).toBeNull()
    })

    it('only flow ponders', () => {
      const { container } = render(<Archie mood="joy" entrance="ponder" />)

      expect(container.firstElementChild).not.toHaveAttribute('data-entrance')
      expect(container.querySelector('[data-part="thought"]')).toBeNull()
    })

    it('without ponder flow has no dots', () => {
      const { container } = render(<Archie mood="flow" />)

      expect(container.querySelector('[data-part="thought"]')).toBeNull()
    })
  })

  describe('working', () => {
    it.each(['card', 'scene'] as const)('a %s of wisdom writes at the pace of work: two lines of ink', (size) => {
      const { container } = render(<Archie mood="wisdom" size={size} working />)
      const layer = motionLayer(container)

      expect(layer).toHaveAttribute('data-pace', 'work')
      const lines = [...(layer?.querySelectorAll('.archie-ink') ?? [])]
      expect(lines).toHaveLength(2)
      expect(lines[0]).not.toHaveClass('archie-ink--second')
      expect(lines[1]).toHaveClass('archie-ink--second')
      expect(lines[1]?.getAttribute('viewBox')).toBe(lines[0]?.getAttribute('viewBox'))
      expect(lines[1]?.querySelector('path')?.getAttribute('d')).toBe(lines[0]?.querySelector('path')?.getAttribute('d'))
    })

    it('without working he writes one calm line', () => {
      const { container } = render(<Archie mood="wisdom" />)
      const layer = motionLayer(container)

      expect(layer).not.toHaveAttribute('data-pace')
      expect(layer?.querySelectorAll('.archie-ink')).toHaveLength(1)
    })

    it('only wisdom works', () => {
      const { container } = render(<Archie mood="joy" working />)

      expect(motionLayer(container)).not.toHaveAttribute('data-pace')
    })

    it('an avatar ignores it', () => {
      const { container } = render(<Archie mood="wisdom" size="avatar" working />)

      expect(container.querySelector('[data-pace]')).toBeNull()
      expect(avatarOf(container).img.className).toBe('')
    })
  })

  it('a gesture is chosen when he arrives: a later entrance does not start one', () => {
    const { container, rerender } = render(<Archie mood="joy" />)
    const entrance: Entrance = 'wave'

    rerender(<Archie mood="joy" entrance={entrance} />)

    expect(container.firstElementChild).not.toHaveClass('archie-wave')
    expect(container.firstElementChild).not.toHaveAttribute('data-entrance')
  })
})
