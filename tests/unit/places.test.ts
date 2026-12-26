import { describe, expect, it } from "vitest";
import { isGermanPostcode, readPlaces } from "@/lib/domain/places";

const at = (properties: object, longitude = 13.38123, latitude = 52.53456) => ({ geometry: { coordinates: [longitude, latitude] }, properties });
const postcode = (name: string, city: string, countrycode: string) => at({ type: "other", osm_key: "place", osm_value: "postcode", name, city, country: countrycode, countrycode });
const titles = (features: unknown[], query: string) => readPlaces({ features }, query).map((p) => p.title);

describe("readPlaces", () => {
  it("answers a German postcode with Germany first and never with the same number overseas", () => {
    expect(isGermanPostcode(" 10115 ")).toBe(true);
    expect(isGermanPostcode("1010")).toBe(false);
    const features = [postcode("10115", "New York", "US"), postcode("10115", "Tallinn", "EE"), postcode("10115", "Berlin", "DE"), postcode("10115", "Berlin", "DE"), postcode("10117", "Berlin", "DE")];
    expect(titles(features, "10115")).toEqual(["10115 Berlin", "10115 Tallinn"]);
    // Somebody who lives there still finds it when nothing in Europe carries the number.
    expect(titles([postcode("90210", "Beverly Hills", "US")], "90210")).toEqual(["90210 Beverly Hills"]);
  });

  it("finds a town by its postcode without the shops in it, and in other spellings", () => {
    const shop = at({ type: "house", osm_key: "shop", osm_value: "clothes", name: "Mode", street: "Kaufingerstraße", housenumber: "22", postcode: "80331", city: "München", countrycode: "DE" });
    expect(titles([shop, postcode("80331", "München", "DE")], "80331 München")).toEqual(["80331 München"]);
    expect(titles([postcode("00-950", "Warschau", "PL")], "00950")).toEqual(["00-950 Warschau"]);
    expect(titles([postcode("SW1A 1AA", "London", "GB")], "sw1a 1aa")).toEqual(["SW1A 1AA London"]);
  });

  it("finds an address but keeps only its town and a rough position", () => {
    const house = at({ type: "house", osm_key: "office", osm_value: "company", name: "Firma", street: "Invalidenstraße", housenumber: "43", postcode: "10115", city: "Berlin", country: "Deutschland", countrycode: "DE" });
    expect(readPlaces({ features: [house, house] }, "invalidenstrasse 43 berlin")).toEqual([{ name: "Berlin", title: "Invalidenstraße 43", detail: "10115 Berlin, Deutschland", latitude: 52.53, longitude: 13.38 }]);
  });

  it("tells places of the same name apart and puts Europe before the rest, but not before the best known one", () => {
    const city = (name: string, state: string, countrycode: string) => at({ type: "city", osm_key: "place", osm_value: "city", name, state, country: countrycode, countrycode });
    expect(readPlaces({ features: [city("New York", "", "US"), city("New York", "Texas", "US"), city("New York", "England", "GB")] }, "New York").map((p) => p.detail)).toEqual(["US", "England, GB", "Texas, US"]);
  });

  it("skips what it cannot read", () => {
    expect(titles([null, {}, at({ type: "city", osm_key: "place", name: "Berlin" }, 999), at({ type: "country", osm_key: "place", name: "Frankreich" }), at({ type: "other", osm_key: "waterway", name: "Berlin" })], "Berlin")).toEqual([]);
    expect(() => readPlaces("<html>", "Berlin")).toThrow();
  });
});
