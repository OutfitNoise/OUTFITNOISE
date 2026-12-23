import { describe, expect, it } from "vitest";
import { translatorFor } from "@/i18n/translator";
import { checkedFindings, withChosen } from "@/lib/domain/inspiration";

const t = translatorFor("de");
const saw = (feature: string, value: string, pictures = 1) => ({ feature, value, pictures });

describe("findings from pictures", () => {
  it("become answers the profile knows; inventions and body data fall away", () => {
    const found = checkedFindings(t, [saw("fitsTop", "oversized", 9), saw("silhouettes", "Hauteng"), saw("fitsTop", "Oversized"), saw("weight", "80 kg"), saw("shareBodyData", "true"), saw("styles", "Cottagecore"), saw("colors", "Dunkelblau", 2)], {}, 3);
    expect(found).toEqual([
      { feature: "styles", label: "Stilrichtungen", value: "Cottagecore", pictures: 1, against: false },
      { feature: "colors", label: "Farben", value: "navy", pictures: 2, against: false },
      { feature: "fitsTop", label: "Passform oben", value: "Oversized", pictures: 3, against: false },
    ]);
  });
  it("skip what is known and point out what the person avoids", () => {
    const answers = { fitsTop: { Relaxed: "like", Slim: "avoid" }, metals: ["silver"] };
    expect(checkedFindings(t, [saw("fitsTop", "Relaxed"), saw("fitsTop", "Slim"), saw("metals", "silber"), saw("metals", "Gold")], answers, 1).map((f) => [f.value, f.against])).toEqual([["Slim", true], ["gold", false]]);
  });
});

describe("agreed findings", () => {
  it("join the answers without touching the others, and replace an avoided one", () => {
    const answers = { styles: { Punk: "main" }, fitsTop: { Slim: "avoid", Relaxed: "like" }, metals: ["silver"] };
    const chosen = [{ feature: "styles", value: "Rock" }, { feature: "fitsTop", value: "Slim" }, { feature: "metals", value: "gold" }];
    expect(withChosen(answers, chosen, "worn")).toEqual({ styles: { Punk: "main", Rock: "often" }, fitsTop: { Relaxed: "like", Slim: "like" }, metals: ["silver", "gold"] });
    expect(withChosen({}, [{ feature: "styles", value: "Rock" }], "liked")).toEqual({ styles: { Rock: "some" } });
  });
  it("are refused when they name no such question or option", () => {
    expect(withChosen({}, [{ feature: "shareBodyData", value: "true" }], "worn")).toBeNull();
    expect(withChosen({}, [{ feature: "silhouettes", value: "<b>" }], "worn")).toBeNull();
  });
});
