import { describe, expect, it } from "vitest";
import { addressOf } from "@/lib/domain/day";
import { canReturn, isDue, reservedFrom, type Reserved } from "@/lib/domain/events";

const wedding: Reserved = { event: "Wedding", day: "2027-02-14", itemIds: ["suit", "shirt"] };
const dinner: Reserved = { event: "Dinner", day: "2027-02-12", itemIds: ["shirt"] };

describe("the pieces an event needs", () => {
  it("are named in the seven days before it, not on the day itself and not earlier", () => {
    const on = (day: string) => reservedFrom([wedding], day, ["suit", "jeans"])?.itemIds ?? null;
    expect([on("2027-02-06"), on("2027-02-07"), on("2027-02-13"), on("2027-02-14"), on("2027-02-15")]).toEqual([null, ["suit"], ["suit"], null, null]);
  });

  it("belong to the next event that needs them, whatever the order", () => {
    expect(reservedFrom([wedding, dinner], "2027-02-10", ["shirt"])?.event).toBe("Dinner");
    expect(reservedFrom([wedding, dinner], "2027-02-10", ["suit"])?.event).toBe("Wedding");
    expect(reservedFrom([wedding, dinner], "2027-02-10", ["jeans"])).toBeNull();
  });
});

it("reminds of a lent piece two weeks before and of the laundry five days before", () => {
  expect([15, 14, 6, 5, 1].map((ahead) => [isDue("lent", ahead), isDue("laundry", ahead)])).toEqual([[false, false], [true, false], [true, false], [true, true], [true, true]]);
});

it("counts on a piece coming back only while there is time for it, also over the end of a year", () => {
  expect(["2026-12-31", "2027-01-01", "2027-01-02"].map((day) => canReturn("2026-12-31", day))).toEqual([false, false, true]);
});

it("gives every day the address it has everywhere else", () => {
  expect([-1, 0, 1, 2].map((ahead) => addressOf("2027-02-14", ahead))).toEqual([null, "/", "/?tag=morgen", "/?tag=2027-02-14"]);
});
