import { describe, expect, it } from "vitest";
import { isolate, ltr } from "./bidi";

describe("bidi", () => {
  it("isolate wraps in FSI and PDI", () => {
    expect(isolate("x")).toBe("\u2068x\u2069");
  });
  it("ltr wraps in LRI and PDI", () => {
    expect(ltr("16:00–17:15")).toBe("\u2066" + "16:00–17:15" + "\u2069");
  });
});
