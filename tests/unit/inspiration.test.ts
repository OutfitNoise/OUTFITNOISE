import { describe, expect, it } from "vitest";
import { translatorFor } from "@/i18n/translator";
import { checkedFindings, withChosen } from "@/lib/domain/inspiration";

const t = translatorFor("de");
const saw = (feature: string, value: string, pictures = 1) => ({ feature, value, pictures });

describe("findings from pictures", () => {
  it("become answers the profile knows; inventions and body data fall away", () => {
    const found = checkedFindings(t, [saw("fits", "oversized", 9), saw("fits", "Hauteng"), saw("fits", "Oversized"), saw("weight", "80 kg"), saw("shareBodyData", "true"), saw("styles", "Cottagecore"), saw("colors", "Dunkelblau", 2)], {}, 3);
    expect(found).toEqual([
      { feature: "styles", label: "Stilrichtungen", value: "Cottagecore", pictures: 1, against: false },
      { feature: "colors", label: "Farben", value: "navy", pictures: 2, against: false },
      { feature: "fits", label: "Passform", value: "Oversized", pictures: 3, against: false },
    ]);
  });
  it("skip what is known and point out what the person avoids", () => {
    const answers = { fits: { Baggy: "like", Slim: "avoid" }, metals: ["silver"] };
    expect(checkedFindings(t, [saw("fits", "Baggy"), saw("fits", "Slim"), saw("metals", "silber"), saw("metals", "Gold")], answers, 1).map((f) => [f.value, f.against])).toEqual([["Slim", true], ["gold", false]]);
  });
});

describe("agreed findings", () => {
  it("join the answers without touching the others, and replace an avoided one", () => {
    const answers = { styles: { Punk: "main" }, fits: { Slim: "avoid", Baggy: "like" }, metals: ["silver"] };
    const chosen = [{ feature: "styles", value: "Rock" }, { feature: "fits", value: "Slim" }, { feature: "metals", value: "gold" }];
    expect(withChosen(answers, chosen, "worn")).toEqual({ styles: { Punk: "main", Rock: "often" }, fits: { Baggy: "like", Slim: "like" }, metals: ["silver", "gold"] });
    expect(withChosen({}, [{ feature: "styles", value: "Rock" }], "liked")).toEqual({ styles: { Rock: "some" } });
  });
  it("are refused when they name no such question or option", () => {
    expect(withChosen({}, [{ feature: "shareBodyData", value: "true" }], "worn")).toBeNull();
    expect(withChosen({}, [{ feature: "fits", value: "<b>" }], "worn")).toBeNull();
  });
});
