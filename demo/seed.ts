/**
 * Fills one test account with the synthetic demo wardrobe. Every garment and photo is generated, none is real.
 *   pnpm seed [--items 60] [--email demo@garderobe.test] [--photos]      photos only, without cutouts
 * The generated password is written to .data/demo/login.txt (ignored by Git), never to the terminal.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { deleteAccount } from "@/lib/auth/delete-account";
import { authPool, appPool } from "@/lib/db/pools";
import { items, outfitItems, outfits, profiles, wearLog, dayPlans } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { comboKey, slotOf, type Slot } from "@/lib/domain/types";
import { processCutout, processPhoto, type Picture } from "@/lib/media/process";
import { storePictures } from "@/lib/media/store";
import { getProfile, localDay } from "@/lib/server/profile";
import { photoCrop, renderCutout, renderPhoto } from "./render";
import { createWardrobe, type DemoItem } from "./wardrobe";

const { values } = parseArgs({ options: { items: { type: "string", default: "60" }, email: { type: "string", default: "demo@garderobe.test" }, photos: { type: "boolean", default: false } } });
const email = values.email;
if (!email.endsWith(".test")) throw new Error("The demo account needs an address that ends with .test");

const password = randomBytes(12).toString("base64url");
const userId = `demo-${randomBytes(8).toString("hex")}`;
const auth = authPool();
const { rows: previous } = await auth.query(`SELECT id FROM auth."user" WHERE email = $1`, [email]);
for (const { id } of previous) await deleteAccount(id);
await auth.query(`INSERT INTO auth."user" (id, name, email, role) VALUES ($1, 'Demo', $2, CASE WHEN EXISTS (SELECT 1 FROM auth."user" WHERE role = 'operator') THEN 'member' ELSE 'operator' END)`, [userId, email]);
await auth.query(`INSERT INTO auth.account (id, "accountId", "providerId", "userId", password) VALUES ($1, $2, 'credential', $2, $3)`, [randomBytes(16).toString("hex"), userId, await hashPassword(password)]);
await auth.query("UPDATE auth.setup_state SET consumed_at = coalesce(consumed_at, now())");

await runAsUser(userId, async (tx) => {
  await getProfile(tx, userId);
  await tx.update(profiles).set({ displayName: "Demo", commute: "bike", locationName: "Berlin", latitude: 52.52, longitude: 13.41, favoriteColors: ["dunkelgrün"], defaultOccasion: "client", onboarding: "done" }).where(eq(profiles.userId, userId));
});

const wardrobe = createWardrobe(Number(values.items), 7);
const idOf = new Map<string, string>();
async function add(item: DemoItem, index: number) {
  // A few items stay plain photos on purpose, because the app must look right without a cutout.
  const plain = values.photos || index % 8 === 7;
  const cutout = plain ? null : await processCutout(await renderCutout(item));
  const pictures: Picture[] = [...(await processPhoto(await renderPhoto(item))), ...(cutout ? [cutout] : [])];
  const availability = item.key === "mantel-grau" ? "laundry" : item.key === "schuhe-schwarz" ? "lent" : "available";
  const id = await storePictures(userId, pictures, async (tx) => {
    const [row] = await tx.insert(items).values({
      userId, availability, crop: photoCrop(item), createdAt: new Date(Date.now() - (30 + ((index * 7) % 400)) * 86_400_000),
      name: item.name, category: item.category, layer: item.layer, subcategory: item.subcategory, colorName: item.colorName, colorHex: item.colorHex?.toLowerCase() ?? null,
      secondaryColors: item.secondaryColors, pattern: item.pattern, material: item.material, warmth: item.warmth, formality: item.formality,
      waterproof: item.waterproof, length: item.length, seasons: item.seasons, styleTags: item.styleTags, detail: item.detail,
      provenance: item.provenance, neverWear: item.neverWear, priceCents: item.priceCents,
    }).returning({ id: items.id });
    return { owner: { itemId: row.id }, result: row.id };
  });
  idOf.set(item.key, id);
}
for (let i = 0; i < wardrobe.length; i += 8) {
  await Promise.all(wardrobe.slice(i, i + 8).map((item, j) => add(item, i + j)));
  if (i % 80 === 0) console.log(`${Math.min(i + 8, wardrobe.length)} / ${wardrobe.length}`);
}

await runAsUser(userId, async (tx) => {
  const { timezone } = await getProfile(tx, userId);
  const free = wardrobe.filter((g) => g.key !== "schuhe-schwarz");
  for (let n = 0; n < 12; n++) {
    const look = (["bottom", "top", "shoes"] satisfies Slot[]).map((slot, s) => {
      const pool = free.filter((g) => slotOf(g) === slot).slice(0, 8);
      return { slot, itemId: idOf.get(pool[(n * 3 + s) % pool.length].key)! };
    });
    const [outfit] = await tx.insert(outfits).values({ userId, comboKey: comboKey(look.map((l) => l.itemId)), source: "suggestion" }).onConflictDoNothing().returning();
    if (!outfit) continue;
    await tx.insert(outfitItems).values(look.map((l) => ({ userId, outfitId: outfit.id, ...l })));
    await tx.insert(wearLog).values({ userId, outfitId: outfit.id, wornOn: localDay(timezone, -2 - n * 3), occasion: "work" });
  }
  await tx.insert(dayPlans).values({
    userId, day: localDay(timezone), occasion: "client", eveningOccasion: "culture", pinnedItemId: idOf.get("hose-dunkelblau"),
    manualWeather: { morning: 6, midday: 19, evening: 14, rain: true, wind: false },
  });
});
mkdirSync(".data/demo", { recursive: true });
const loginFile = `.data/demo/${email === "demo@garderobe.test" ? "login" : email.split("@")[0]}.txt`;
writeFileSync(loginFile, `${email}\n${password}\n`, { mode: 0o600 });
console.log(`Synthetic wardrobe ready for ${email}. The password is in ${loginFile}`);
await Promise.all([auth.end(), appPool().end()]);
