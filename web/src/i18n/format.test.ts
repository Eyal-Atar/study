import { describe, expect, it } from "vitest";
import { ltr } from "./bidi";
import {
  formatDate,
  formatDay,
  formatDayLong,
  formatTime,
  formatTimeRange,
} from "./format";
import type { Locale } from "./locales";

const tz = "Asia/Jerusalem";
const at = new Date("2027-01-17T07:00:00Z");
const both: Locale[] = ["en", "he"];

describe("formatTime", () => {
  it("is 24-hour in both languages", () => {
    for (const l of both) {
      expect(formatTime(at, l, tz)).toBe("09:00");
      expect(formatTime(new Date("2027-01-17T22:05:00Z"), l, tz)).toBe("00:05");
    }
  });
});

describe("day and date", () => {
  it("formats English", () => {
    expect(formatDay(at, "en", tz)).toBe("Sun, 17 January");
    expect(formatDayLong(at, "en", tz)).toBe("Sunday, 17 January");
    expect(formatDate(at, "en", tz)).toBe("17 January 2027");
  });
  it("formats Hebrew", () => {
    const day = formatDay(at, "he", tz);
    expect(day).toContain("17 בינואר");
    expect(day.startsWith("יום א")).toBe(true);
    const long = formatDayLong(at, "he", tz);
    expect(long).toContain("יום ראשון");
    expect(long).toContain("17 בינואר");
    expect(formatDate(at, "he", tz)).toContain("17 בינואר 2027");
  });
});

describe("formatTimeRange", () => {
  it("is an LTR-isolated range with an en dash", () => {
    const end = new Date("2027-01-17T07:45:00Z");
    for (const l of both)
      expect(formatTimeRange(at, end, l, tz)).toBe(ltr("09:00–09:45"));
  });
});

describe("script purity and defaults", () => {
  it("has no Latin letters in Hebrew and no Hebrew in English", () => {
    const end = new Date("2027-01-17T07:45:00Z");
    const he = [
      formatTime(at, "he", tz),
      formatDay(at, "he", tz),
      formatDayLong(at, "he", tz),
      formatDate(at, "he", tz),
      formatTimeRange(at, end, "he", tz),
    ];
    const en = [
      formatTime(at, "en", tz),
      formatDay(at, "en", tz),
      formatDayLong(at, "en", tz),
      formatDate(at, "en", tz),
      formatTimeRange(at, end, "en", tz),
    ];
    for (const s of he) expect(s).not.toMatch(/[A-Za-z]/);
    for (const s of en) expect(s).not.toMatch(/[֐-׿]/);
  });
  it("does not throw without a time zone", () => {
    for (const l of both) expect(() => formatDay(at, l)).not.toThrow();
  });
});
