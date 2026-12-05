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

// A function leaf is read by running it, so the strings it makes are checked too.
function textsOf(tree: object): { path: string; text: string }[] {
  return keyPaths(tree).map((path) => {
    const leaf = leafAt(tree, path)
    const text = typeof leaf === 'function' ? (leaf as (...args: unknown[]) => string)(...Array<unknown>(leaf.length).fill('x')) : leaf
    return { path, text }
  })
}

const ALLOWED_LATIN = ['Google']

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

  it('the Hebrew one holds no Latin letter, apart from the allowed words', () => {
    const found = textsOf(he).filter(({ text }) => {
      let rest = text
      for (const word of ALLOWED_LATIN) rest = rest.split(word).join('')
      return /[A-Za-z]/.test(rest)
    })
    expect(found).toEqual([])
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
