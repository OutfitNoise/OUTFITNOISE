import { describe, expect, it } from "vitest";
import { compareOn, swappedProfiles } from "../experiments/selection";

describe("the suggestion follows the person, not only its wording", () => {
  it("picks different clothes when only the style profile is swapped", () => {
    const result = swappedProfiles(30);
    // Both styles must be possible on every day, otherwise the comparison says nothing.
    expect(result.bothPossible).toBe(30);
    expect(result.contrastLoverGotMoreContrast).toBeGreaterThanOrEqual(29);
    expect(result.sameFavourite).toBeLessThanOrEqual(1);
  });
  it("beats the plain rules for a simulated person without losing the weather", () => {
    const { rules, personal } = compareOn(30);
    expect(personal.accepted).toBeGreaterThan(rules.accepted);
    expect(personal.warmthGap).toBeLessThanOrEqual(rules.warmthGap + 1);
  });
});
