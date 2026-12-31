import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** Open-Meteo and Photon lookalike for the 07:12 morning: 6° and rain, 19° at noon, dry exhibition evening. Last year was dry with 24° all day. `state.down` breaks it. */
export async function startMockWeather(port: number) {
  const state = { down: false, calls: 0, searches: [] as Record<string, string>[], /** Questions about the weather, in their order. */ asked: [] as Record<string, string>[] };
  const server = createServer((request, response) => {
    state.calls++;
    if (state.down) { response.writeHead(503); response.end(); return; }
    response.setHeader("content-type", "application/json");
    if (request.url!.startsWith("/api/")) {
      const query = new URL(request.url!, "http://localhost").searchParams;
      state.searches.push(Object.fromEntries(query));
      const place = (properties: object, longitude: number, latitude: number) => ({ type: "Feature", geometry: { type: "Point", coordinates: [longitude, latitude] }, properties });
      const code = (city: string, country: string, countrycode: string, longitude: number, latitude: number) => place({ type: "other", osm_key: "place", osm_value: "postcode", name: "10115", city, country, countrycode }, longitude, latitude);
      const features = query.get("q") !== "10115" ? [place({ type: "city", osm_key: "place", osm_value: "city", name: "Berlin", country: "Deutschland", countrycode: "DE" }, 13.41, 52.52), place({ type: "city", osm_key: "place", osm_value: "town", name: "Berlin", state: "New Hampshire", country: "Vereinigte Staaten von Amerika", countrycode: "US" }, -71.18, 44.47)]
        : query.get("countrycode") === "DE" ? [code("Berlin", "Deutschland", "DE", 13.38123, 52.53456)] : [code("New York", "Vereinigte Staaten von Amerika", "US", -74, 40.7), code("Tallinn", "Estland", "EE", 24.78, 59.43)];
      response.end(JSON.stringify({ features }));
      return;
    }
    const { pathname, searchParams } = new URL(request.url!, "http://localhost");
    state.asked.push({ path: pathname, ...Object.fromEntries(searchParams) });
    const isArchive = pathname === "/v1/archive";
    const DAY = 86_400_000;
    // Like the real service: the archive knows no future, and no forecast is longer than sixteen days.
    const [from, to] = isArchive ? [Date.parse(searchParams.get("start_date")!), Date.parse(searchParams.get("end_date")!)] : [Date.now() - DAY, Date.now() + (Number(searchParams.get("forecast_days") ?? 7) - 1) * DAY];
    if (isArchive ? to > Date.now() || to < from : Number(searchParams.get("forecast_days")) > 16) { response.writeHead(400); response.end(JSON.stringify({ error: true, reason: "Out of range" })); return; }
    const time: string[] = [], temperature: number[] = [], rain: number[] = [];
    for (let at = from; at <= to; at += DAY) {
      const day = new Date(at).toISOString().slice(0, 10);
      for (let h = 0; h < 24; h++) {
        time.push(`${day}T${String(h).padStart(2, "0")}:00`);
        temperature.push(isArchive ? 24 : h < 11 ? 6 : h < 17 ? 19 : 15);
        rain.push(!isArchive && h < 11 ? 0.8 : 0);
      }
    }
    const zero = time.map(() => 5);
    response.end(JSON.stringify({ timezone: "Europe/Berlin", hourly: { time, temperature_2m: temperature, apparent_temperature: temperature, precipitation: rain, wind_speed_10m: zero, ...(!isArchive && { precipitation_probability: rain.map((r) => (r ? 90 : 0)) }) } }));
  });
  await new Promise<void>((done) => server.listen(port, "0.0.0.0", done));
  return { state, port: (server.address() as AddressInfo).port, close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }) };
}
