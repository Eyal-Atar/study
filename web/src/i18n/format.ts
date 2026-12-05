// Date and time by language. The old code uses LOCALE from ./locale until W04; new code uses only
// this file. Formatters are cached: building an Intl.DateTimeFormat is expensive.
import { ltr } from "./bidi";
import { INTL_LOCALE, type Locale } from "./locales";

const cache = new Map<string, Intl.DateTimeFormat>();

function formatter(
  locale: Locale,
  timeZone: string | undefined,
  options: Intl.DateTimeFormatOptions,
) {
  const key = `${locale}|${timeZone ?? ""}|${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (f === undefined) {
    f = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
      ...options,
      ...(timeZone ? { timeZone } : {}),
    });
    cache.set(key, f);
  }
  return f;
}

const TIME: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
};

export const formatTime = (at: Date, locale: Locale, timeZone?: string) =>
  formatter(locale, timeZone, TIME).format(at);

export const formatDay = (at: Date, locale: Locale, timeZone?: string) =>
  formatter(locale, timeZone, {
    weekday: "short",
    day: "numeric",
    month: "long",
  }).format(at);

export const formatDayLong = (at: Date, locale: Locale, timeZone?: string) =>
  formatter(locale, timeZone, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(at);

export const formatDate = (at: Date, locale: Locale, timeZone?: string) =>
  formatter(locale, timeZone, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(at);

export const formatTimeRange = (
  start: Date,
  end: Date,
  locale: Locale,
  timeZone?: string,
) =>
  ltr(
    `${formatTime(start, locale, timeZone)}–${formatTime(end, locale, timeZone)}`,
  );
