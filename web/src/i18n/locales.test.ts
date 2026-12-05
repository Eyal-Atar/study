import { describe, expect, it } from "vitest";
import { LOCALE } from "./locale";
import {
  DEFAULT_LOCALE,
  DIRECTION,
  INTL_LOCALE,
  isLocale,
  LOCALE_STORAGE_KEY,
  LOCALES,
  readDeviceLocale,
  writeDeviceLocale,
} from "./locales";

describe("locale constants", () => {
  it("lists he and en, defaults to en", () => {
    expect([...LOCALES]).toEqual(["he", "en"]);
    expect(DEFAULT_LOCALE).toBe("en");
    expect(LOCALE_STORAGE_KEY).toBe("whatsnext.locale");
  });
  it("maps direction and Intl locale", () => {
    expect(DIRECTION).toEqual({ he: "rtl", en: "ltr" });
    expect(INTL_LOCALE).toEqual({ he: "he-IL", en: "en-IL" });
  });
  it("keeps the new English the same format as the old one", () => {
    expect(INTL_LOCALE.en).toBe(LOCALE);
  });
});

describe("isLocale", () => {
  it("accepts only exact locale codes", () => {
    expect(isLocale("he")).toBe(true);
    expect(isLocale("en")).toBe(true);
    for (const bad of ["fr", "HE", null, 1]) expect(isLocale(bad)).toBe(false);
  });
});

describe("readDeviceLocale", () => {
  it("returns the saved locale", () => {
    expect(readDeviceLocale({ getItem: () => "he" })).toBe("he");
  });
  it("returns null for no value, a bad value, no storage, or a throwing storage", () => {
    expect(readDeviceLocale({ getItem: () => null })).toBeNull();
    expect(readDeviceLocale({ getItem: () => "fr" })).toBeNull();
    expect(readDeviceLocale(null)).toBeNull();
    expect(
      readDeviceLocale({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBeNull();
  });
});

describe("writeDeviceLocale", () => {
  it("writes under the storage key and returns true", () => {
    const calls: [string, string][] = [];
    expect(
      writeDeviceLocale({ setItem: (k, v) => void calls.push([k, v]) }, "he"),
    ).toBe(true);
    expect(calls).toEqual([["whatsnext.locale", "he"]]);
  });
  it("returns false without throwing", () => {
    expect(writeDeviceLocale(null, "he")).toBe(false);
    expect(
      writeDeviceLocale(
        {
          setItem: () => {
            throw new Error("full");
          },
        },
        "en",
      ),
    ).toBe(false);
  });
});
