import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** Open-Meteo lookalike for the 07:12 morning: 6° and rain, 19° at noon, dry exhibition evening. `state.down` breaks it. */
export async function startMockWeather(port: number) {
  const state = { down: false, calls: 0 };
  const server = createServer((request, response) => {
    state.calls++;
    if (state.down) { response.writeHead(503); response.end(); return; }
    response.setHeader("content-type", "application/json");
    if (request.url!.startsWith("/v1/search")) {
      response.end(JSON.stringify({ results: [{ name: "Berlin", admin1: "Berlin", country: "Deutschland", latitude: 52.52, longitude: 13.41, timezone: "Europe/Berlin" }] }));
      return;
    }
    const start = new Date(Date.now() - 86_400_000);
    const time: string[] = [], temperature: number[] = [], rain: number[] = [];
    for (let d = 0; d < 4; d++) {
      const day = new Date(start.getTime() + d * 86_400_000).toISOString().slice(0, 10);
      for (let h = 0; h < 24; h++) {
        time.push(`${day}T${String(h).padStart(2, "0")}:00`);
        temperature.push(h < 11 ? 6 : h < 17 ? 19 : 15);
        rain.push(h < 11 ? 0.8 : 0);
      }
    }
    const zero = time.map(() => 5);
    response.end(JSON.stringify({ timezone: "Europe/Berlin", hourly: { time, temperature_2m: temperature, apparent_temperature: temperature, precipitation: rain, precipitation_probability: rain.map((r) => (r ? 90 : 0)), wind_speed_10m: zero } }));
  });
  await new Promise<void>((done) => server.listen(port, "0.0.0.0", done));
  return { state, port: (server.address() as AddressInfo).port, close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }) };
}
