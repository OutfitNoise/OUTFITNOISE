/**
 * A controllable OpenAI-compatible provider.
 *
 * In vitest: `const mock = await startMockProvider(); mock.setMode("429")`.
 * Standalone: `MOCK_PORT=4010 MOCK_HOST=192.168.1.20 npx tsx tests/support/mock-provider.ts`, then
 * `POST /__mode {"mode":"slow"}`, `GET /__requests` and `DELETE /__requests`.
 * The app never talks to loopback, so a browser test binds a private address and releases it in AI_ALLOWED_PRIVATE_HOSTS.
 */
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export const MOCK_MODES = [
  "ok", "slow", "401", "404", "429", "500", "invalid_json", "invalid_once", "invented_ids", "images_unsupported",
  "images_ignored", "no_json_schema", "redirect", "huge", "trickle", "breaks_off", "no_stream", "stream_ignored",
] as const;
export type MockMode = (typeof MOCK_MODES)[number];

export type MockRequest = {
  method: string;
  path: string;
  headers: IncomingMessage["headers"];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  hasImage: boolean;
  responseFormat: string | null;
};

export const INVENTED_ID = "00000000-0000-4000-8000-00000000dead";

const known = <T>(value: T, certainty = "recognized") => ({ value, certainty });
export const MOCK_ANALYSIS = {
  category: known("top"),
  layer: known("mid"),
  subcategory: known("Strickpullover"),
  color: known({ name: "Dunkelgrün", hex: "#1F4D3A" }),
  secondaryColors: known([]),
  printColors: known([]),
  fit: known("Regular", "estimated"),
  pattern: known("uni"),
  material: known("Wolle"),
  warmth: known(4, "estimated"),
  formality: known(3, "estimated"),
  waterproof: known(null, "unknown"),
  length: known("regular"),
  seasons: known(["herbst", "winter"], "estimated"),
  styleTags: known(["klassisch"], "estimated"),
  detail: known("Rundhals · gerippter Saum"),
};

const seen = (category: string, subcategory: string | null, name: string, hex: string, box: object | null, more: object = {}) => ({
  ...MOCK_ANALYSIS, category: known(category), layer: known(null, "unknown"), subcategory: known(subcategory, subcategory ? "recognized" : "unknown"),
  color: known({ name, hex }), detail: known(null, "unknown"), brand: known(null, "unknown"), box, ...more,
});
/** The places match `outfit.jpg` from the test pictures: pullover, trousers and shoes from top to bottom. */
export const MOCK_SCAN = {
  garments: [
    seen("top", "Strickpullover", "offwhite", "#EEE8DA", { left: 200, top: 50, right: 800, bottom: 400 }, { layer: known("mid"), brand: known("Vermutlich Teuer", "estimated") }),
    seen("pants", null, "dunkelblau", "#1F2C4C", { left: 300, top: 400, right: 700, bottom: 850 }),
    seen("shoes", "Sneaker", "rot", "#B5302C", { left: 300, top: 880, right: 700, bottom: 950 }, { brand: known("Laufgut") }),
  ],
};

/** The JSON object our prompts put into the user message. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function promptData(body: any): any {
  for (const message of body.messages ?? []) {
    if (message.role !== "user") continue;
    const text = typeof message.content === "string" ? message.content : message.content.find((p: { type: string }) => p.type === "text")?.text;
    try {
      return JSON.parse(text);
    } catch {
      // not a structured task
    }
  }
  return {};
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function answerFor(body: any, hasImage: boolean, mode: MockMode): string {
  const data = promptData(body);
  if (data.task === "rate") {
    const id = mode === "invented_ids" ? INVENTED_ID : (data.options[0]?.id ?? null);
    const criterion = { score: 7, note: "Stimmig." };
    return JSON.stringify({
      overall: 7,
      summary: "Der helle Pullover macht den Look ruhig, die roten Schuhe geben ihm Spannung.",
      criteria: {
        fit: { score: null, note: "Die Schuhe sind nicht im Bild." }, color: criterion, layers: criterion, shoes: criterion, accessories: criterion,
        occasion: criterion, weather: criterion, personal: criterion, coherence: criterion,
      },
      strengths: ["Ruhige Farben"],
      changes: [
        { text: "Tausche den Mantel gegen die kurze Jacke.", kind: "swap", outGarment: 1, inItemId: id },
        { text: "Krempel die Ärmel einmal um.", kind: "styling", outGarment: null, inItemId: null },
      ],
      alternative: mode === "invented_ids" ? { itemIds: [INVENTED_ID], reason: "Gibt es nicht." } : null,
      shopping: "Ein schmaler Ledergürtel würde den Look abschließen.",
      garments: MOCK_SCAN.garments,
    });
  }
  if (data.task === "compare") return JSON.stringify({ rows: data.candidates.map((_: number, i: number) => ({ row: i + 1, same: i ? null : 1, certain: !i })) });
  if (data.task === "looks") {
    type Piece = { id: string; category: string; layer?: string };
    const pieces = data.pieces as Piece[];
    const pinned = pieces.filter((p) => data.pinned.includes(p.id));
    // Pieces of one position. A pinned piece is the only one there. A pullover is worn alone if no other top is free.
    const of = (category: string) => {
      const fixed = pinned.filter((p) => p.category === category);
      if (fixed.length) return fixed;
      const all = pieces.filter((p) => p.category === category), base = all.filter((p) => p.layer !== "mid");
      return base.length ? base : all;
    };
    const [tops, bottoms, shoes, outer] = [of("top"), of("pants"), of("shoes"), of("outerwear")];
    // The next round goes on where the last one stopped.
    const looks = [0, 1, 2].map((n) => n + data.shown.length).map((n) => ({
      itemIds: [...new Set([...data.pinned, ...[tops, bottoms, shoes, ...(data.weather && n % 3 < 2 ? [outer] : [])].flatMap((list) => (list.length ? [list[n % list.length].id] : []))])],
      title: ["Ruhig und klar", "Neu gemischt", "Mal lauter"][n % 3], reason: `Die Farben passen zusammen, Idee ${n + 1}.`,
    }));
    if (mode === "invented_ids") return JSON.stringify({ looks: [{ itemIds: [INVENTED_ID], title: "Erfunden", reason: "Gibt es nicht." }] });
    return JSON.stringify({ looks });
  }
  if (data.task === "recreate") {
    type Piece = { id: string; category: string; layer?: string };
    const garment = (name: string, category: string, color: [string, string], more: object = {}) => ({ name, category, layer: null, subcategory: null, color: { name: color[0], hex: color[1] }, pattern: null, ...more });
    const garments = [
      garment("Heller Strickpullover", "top", ["offwhite", "#EEE8DA"], { layer: "mid", subcategory: "Strickpullover" }), garment("Dunkelblaue Hose", "pants", ["dunkelblau", "#1F2C4C"]),
      garment("Rote Sneaker", "shoes", ["rot", "#B5302C"], { subcategory: "Sneaker" }), garment("Silberne Kette", "accessory", ["silber", "#C0C0C0"], { subcategory: "Kette" }),
    ];
    const of = (category: string) => (data.pieces as Piece[]).filter((p) => p.category === category);
    const [tops, bottoms, shoes] = [of("top"), of("pants"), of("shoes")];
    const looks = [0, 1].map((n) => ({
      idea: "Hell über dunkel, rote Schuhe.",
      parts: [tops, bottoms, shoes].flatMap((list, i) => (list.length ? [{ garment: i + 1, itemId: list[n % list.length].id, match: n ? "similar" : "close", note: n ? "Etwas anderer Ton" : "" }] : [])),
      weakness: "", title: ["Nah am Bild", "Etwas freier"][n], reason: "Helles Oberteil und dunkle Hose wie im Bild.",
    }));
    if (mode === "invented_ids") return JSON.stringify({ garments, looks: [{ ...looks[0], parts: [{ garment: 1, itemId: INVENTED_ID, match: "close", note: "" }] }] });
    return JSON.stringify({ garments, looks });
  }
  if (data.task === "week") {
    type Piece = { id: string; category: string; layer?: string };
    const of = (category: string) => (data.pieces as Piece[]).filter((p) => p.category === category && p.layer !== "mid").map((p) => p.id);
    const used = (data.fixed as { itemIds: string[] }[]).flatMap((d) => d.itemIds).concat(data.days.flatMap((d: { pinned: string[] }) => d.pinned));
    const [tops, bottoms, shoes] = [of("top"), of("pants"), of("shoes")];
    const free = tops.filter((id) => !used.includes(id));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const looks = data.days.map((d: any, i: number) => ({
      day: d.day, itemIds: [d.pinned.find((id: string) => tops.includes(id)) ?? free[(i + d.before.length) % free.length] ?? tops[0], bottoms[(i + d.before.length) % bottoms.length], shoes[(d.day + d.before.length) % shoes.length]],
      title: `Tag ${d.day}`, reason: `Passt zu ${d.occasion}.`,
    }));
    if (mode === "invented_ids") return JSON.stringify({ looks: [{ day: data.days[0].day, itemIds: [INVENTED_ID], title: "Erfunden", reason: "Gibt es nicht." }] });
    return JSON.stringify({ looks });
  }
  if (data.task === "inspiration") return JSON.stringify({
    findings: [
      { feature: "fitsTop", value: "oversized", pictures: 99 }, { feature: "colors", value: "Schwarz", pictures: 2 }, { feature: "styles", value: "Punk", pictures: 1 },
      { feature: "silhouettes", value: "Erfunden", pictures: 1 }, { feature: "weight", value: "80 kg", pictures: 1 },
    ],
    notes: ["Mag weite Hosen zu kurzen Jacken."],
  });
  if (data.task === "chat") {
    type Garment = { id: string; category: string; layer: string | null; name?: string; subcategory: string | null };
    const teile = data.pieces as Garment[];
    const says = (part: string) => data.message.includes(part);
    // Swapping changes one garment; everything else builds a new look around what stays.
    const same = (a: Garment, b: Garment) => a.category === b.category && a.layer === b.layer;
    const old = teile.find((t) => t.id === data.swap);
    const spare = old && teile.find((t) => same(t, old) && !data.current.includes(t.id));
    const look: string[] = data.swap ? data.current.flatMap((id: string) => (id === data.swap ? (spare?.id ?? []) : id)) : [...data.keep];
    if (!data.swap) for (const category of ["top", "pants", "shoes"]) {
      if (teile.some((t) => look.includes(t.id) && t.category === category)) continue;
      const free = teile.filter((t) => t.category === category && (category !== "top" || t.layer !== "outer"));
      const next = free.find((t) => !data.current.includes(t.id)) ?? free[0];
      if (next) look.push(next.id);
    }
    const wanted = !says("Warum") && !says("Marke") && !says("nie ");
    return JSON.stringify({
      reply: says("Warum") ? "Weil die ruhigen Farben den Schuhen Platz lassen." : "Ich bleibe bei ruhigen Farben und lasse die Schuhe sprechen.",
      looks: mode === "invented_ids" ? [{ itemIds: [INVENTED_ID], title: "Erfunden", reason: "Gibt es nicht." }] : wanted ? [{ itemIds: look, title: "Ruhig mit Akzent", reason: "Helles Oberteil, dunkle Hose." }] : [],
      keep: [], release: [],
      remember: says("nie ") ? "Trägt nie enge Hosen." : null,
      brand: says("Marke") && teile[0] ? { itemId: teile[0].id, brand: "Laufgut" } : null,
    });
  }
  if (data.task === "scan") return JSON.stringify(MOCK_SCAN);
  if (data.task === "describe") return JSON.stringify(MOCK_ANALYSIS);
  return hasImage && mode !== "images_ignored" ? "Red" : "ready";
}

/** `slowMs`: the pause of "slow". `trickleMs`: the pause of "trickle" after each finished object of an answer. */
export async function startMockProvider(options: { port?: number; host?: string; mode?: MockMode; slowMs?: number; trickleMs?: number } = {}) {
  const { port = 0, host = "127.0.0.1", slowMs = 30_000, trickleMs = 3_000 } = options;
  let mode: MockMode = options.mode ?? "ok";
  let requests: MockRequest[] = [];
  let completions = 0;
  let search: { output: unknown[]; usage?: object } = { output: [] };
  let picture: Buffer | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let answer: ((data: any) => object | null | Promise<object | null>) | null = null;
  /** Sign-ins at OpenRouter that the person allowed: code to challenge. A code works once. */
  const codes = new Map<string, string>();
  const closing = new AbortController();

  const json = (response: ServerResponse, status: number, value: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };
  const refuse = (response: ServerResponse, status: number, message: string) => json(response, status, { error: { message } });

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = raw ? JSON.parse(raw) : null;
    const path = request.url ?? "/";

    if (path === "/__mode") {
      if (!MOCK_MODES.includes(body?.mode)) return refuse(response, 400, "unknown mode");
      mode = body.mode;
      completions = 0;
      return json(response, 200, { mode });
    }
    if (path === "/__requests") {
      if (request.method === "DELETE") requests = [];
      return json(response, 200, { count: requests.length, requests });
    }

    const hasImage = raw.includes('"image_url"');
    const responseFormat: string | null = body?.response_format?.type ?? null;
    requests.push({ method: request.method ?? "", path, headers: request.headers, body, hasImage, responseFormat });

    if (mode === "slow") await sleep(slowMs, undefined, { signal: closing.signal });
    // Echoes request details like careless real servers do; none of this may surface in our errors.
    if (mode === "401") return refuse(response, 401, `Incorrect API key provided: ${request.headers.authorization}`);
    if (mode === "404") return refuse(response, 404, `The model \`${body?.model}\` does not exist`);
    if (mode === "429") return refuse(response, 429, "Rate limit reached");
    if (mode === "500") return refuse(response, 500, `Internal error while processing ${raw.slice(0, 500)}`);
    if (mode === "redirect") {
      response.writeHead(307, { location: `http://${host}:${(server.address() as AddressInfo).port}/elsewhere` });
      return response.end();
    }
    if (mode === "huge") {
      response.writeHead(200, { "content-type": "application/json" });
      for (let i = 0; i < 80 && !response.destroyed; i++) {
        response.write("x".repeat(64 * 1024));
        await sleep(1);
      }
      return response.end();
    }

    if (path.endsWith("/auth/keys")) {
      const fits = body?.code_challenge_method === "S256" && codes.get(body.code) === createHash("sha256").update(String(body.code_verifier)).digest("base64url");
      codes.delete(body?.code);
      return fits ? json(response, 200, { key: `sk-or-mock-${randomUUID()}` }) : refuse(response, 403, "Invalid code or code_verifier");
    }
    if (path.endsWith("/models")) return json(response, 200, { object: "list", data: [{ id: "mock-vision" }, { id: "mock-text" }] });
    if (path.endsWith("/responses")) {
      if (mode === "images_unsupported" && raw.includes("search_content_types")) return refuse(response, 400, "Image results are not supported.");
      return json(response, 200, { status: "completed", usage: { input_tokens: 900, output_tokens: 50 }, ...search });
    }
    if (path.endsWith("/images/edits") || path.endsWith("/images")) {
      if (!picture) return refuse(response, 400, "Transparent background is not supported for this model.");
      return json(response, 200, { created: 0, data: [{ b64_json: picture.toString("base64") }], usage: { input_tokens: 300, output_tokens: 1000 } });
    }
    if (!path.endsWith("/chat/completions")) return refuse(response, 404, "Not found");
    if (mode === "images_unsupported" && hasImage) return refuse(response, 400, "This model does not support image input.");
    if (mode === "no_stream" && body.stream) return refuse(response, 400, "Your organization must be verified to stream this model.");
    if (mode === "no_json_schema" && responseFormat) return refuse(response, 400, "response_format is not supported by this model");

    completions++;
    const broken = mode === "invalid_json" || (mode === "invalid_once" && completions === 1);
    const own = await answer?.(promptData(body));
    const content = broken ? "Gern! Hier ist das Ergebnis: {kaputt" : own ? JSON.stringify(own) : answerFor(body, hasImage, mode);
    const usage = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 };
    if (body.stream && mode !== "stream_ignored") {
      response.writeHead(200, { "content-type": "text/event-stream" });
      const event = (delta: object, more: object = {}) => response.write(`data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", created: 0, model: body.model, choices: [{ index: 0, delta, finish_reason: null }], ...more })}\n\n`);
      // Cut in the middle of words and right behind every object, like real answers.
      const parts = content.match(/[^}]{1,40}\}?/g) ?? [];
      for (const [i, part] of parts.entries()) {
        event({ content: part });
        if (!part.endsWith("}") || i >= parts.length - 2) continue;
        if (mode === "trickle") await sleep(trickleMs, undefined, { signal: closing.signal });
        if (mode === "breaks_off") return void setTimeout(() => response.destroy(), 50);
      }
      event({}, { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
      if (body.stream_options?.include_usage) event({}, { choices: [], usage });
      return response.end("data: [DONE]\n\n");
    }
    return json(response, 200, {
      id: "mock",
      object: "chat.completion",
      created: 0,
      model: body.model,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage,
    });
  };

  const server = createServer((request, response) => {
    handle(request, response).catch(() => response.destroy());
  });
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  const { port: boundPort } = server.address() as AddressInfo;

  return {
    port: boundPort,
    baseUrl: `http://${host}:${boundPort}/v1`,
    get requests() {
      return requests;
    },
    /** What the person does on the page of OpenRouter. Gives the address it leads back to, or the code it shows without one. */
    allowOpenRouter(authorizeUrl: string): string {
      const asked = new URL(authorizeUrl).searchParams;
      const code = randomUUID();
      codes.set(code, asked.get("code_challenge")!);
      const back = asked.get("callback_url");
      return back ? `${back}?${new URLSearchParams({ code, state: asked.get("state")! })}` : code;
    },
    /** What `/responses` answers. */
    setSearch(next: typeof search) {
      search = next;
    },
    /** The edited picture. Null: the model cannot do it. */
    setPicture(next: Buffer | null) {
      picture = next;
    },
    /** Own answers by the data of the prompt, also later. Null: the usual one. */
    setAnswer(next: typeof answer) {
      answer = next;
    },
    setMode(next: MockMode) {
      mode = next;
      requests = [];
      completions = 0;
    },
    async close() {
      closing.abort();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
export type MockProvider = Awaited<ReturnType<typeof startMockProvider>>;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { MOCK_PORT, MOCK_HOST, MOCK_MODE, MOCK_SLOW_MS } = process.env;
  const mock = await startMockProvider({
    port: Number(MOCK_PORT ?? 4010),
    host: MOCK_HOST ?? "127.0.0.1",
    mode: MOCK_MODES.find((candidate) => candidate === MOCK_MODE),
    slowMs: MOCK_SLOW_MS ? Number(MOCK_SLOW_MS) : undefined,
  });
  console.log(`mock provider on ${mock.baseUrl}`);
}
