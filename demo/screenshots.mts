// Pictures for the READMEs and the documentation, taken from the real app with synthetic clothes.
//   pnpm seed --email screenshots@garderobe.test && pnpm screenshots [screens] [themes]
// Needs the development database (docs/development/local-development.md) and a finished image: GARDEROBE_IMAGE=<image>.
// Writes docs/assets/screenshots/<language>/<screen>-<size>.webp and docs/assets/themes/<language>/<theme>-<mode>-<size>.webp.
// Today works without AI here. The words of Noise AI and of the rating come from a test provider, no model has written them.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import sharp from "sharp";
import { createTranslator } from "use-intl/core";
import { addDays } from "../lib/domain/day";
import { stack } from "../ops/stack.mjs";
import { startWithDevData } from "../tests/support/copy-dev-data.mts";
import { startMockProvider } from "../tests/support/mock-provider";
import { startMockWeather } from "../tests/support/mock-weather";
import { settled } from "../tests/support/settled";
import { THEME_IDS } from "../themes/registry";
import { renderCutout, renderPhoto } from "./render";
import { createWardrobe } from "./wardrobe";

const SIZES = { desktop: { width: 1440, height: 1000 }, mobile: { width: 390, height: 844 } } as const;
const LANGUAGES = ["en", "de"] as const;
const parts = process.argv.slice(2);
const wanted = (part: string) => !parts.length || parts.includes(part);

/** The demo pieces have German names. The English pictures show the same pieces with these names. */
const ENGLISH: Record<string, string> = {
  "Dunkelblaue Wollhose": "Navy wool trousers", "Feinstrickpullover in Off-White": "Off-white fine-knit sweater", "Grauer Rollkragenpullover": "Grey turtleneck",
  "Camelfarbener Cardigan": "Camel cardigan", "Weißes Hemd": "White shirt", "Blau gestreiftes Hemd": "Blue striped shirt", "Weißes T-Shirt": "White T-shirt",
  "Anthrazitfarbenes T-Shirt": "Charcoal T-shirt", "Kurze dunkelgrüne Regenjacke": "Short dark green rain jacket", "Langer grauer Wollmantel": "Long grey wool coat",
  "Marineblauer Blazer": "Navy blazer", "Olivgrüne Feldjacke": "Olive field jacket", "Schwarze Lederschuhe": "Black leather shoes", "Dunkelbraune Chelsea-Boots": "Dark brown Chelsea boots",
  "Weiße Sneaker": "White sneakers", "Dunkelgrüne Umhängetasche": "Dark green messenger bag", "Beige Chinohose": "Beige chinos", "Dunkle Jeans": "Dark jeans", "Bordeaux Midirock": "Burgundy midi skirt",
  "Cremefarbenes Kleid mit Blumenmuster": "Cream floral dress", "Karierter Wollschal in Bordeaux": "Burgundy checked wool scarf", "Braune Derby-Schuhe": "Brown derby shoes",
  "Brauner Ledergürtel": "Brown leather belt", "Hellblaue Bluse": "Light blue blouse", "Schwarzer Wollpullover": "Black wool sweater", "Off-white karierter Feinstrick-Cardigan": "Off-white checked cardigan",
  "Dunkelblaues Basic-Shirt": "Navy basic T-shirt", "Schwarzer Feinstrickpullover": "Black fine-knit sweater", "Bordeaux Minirock": "Burgundy mini skirt", "Schwarz gestreiftes Hemd": "Black striped shirt",
  "Grauer Feinstrick-Cardigan": "Grey fine-knit cardigan", "Beige Feldjacke": "Beige field jacket", "Rostrot gestreifter Wollschal": "Rust striped wool scarf", "Rostroter Strick-Rollkragenpullover": "Rust turtleneck",
  "Braune Chelsea-Boots": "Brown Chelsea boots", "Indigoblaue Jeans": "Indigo jeans", "Hellgrau gestreiftes Flanellhemd": "Light grey striped flannel shirt", "Schwarzes Kleid mit Blumenmuster": "Black floral dress",
  "Grauer Jeansrock": "Grey denim skirt", "Weiße Canvas-Sneaker": "White canvas sneakers", "Anthrazitfarbene Chinohose": "Charcoal chinos", "Graue Weite Hose": "Grey wide-leg trousers",
  "Blaue Seidenbluse": "Blue silk blouse", "Weißes Basic-Shirt": "White basic T-shirt", "Schwarze Weite Wollhose": "Black wide-leg wool trousers", "Bordeaux Oxford-Schuhe": "Burgundy Oxford shoes",
  "Off-white Wollpullover": "Off-white wool sweater", "Anthrazitfarbene Wollhose": "Charcoal wool trousers", "Schwarze Jeans": "Black jeans", "Petrol Regenjacke": "Petrol rain jacket",
  "Dunkelblaues Kleid mit Blumenmuster": "Navy floral dress", "Schwarzer Wollmantel": "Black wool coat", "Schwarze Canvastasche": "Black canvas bag", "Schwarze Anzughose": "Black suit trousers",
  "Grauer Leinensakko": "Grey linen blazer",
};
/** Types appear inside sentences of the app, for example "Put on the rain jacket in the morning". */
const TYPES: Record<string, string> = {
  Regenjacke: "rain jacket", Pullover: "sweater", Rollkragenpullover: "turtleneck", Mantel: "coat", Feldjacke: "field jacket", Hemd: "shirt", Bluse: "blouse", Stoffhose: "trousers", Stiefelette: "Chelsea boots",
};
/** Style words of the pieces, shown on the page of a piece. */
const STYLES: Record<string, string> = {
  bequem: "comfortable", klassisch: "classic", minimalistisch: "minimalist", praktisch: "practical", romantisch: "romantic", rustikal: "rustic", sportlich: "sporty", verspielt: "playful",
};
const WORDS = {
  en: {
    ask: "What should I wear to the exhibition tonight?",
    reply: "Keep it calm on top and let the colour of the shoes do the talking. The trousers are smart enough for the evening and warm enough for the way there.",
    title: "Calm with one accent", reason: "A light top, dark trousers and one warm tone.",
    summary: "A clear, calm look. The light sweater and the dark trousers give it structure.", note: "Works well together.",
    strengths: ["Clear contrast between top and trousers", "Shoes and trousers belong together"],
    detail: "Pleats · belt loops", first: "Roll up the sleeves once. The look becomes lighter.", second: "Add a coat with a clean line for the way there.", shoes: "leather shoes", top: "sweater", pants: "wool trousers",
    events: ["Team dinner", "Anna and Ben's wedding", "Concert"], outdoors: "Ceremony in the garden",
    seen: ["Long grey coat", "Off-white sweater", "Navy chinos", "Dark brown Chelsea boots", "Grey briefcase"],
    near: { title: "Almost like in the picture", reason: "Your grey coat and the light sweater carry the look. The trousers are wool instead of cotton, which suits the coat." },
    free: { title: "With a blazer instead of the coat", reason: "The same calm colours, a little lighter and for indoors." },
  },
  de: {
    ask: "Was ziehe ich heute Abend zur Ausstellung an?",
    reply: "Oben ruhig bleiben und die Farbe der Schuhe sprechen lassen. Die Hose ist schick genug für den Abend und warm genug für den Weg.",
    title: "Ruhig mit einem Akzent", reason: "Helles Oberteil, dunkle Hose und ein warmer Ton.",
    summary: "Ein klarer, ruhiger Look. Der helle Pullover und die dunkle Hose geben ihm Struktur.", note: "Passt gut zusammen.",
    strengths: ["Klarer Kontrast zwischen Oberteil und Hose", "Schuhe und Hose gehören zusammen"],
    detail: "Bundfalte · Gürtelschlaufen", first: "Krempel die Ärmel einmal um. Das macht den Look leichter.", second: "Nimm für den Weg einen Mantel mit klarer Linie dazu.", shoes: "Lederschuhe", top: "Pullover", pants: "Wollhose",
    events: ["Essen mit dem Team", "Hochzeit von Anna und Ben", "Konzert"], outdoors: "Trauung im Garten",
    seen: ["Langer grauer Mantel", "Off-white Pullover", "Dunkelblaue Chinohose", "Dunkelbraune Chelsea-Boots", "Graue Aktentasche"],
    near: { title: "Fast wie im Bild", reason: "Dein grauer Mantel und der helle Pullover tragen den Look. Die Hose ist aus Wolle statt aus Baumwolle, das passt gut zum Mantel." },
    free: { title: "Mit Blazer statt Mantel", reason: "Dieselben ruhigen Farben, etwas leichter und für drinnen." },
  },
};
type Language = keyof typeof WORDS;
type Size = keyof typeof SIZES;

const work = ".data/screenshots";
const [email, password] = readFileSync(".data/demo/screenshots.txt", "utf8").trim().split("\n");
const s = stack("garderobe-screenshots", 3350);
const sql = (query: string) => s.compose("exec", "-T", "postgresql", "sh", "-c",
  'printf %s "$1" | base64 -d | psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At', "sh", Buffer.from(query).toString("base64")).trim();
const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** One photo of a whole outfit: three drawn pieces next to each other. */
async function outfitPhoto() {
  const wardrobe = createWardrobe(60, 7);
  const place = async (key: string, left: number, top: number, width: number, height: number) => ({
    input: await sharp(await renderPhoto(wardrobe.find((g) => g.key === key)!)).resize(width, height, { fit: "cover" }).toBuffer(), left, top,
  });
  mkdirSync(work, { recursive: true });
  await sharp({ create: { width: 1000, height: 1500, channels: 3, background: "#d9d4cc" } })
    .composite([await place("pullover-offwhite", 60, 60, 880, 620), await place("hose-dunkelblau", 60, 700, 520, 740), await place("schuhe-derby-braun", 600, 700, 340, 740)])
    .jpeg({ quality: 90 }).toFile(`${work}/outfit.jpg`);
}

/** The picture of a look by somebody else: drawn clothes laid out on a table. One of them, the briefcase, is not in the demo closet. */
async function strangersLook() {
  const wardrobe = createWardrobe(60, 3);
  const place = async (key: string, left: number, top: number, width: number, height: number) => ({
    input: await sharp(await renderCutout(wardrobe.find((g) => g.key === key)!)).resize(width, height, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer(), left, top,
  });
  await sharp({ create: { width: 1000, height: 1400, channels: 3, background: "#cfc8bd" } })
    .composite([await place("mantel-grau", 40, 60, 520, 860), await place("d-0044-rundhals", 560, 70, 400, 400), await place("d-0057-hose", 600, 490, 320, 560), await place("stiefel-chelsea", 110, 1000, 340, 330), await place("d-0038-tasche", 580, 1090, 340, 240)])
    .jpeg({ quality: 90 }).toFile(`${work}/look.jpg`);
}

const provider = await startMockProvider({ port: 4010, host: "0.0.0.0" });
const weather = await startMockWeather(4011);
await outfitPhoto();
await strangersLook();
startWithDevData(s, `${work}/backup`);
const user = quoted(sql(`SELECT id FROM auth."user" WHERE email = ${quoted(email)}`));
const style = {
  styles: { Minimalist: "main", "Smart Casual": "main", Workwear: "often", Vintage: "some", Techwear: "avoid" },
  fitsTop: { regular: "like" }, fitsBottom: { straight: "like", wide: "some" }, metals: ["silver"], jewelry: "subtle", genres: ["Indie", "Post-Punk", "Jazz"],
};
sql(`UPDATE app.profiles SET display_name = 'Alex', style = ${quoted(JSON.stringify(style))}::jsonb, favorite_colors = '{dark_green,navy,off-white}' WHERE user_id = ${user};
  UPDATE auth."user" SET name = 'Alex' WHERE id = ${user};
  UPDATE app.items SET availability = 'laundry' WHERE user_id = ${user} AND name = 'Hellblaue Bluse';
  UPDATE app.outfits SET saved = true WHERE user_id = ${user};`);
const NO_PLANS = `UPDATE app.profiles SET week_occasions = '{}' WHERE user_id = ${user}; DELETE FROM app.day_plans WHERE user_id = ${user}; DELETE FROM app.trips WHERE user_id = ${user}`;
sql(NO_PLANS);
const appearance = (theme: string, mode: string) => sql(`UPDATE app.profiles SET theme_id = '${theme}', appearance_mode = '${mode}', theme_updated_at = now() WHERE user_id = ${user}`);

function speak(language: Language) {
  const words = WORDS[language];
  const name = (german: string) => (language === "en" ? ENGLISH[german] : german);
  sql([`UPDATE app.profiles SET locale = '${language}' WHERE user_id = ${user};`,
    ...Object.entries(ENGLISH).map(([de, en]) => `UPDATE app.items SET name = ${quoted(name(de))} WHERE user_id = ${user} AND name IN (${quoted(de)}, ${quoted(en)});`),
    ...Object.entries(TYPES).map(([de, en]) => `UPDATE app.items SET subcategory = ${quoted(language === "en" ? en : de)} WHERE user_id = ${user} AND subcategory IN (${quoted(de)}, ${quoted(en)});`),
    ...Object.entries(STYLES).map(([de, en]) => `UPDATE app.items SET style_tags = array_replace(style_tags, ${quoted(language === "en" ? de : en)}, ${quoted(language === "en" ? en : de)}) WHERE user_id = ${user};`)].join("\n"));
  const known = (value: unknown) => ({ value, certainty: value === null ? "unknown" : "recognized" });
  const piece = (category: string, kind: string, color: string, hex: string, [left, top, right, bottom]: number[]) => ({
    category: known(category), layer: known(category === "top" ? "mid" : null), subcategory: known(kind), color: known({ name: color, hex }), pattern: known("uni"), warmth: known(3), formality: known(3),
    ...Object.fromEntries(["secondaryColors", "printColors", "seasons", "styleTags"].map((key) => [key, known([])])),
    ...Object.fromEntries(["fit", "material", "waterproof", "length", "detail", "brand", "lettering"].map((key) => [key, known(null)])),
    box: { left, top, right, bottom },
  });
  const grade = (score: number | null) => ({ score, note: score === null ? "" : words.note });
  provider.setAnswer((data) => {
    if (data.task === "chat") {
      const itemIds = ["Feinstrickpullover in Off-White", "Dunkelblaue Wollhose", "Dunkelbraune Chelsea-Boots"].map((german) => data.pieces.find((p: { name?: string }) => p.name === name(german))?.id).filter(Boolean);
      return { reply: words.reply, looks: [{ itemIds, title: words.title, reason: words.reason }], keep: [], release: [], remember: null, brand: null };
    }
    if (data.task === "recreate") {
      const kinds: [string, string, string, string][] = [["outerwear", "Mantel", "grey", "#7C7C7C"], ["top", "Pullover", "off-white", "#EEE8DA"], ["pants", "Chino", "navy", "#1F2C4C"], ["shoes", "Stiefelette", "dark brown", "#4A3222"], ["accessory", "Aktentasche", "grey", "#77797C"]];
      const built = (texts: object, ...german: string[]) => ({
        idea: "", weakness: "", ...texts,
        parts: german.map((n, i) => ({ garment: i + 1, itemId: data.pieces.find((p: { name?: string }) => p.name === name(n))?.id ?? "", match: "close", note: "" })),
      });
      return {
        garments: words.seen.map((seen, i) => ({ name: seen, category: kinds[i][0], layer: kinds[i][0] === "top" ? "mid" : null, subcategory: (language === "en" && TYPES[kinds[i][1]]) || kinds[i][1], color: { name: kinds[i][2], hex: kinds[i][3] }, pattern: null })),
        looks: [built(words.near, "Langer grauer Wollmantel", "Feinstrickpullover in Off-White", "Dunkelblaue Wollhose", "Dunkelbraune Chelsea-Boots"), built(words.free, "Marineblauer Blazer", "Off-white Wollpullover", "Dunkle Jeans", "Braune Chelsea-Boots")],
      };
    }
    const garments = [
      piece("top", words.top, "off-white", "#EEE8DA", [60, 40, 940, 453]), piece("pants", words.pants, "navy", "#1F2C4C", [60, 467, 580, 960]), piece("shoes", words.shoes, "brown", "#5A3A26", [600, 467, 940, 960]),
    ];
    if (data.task === "scan") return { garments };
    if (data.task !== "rate") return null;
    return {
      overall: 8, summary: words.summary, strengths: words.strengths, alternative: null, shopping: null,
      criteria: { fit: grade(null), color: grade(9), layers: grade(7), shoes: grade(8), accessories: grade(6), occasion: grade(8), weather: grade(7), personal: grade(9), coherence: grade(8) },
      changes: [words.first, words.second].map((text) => ({ text, kind: "styling", outGarment: null, inItemId: null })),
      garments,
    };
  });
  return words;
}

async function shot(page: Page, file: string) {
  await page.mouse.move(0, 0); // no button looks different because the last click was there
  await settled(page);
  // Pictures below the screen load later, so only the visible ones count.
  await page.waitForFunction(() => [...document.images].every((i) => {
    const { top, bottom, left, right } = i.getBoundingClientRect();
    return !i.checkVisibility() || top >= innerHeight || bottom <= 0 || left >= innerWidth || right <= 0 || (i.complete && i.naturalWidth > 0);
  }));
  // Loaded is not yet painted. The focus ring after a click does not belong into the picture either.
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await Promise.all([...document.images].filter((i) => i.complete && i.naturalWidth > 0).map((i) => i.decode().catch(() => {})));
    await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)));
  });
  mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  const picture = await sharp(await page.screenshot()).webp({ quality: 82, effort: 6 }).toBuffer();
  writeFileSync(file, picture);
  console.log(`${file} ${Math.round(picture.length / 1024)} kB`);
}

const browser = await chromium.launch();
for (const language of LANGUAGES) {
  const t = createTranslator({ locale: language, messages: JSON.parse(readFileSync(`messages/${language}.json`, "utf8")) }) as (key: string, values?: Record<string, number>) => string;
  const words = speak(language);
  for (const size of Object.keys(SIZES) as Size[]) {
    const mobile = size === "mobile";
    const context = await browser.newContext({
      viewport: SIZES[size], deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, reducedMotion: "reduce", locale: language === "en" ? "en-GB" : "de-DE", timezoneId: "Europe/Berlin",
    });
    context.setDefaultTimeout(20_000);
    const page = await context.newPage();
    await page.addInitScript("globalThis.__name = (f) => f"); // tsx marks nested functions with this helper
    const go = async (path: string) => { await page.goto(s.url + path); await settled(page); };

    appearance("noise", "dark");
    await go("/anmelden");
    await page.getByLabel(t("auth.email")).fill(email);
    await page.getByLabel(t("auth.password"), { exact: true }).fill(password);
    await page.getByRole("button", { name: t("auth.signIn.submit") }).click();
    await page.waitForURL((u) => u.pathname === "/");

    if (wanted("screens")) {
      const screen = (name: string) => shot(page, `docs/assets/screenshots/${language}/${name}-${size}.webp`);
      if (!sql(`SELECT 1 FROM app.ai_settings WHERE user_id = ${user}`)) {
        await go("/einstellungen#ki");
        await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
        await page.getByRole("textbox", { name: t("settings.ai.apiKey") }).fill("sk-demo-0123456789-DEMO");
        await page.getByLabel(t("settings.ai.visionModel")).fill("mock-vision");
        await page.getByLabel(new RegExp(`^${t("settings.ai.textModel")}`)).fill("mock-text");
        await page.getByRole("button", { name: t("settings.ai.test") }).click();
        await page.getByText(new RegExp(`^${t("settings.ai.testVision")}: `)).waitFor();
        sql(`UPDATE app.ai_settings SET rerank_enabled = false WHERE user_id = ${user}`);
      }
      const pages = { today: "/", closet: "/schrank", outfits: "/outfits", statistics: "/schrank/statistik", "style-dna": "/stil", appearance: "/einstellungen/erscheinungsbild" };
      for (const [name, path] of Object.entries(pages)) {
        await go(path);
        await screen(name);
      }
      // The usual week and the planned looks are only for this picture, so that Today stays the same on every weekday.
      sql(`UPDATE app.profiles SET week_occasions = '{work,work,work,work,work,casual,dinner}' WHERE user_id = ${user}`);
      await go("/woche");
      await page.getByRole("button", { name: t("week.plan"), exact: true }).click();
      await page.getByText(t("week.state.planned"), { exact: true }).nth(6).waitFor();
      await screen("week");
      sql(NO_PLANS);
      await go("/spaeter?neu=reise");
      const from = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
      await page.getByRole("combobox", { name: t("places.search") }).fill("Berlin");
      await page.getByRole("listbox").getByRole("option").first().click();
      await page.getByLabel(t("trips.form.firstDay")).fill(addDays(from, 5));
      await page.getByLabel(t("trips.form.lastDay")).fill(addDays(from, 9));
      await page.getByText(t("trips.bags.cabin", { litres: 20 }), { exact: true }).last().click();
      await page.getByRole("button", { name: t("trips.form.submit"), exact: true }).click();
      await page.waitForURL(/\/reisen\/[0-9a-f-]{36}$/);
      await screen("trip");
      if (mobile) {
        await page.getByRole("button", { name: t("trips.view.list"), exact: true }).click();
        for (const row of [0, 1, 3]) await page.locator("main li label").filter({ visible: true }).nth(row).click();
        await page.getByRole("group", { name: t("trips.view.label") }).evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 76 }));
        await screen("packing-list");
      }
      // The trip stays, so that the page for later shows both.
      const look = (...german: string[]) => `(SELECT array_agg(id) FROM app.items WHERE user_id = ${user} AND name IN (${german.map((n) => quoted(language === "en" ? ENGLISH[n] : n)).join()}))`;
      const [dinner, wedding, concert] = words.events.map(quoted);
      sql(`INSERT INTO app.day_plans (user_id, day, occasion, evening_occasion, event, note, current_look) VALUES
        (${user}, '${addDays(from, 12)}', 'dinner', NULL, ${dinner}, '', ${look("Schwarzer Feinstrickpullover", "Graue Weite Hose", "Bordeaux Oxford-Schuhe")}),
        (${user}, '${addDays(from, 45)}', 'celebration', 'dinner', ${wedding}, ${quoted(words.outdoors)}, ${look("Marineblauer Blazer", "Weißes Hemd", "Dunkelblaue Wollhose", "Braune Derby-Schuhe")}),
        (${user}, '${addDays(from, 80)}', 'culture', NULL, ${concert}, '', NULL);
        UPDATE app.items SET availability = 'lent' WHERE user_id = ${user} AND name IN ('Marineblauer Blazer', 'Navy blazer')`);
      await go("/spaeter");
      await screen("events");
      sql(`UPDATE app.items SET availability = 'available' WHERE user_id = ${user} AND name IN ('Marineblauer Blazer', 'Navy blazer'); ${NO_PLANS}`);
      const trousers = sql(`UPDATE app.items SET detail = '${words.detail}' WHERE user_id = ${user} AND name = ${quoted(language === "en" ? "Navy wool trousers" : "Dunkelblaue Wollhose")} RETURNING id`).split("\n")[0];
      await go(`/schrank?teil=${trousers}`);
      await screen("item");
      sql(`UPDATE app.profiles SET onboarding = 'open' WHERE user_id = ${user}`);
      await go("/start/design");
      await screen("setup");
      sql(`UPDATE app.profiles SET onboarding = 'done' WHERE user_id = ${user}`);
      await go("/schrank?neu=1");
      await page.getByRole("link", { name: new RegExp(t("navigation.addSheet.scan")) }).click();
      await page.getByTestId("outfit-photo").setInputFiles(`${work}/outfit.jpg`);
      await page.getByRole("button", { name: t("products.scan.send") }).click();
      await page.getByRole("dialog").getByRole("group").nth(2).waitFor();
      await screen("scan");
      // Each size starts with an empty conversation and without earlier ratings.
      sql(`DELETE FROM app.chat_messages WHERE user_id = ${user}; DELETE FROM app.outfit_ratings WHERE user_id = ${user}`);
      await go("/noise");
      await page.getByLabel(t("noise.chat.message")).fill(words.ask);
      await page.getByRole("button", { name: t("noise.chat.send"), exact: true }).click();
      await page.getByRole("heading", { name: words.title }).waitFor();
      await screen("noise-ai");
      await go("/outfits/kritik");
      await page.locator("input[type=file]").setInputFiles(`${work}/outfit.jpg`);
      await page.getByText(t("vocabulary.occasions.culture"), { exact: true }).click();
      await page.getByRole("button", { name: t("outfits.critique.send") }).click();
      const summary = page.getByText(words.summary).first();
      await summary.waitFor();
      await settled(page);
      await summary.evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 220 }));
      await screen("rating");
      await go("/outfits/nachbauen");
      await page.getByTestId("look-picture").setInputFiles(`${work}/look.jpg`);
      await page.getByRole("button", { name: t("outfits.recreate.send") }).click();
      await page.getByRole("heading", { name: words.near.title }).waitFor();
      await page.getByText(t("outfits.recreate.more")).waitFor({ state: "detached" });
      await screen("recreate");
    }
    if (wanted("themes")) for (const theme of THEME_IDS) for (const mode of ["light", "dark"]) {
      appearance(theme, mode);
      await go("/");
      await shot(page, `docs/assets/themes/${language}/${theme}-${mode}-${size}.webp`);
    }
    await context.close();
  }
}
await browser.close();
await Promise.all([provider.close(), weather.close()]);
s.down();
