import { describe, expect, it } from 'vitest'
import { dictionaries, dictionaryOf } from './index'
import { en } from './en'
import { he } from './he'

type Leaf = string | ((...args: never[]) => string)

// The paths of the leaves, sorted ('common.back'). A leaf is a string or a function.
function keyPaths(tree: object, prefix = ''): string[] {
  return Object.entries(tree)
    .flatMap(([key, value]: [string, unknown]) => {
      const path = prefix === '' ? key : `${prefix}.${key}`
      return typeof value === 'object' && value !== null ? keyPaths(value, path) : [path]
    })
    .sort()
}

function leafAt(tree: object, path: string): Leaf {
  return path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], tree) as Leaf
}

// A function leaf is read by running it, so the strings it makes are checked too. The arguments are
// the digit '0' (no letter, so it never reads as Latin), three of them so that a rest or default
// parameter (length 0) never leaves 'undefined' in the text.
function textsOf(tree: object): { path: string; text: string }[] {
  return keyPaths(tree).map((path) => {
    const leaf = leafAt(tree, path)
    const text = typeof leaf === 'function' ? (leaf as (...args: unknown[]) => string)('0', '0', '0') : leaf
    return { path, text }
  })
}

const ALLOWED_LATIN = ['Google']

function latinIn(tree: object): string[] {
  return textsOf(tree)
    .filter(({ text }) => {
      let rest = text
      for (const word of ALLOWED_LATIN) rest = rest.split(word).join('')
      return /[A-Za-z]/.test(rest)
    })
    .map(({ path }) => path)
}

describe('the two dictionaries', () => {
  it('keyPaths catches a difference', () => {
    expect(keyPaths({ a: { b: 'x' } })).not.toEqual(keyPaths({ a: { c: 'x' } }))
    expect(keyPaths({ a: { b: 'x' }, c: () => 'y' })).toEqual(['a.b', 'c'])
  })

  it('have the same keys', () => {
    expect(keyPaths(en)).toEqual(keyPaths(he))
  })

  it('have the same kind of leaf, and the same arity for a function', () => {
    for (const path of keyPaths(en)) {
      const a = leafAt(en, path)
      const b = leafAt(he, path)
      expect(typeof b, path).toBe(typeof a)
      if (typeof a === 'function' && typeof b === 'function') expect(b.length, path).toBe(a.length)
    }
  })

  it('the Latin check passes a Hebrew function leaf with a parameter and catches a Latin word in it', () => {
    const clean = { n: (count: number) => `נמצאו ${String(count)} פריטים` }
    const dirty = { n: (count: number) => `נמצאו ${String(count)} items` }
    const withDefault = { n: (count = 2, ...rest: string[]) => `${String(count)} ${rest.join('')}` }
    expect(latinIn(clean)).toEqual([])
    expect(latinIn(dirty)).toEqual(['n'])
    expect(latinIn(withDefault)).toEqual([])
  })

  it('the Hebrew one holds no Latin letter, apart from the allowed words', () => {
    expect(latinIn(he)).toEqual([])
  })

  it('the English one holds no Hebrew letter', () => {
    expect(textsOf(en).filter(({ text }) => /[\u0590-\u05FF\uFB1D-\uFB4F]/.test(text))).toEqual([])
  })

  it('are reached by language', () => {
    expect(dictionaries.en).toBe(en)
    expect(dictionaries.he).toBe(he)
    expect(dictionaryOf('he')).toBe(he)
    expect(dictionaryOf('en')).toBe(en)
  })
})

// W04: the words of the daily screens. Every function leaf is checked at the values of the plan's
// table: 0, 1, 2 and many, in both languages.
describe('the daily screens: durations and counts', () => {
  it('common.duration: minutes under an hour, hours for a whole number of them, both otherwise', () => {
    expect([45, 180, 90, 60, 59].map((m) => en.common.duration(m))).toEqual(['45 min', '3 h', '1 h 30 min', '1 h', '59 min'])
    expect([45, 180, 90, 60, 59].map((m) => he.common.duration(m))).toEqual(['45 דק׳', '3 שע׳', '1 שע׳ 30 דק׳', '1 שע׳', '59 דק׳'])
  })

  it('next.count and next.part', () => {
    expect(en.next.count(1, 3)).toBe('1 of 3 today')
    expect(he.next.count(1, 3)).toBe('1 מתוך 3 היום')
    expect(en.next.part(2, 3)).toBe('Part 2 of 3')
    expect(he.next.part(2, 3)).toBe('חלק 2 מתוך 3')
  })

  it('next.examIn: today, tomorrow, the Hebrew dual, and many', () => {
    expect([0, 1, 2, 51].map((d) => en.next.examIn(d))).toEqual(['Exam today.', 'Exam tomorrow.', 'Exam in 2 days.', 'Exam in 51 days.'])
    expect([0, 1, 2, 51].map((d) => he.next.examIn(d))).toEqual(['המבחן היום.', 'המבחן מחר.', 'המבחן בעוד יומיים.', 'המבחן בעוד 51 ימים.'])
  })

  it('next.moved: where "Not now" moved the block, today, tomorrow, or not known', () => {
    expect(en.next.movedTo('15:00')).toBe('Moved to 15:00.')
    expect(he.next.movedTo('15:00')).toBe('עבר ל-15:00.')
    expect(en.next.movedTomorrow('09:00')).toBe('Moved to tomorrow, 09:00.')
    expect(he.next.movedTomorrow('09:00')).toBe('עבר למחר, 09:00.')
    expect(en.next.moved).toBe('Moved to later.')
    expect(he.next.moved).toBe('עבר לזמן אחר.')
  })

  it('missed: the planned time, the planned day, and the move', () => {
    expect(en.missed.planned('16:00')).toBe('Planned for 16:00')
    expect(he.missed.planned('16:00')).toBe('תוכנן ל-16:00')
    expect(en.missed.plannedOn('Thu 3 Dec', '16:00')).toBe('Planned for Thu 3 Dec, 16:00')
    expect(he.missed.plannedOn('יום ה׳ 3 בדצמ׳', '16:00')).toBe('תוכנן: יום ה׳ 3 בדצמ׳, 16:00')
    expect(en.missed.moveTo('18:00')).toBe('Move it to 18:00')
    expect(he.missed.moveTo('18:00')).toBe('להזיז ל-18:00')
  })

  it('dayDone.count: nothing, one, many', () => {
    expect([0, 1, 3].map((n) => en.dayDone.count(n))).toEqual(['Nothing left for today.', '1 thing done today.', '3 things done today.'])
    expect([0, 1, 3].map((n) => he.dayDone.count(n))).toEqual(['לא נשאר דבר להיום.', 'דבר אחד בוצע היום.', '3 דברים בוצעו היום.'])
  })

  it('focus.left: one minute and many', () => {
    expect([1, 45].map((n) => en.focus.left(n))).toEqual(['1 minute left', '45 minutes left'])
    expect([1, 45].map((n) => he.focus.left(n))).toEqual(['נשארה דקה', 'נשארו 45 דקות'])
  })

  it('focus.timeUp: said at 00:00, in place of the minutes left', () => {
    expect(en.focus.timeUp).toBe('Time is up.')
    expect(he.focus.timeUp).toBe('הזמן נגמר.')
  })

  it('done.left: nothing, one, many', () => {
    expect([0, 1, 2].map((n) => en.done.left(n))).toEqual(['Nothing left today.', 'One left today.', '2 left today.'])
    expect([0, 1, 2].map((n) => he.done.left(n))).toEqual(['לא נשאר כלום להיום.', 'נשאר עוד אחד להיום.', 'נשארו עוד 2 להיום.'])
  })

  it('done.weekAria joins the day names it is given, in the way of the language', () => {
    expect(en.done.weekAria([])).toBe('This week: nothing done yet.')
    expect(en.done.weekAria(['today'])).toBe('This week: done today.')
    expect(en.done.weekAria(['Sunday'])).toBe('This week: done on Sunday.')
    expect(en.done.weekAria(['Sunday', 'Monday', 'today'])).toBe('This week: done on Sunday, Monday and today.')
    expect(he.done.weekAria([])).toBe('השבוע: עוד לא בוצע כלום.')
    expect(he.done.weekAria(['היום'])).toBe('השבוע: בוצע היום.')
    expect(he.done.weekAria(['ראשון'])).toBe('השבוע: בוצע ביום ראשון.')
    expect(he.done.weekAria(['ראשון', 'שני', 'היום'])).toBe('השבוע: בוצע בימים ראשון, שני והיום.')
  })

  it('done.weekCount: one and many', () => {
    expect([1, 11].map((n) => en.done.weekCount(n))).toEqual(['1 thing done this week.', '11 things done this week.'])
    expect([1, 11].map((n) => he.done.weekCount(n))).toEqual(['דבר אחד בוצע השבוע.', '11 דברים בוצעו השבוע.'])
  })

  it('offline.doneSent: one and many, in both languages', () => {
    expect([1, 3].map((n) => en.offline.doneSent(n))).toEqual([
      'I sent the block you marked done while offline.',
      'I sent the 3 blocks you marked done while offline.',
    ])
    expect([1, 3].map((n) => he.offline.doneSent(n))).toEqual(['שלחתי את המשימה שסימנת בלי רשת.', 'שלחתי את 3 המשימות שסימנת בלי רשת.'])
  })

  // W04 Task 15: the services of the daily frame. Done still works offline (it is queued), and the main
  // screen is not a calendar, so the announcement says what can still be done.
  it('offline.announce and timezone, in both languages', () => {
    expect(en.offline.announce).toBe('No connection. You can still mark a task done, and I’ll send it when the connection is back.')
    expect(he.offline.announce).toBe('אין חיבור. אפשר לסמן בוצע, ואשלח כשהחיבור יחזור.')
    expect(en.timezone).toEqual({
      changed: 'I updated your time zone to match this device. It’s worth replanning your calendar so your blocks match local time.',
      showChange: 'Show the change',
    })
    expect(he.timezone).toEqual({
      changed: 'עדכנתי את אזור הזמן לפי המכשיר הזה. כדאי לתכנן מחדש כדי שהמשימות יתאימו לשעה המקומית.',
      showChange: 'להציג את השינוי',
    })
  })

  // W04 Task 15 review: the toast region of the daily frame is named in the user's language.
  it('toast.region and toast.close, in both languages', () => {
    expect(en.toast).toEqual({ region: 'Notifications', close: 'Close' })
    expect(he.toast).toEqual({ region: 'הודעות', close: 'לסגור' })
  })

  it('calendar.now and week.today', () => {
    expect(en.calendar.now('15:20')).toBe('Now, 15:20')
    expect(he.calendar.now('15:20')).toBe('עכשיו, 15:20')
    expect(en.week.today('Fri 4')).toBe('Today · Fri 4')
    expect(he.week.today('יום ו׳ 4')).toBe('היום · יום ו׳ 4')
  })

  it('a name of the student is isolated inside the sentence', () => {
    const name = 'אלגוריתמים'
    const isolated = `\u2068${name}\u2069`
    expect(en.missed.title(name)).toBe(`${isolated} slipped.`)
    expect(he.missed.title(name)).toBe(`התפספס: ${isolated}`)
    expect(en.done.name(name)).toBe(`${isolated}, done.`)
    expect(he.done.name(name)).toBe(`${isolated}: בוצע.`)
  })

  it('the plain words of the table', () => {
    expect(en.next.kind.simulation).toBe('Practice exam')
    expect(he.next.kind.simulation).toBe('מבחן מלא')
    expect(en.common.loadError).toBe('That didn’t load.')
    expect(he.done.keepGoing).toBe('להמשיך')
    expect(he.calendar.state.missed).toBe('התפספס')
  })

  it('the owner’s two changes to the gallery samples', () => {
    expect(he.gallery.sample.start).toBe('להתחיל')
    expect(he.gallery.sample.google).toBe('כניסה עם Google')
  })
})
