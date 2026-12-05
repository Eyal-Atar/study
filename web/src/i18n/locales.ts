// The two languages of WhatsNext and how the device remembers the choice. Pure: no React.
// The old code keeps using ./locale (LOCALE) until W04; INTL_LOCALE.en is the same value.
export const LOCALES = ["he", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export type Direction = "rtl" | "ltr";

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_STORAGE_KEY = "whatsnext.locale";

export const DIRECTION: Readonly<Record<Locale, Direction>> = {
  he: "rtl",
  en: "ltr",
};
// Region Israel in both: a 24-hour clock, day before month, a week that starts on Sunday.
export const INTL_LOCALE: Readonly<Record<Locale, string>> = {
  he: "he-IL",
  en: "en-IL",
};

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" && (LOCALES as readonly string[]).includes(value)
  );
}

// Null when nothing usable is saved (no storage, no value, a bad value, or storage throws).
export function readDeviceLocale(
  storage: Pick<Storage, "getItem"> | null,
): Locale | null {
  if (storage === null) return null;
  try {
    const value = storage.getItem(LOCALE_STORAGE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

// False when the choice could not be kept; never throws itself.
export function writeDeviceLocale(
  storage: Pick<Storage, "setItem"> | null,
  locale: Locale,
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(LOCALE_STORAGE_KEY, locale);
    return true;
  } catch {
    return false;
  }
}
