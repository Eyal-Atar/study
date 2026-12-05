import type { Locale } from '../locales'
import { en } from './en'
import { he } from './he'

// The shape of the English dictionary with its words let go: a string is any string, a function keeps
// its signature. So the Hebrew one must have every key, and need not equal the English letter by letter.
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => R
    : { -readonly [K in keyof T]: Widen<T[K]> }

export type Dictionary = Widen<typeof en>

export const dictionaries: Record<Locale, Dictionary> = { en, he }

export function dictionaryOf(locale: Locale): Dictionary {
  return dictionaries[locale]
}
