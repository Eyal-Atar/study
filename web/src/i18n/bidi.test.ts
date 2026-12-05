import { describe, expect, it } from "vitest";
import { isolate, ltr } from "./bidi";

describe("bidi", () => {
  it("isolate wraps in FSI and PDI", () => {
    expect(isolate("x")).toBe("⁨x⁩");
  });
  it("ltr wraps in LRI and PDI", () => {
    expect(ltr("16:00–17:15")).toBe("⁦" + "16:00–17:15" + "⁩");
  });
});
