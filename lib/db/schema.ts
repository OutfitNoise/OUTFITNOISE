// Types for queries. The SQL in db/migrations is the source of truth; tests/db/schema-drift.test.ts compares both.
import type { Formats } from "@/i18n/format";
import { sql } from "drizzle-orm";
import {
  bigint, boolean, customType, date, doublePrecision, integer, jsonb, pgSchema, primaryKey, real, smallint, text,
  timestamp, uuid,
} from "drizzle-orm/pg-core";
import type { ProductFacts } from "@/lib/domain/product";
import type { Candidate } from "@/lib/domain/product-search";
import type { ItemCategory, Availability, Crop, Provenance, SecondaryColor, Slot } from "@/lib/domain/types";
import type { BagId, TripWeather } from "@/lib/domain/trip";
import type { Forecast, ManualWeather } from "@/lib/domain/weather";
import type { ChatData } from "@/lib/domain/chat";
import type { AnswerFeedback } from "@/lib/domain/feedback";
import type { StoredRating } from "@/lib/domain/rating";
import type { Facts } from "@/lib/domain/recognize";
import type { Answers } from "@/lib/domain/style-profile";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const ts = (name: string) => timestamp(name, { withTimezone: true });

const authSchema = pgSchema("auth");
const app = pgSchema("app");

export const user = authSchema.table("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  role: text().$type<"operator" | "member">().notNull().default("member"),
  createdAt: ts("createdAt").notNull().defaultNow(),
  updatedAt: ts("updatedAt").notNull().defaultNow(),
});
export const session = authSchema.table("session", {
  id: text().primaryKey(),
  expiresAt: ts("expiresAt").notNull(),
  token: text().notNull(),
  createdAt: ts("createdAt").notNull().defaultNow(),
  updatedAt: ts("updatedAt").notNull().defaultNow(),
  ipAddress: text(),
  userAgent: text(),
  userId: text().notNull(),
});
export const account = authSchema.table("account", {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: text().notNull(),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: ts("accessTokenExpiresAt"),
  refreshTokenExpiresAt: ts("refreshTokenExpiresAt"),
  scope: text(),
  password: text(),
  createdAt: ts("createdAt").notNull().defaultNow(),
  updatedAt: ts("updatedAt").notNull().defaultNow(),
});
export const verification = authSchema.table("verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: ts("expiresAt").notNull(),
  createdAt: ts("createdAt").notNull().defaultNow(),
  updatedAt: ts("updatedAt").notNull().defaultNow(),
});
export const rateLimit = authSchema.table("rateLimit", {
  id: text().primaryKey(),
  key: text().notNull(),
  count: integer().notNull(),
  lastRequest: bigint({ mode: "number" }).notNull(),
});
export const setupState = authSchema.table("setup_state", {
  singleton: boolean().primaryKey().default(true),
  consumedAt: ts("consumed_at"),
});
export const invitation = authSchema.table("invitation", {
  id: uuid().primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull(),
  note: text(),
  locale: text(),
  createdBy: text("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  revokedAt: ts("revoked_at"),
});

const userId = () => text("user_id").notNull();

export const schemaMigrations = app.table("schema_migrations", {
  version: text().primaryKey(),
  checksum: text().notNull(),
  appliedAt: ts("applied_at").notNull().defaultNow(),
});
export const profiles = app.table("profiles", {
  userId: text("user_id").primaryKey(),
  displayName: text("display_name").notNull().default(""),
  locationName: text("location_name"),
  latitude: doublePrecision(),
  longitude: doublePrecision(),
  timezone: text().notNull().default("Europe/Berlin"),
  styleText: text("style_text").notNull().default(""),
  styleTags: text("style_tags").array().notNull().default([]),
  favoriteColors: text("favorite_colors").array().notNull().default([]),
  contrast: smallint().notNull().default(0),
  neverTerms: text("never_terms").array().notNull().default([]),
  commute: text().$type<"bike" | "walk" | "transit" | "car">().notNull().default("walk"),
  defaultOccasion: text("default_occasion").notNull().default("casual"),
  /** One occasion per weekday, Monday first. Empty: every day has the default one. */
  weekOccasions: text("week_occasions").array().notNull().default([]),
  storeRatingPhotos: boolean("store_rating_photos").notNull().default(false),
  style: jsonb().$type<Answers>().notNull().default({}),
  onboarding: text().$type<"open" | "later" | "done">().notNull().default("open"),
  onboardingStep: smallint("onboarding_step").notNull().default(0),
  shareBodyData: boolean("share_body_data").notNull().default(false),
  learningEnabled: boolean("learning_enabled").notNull().default(true),
  /** A language of i18n/config.ts. */
  locale: text().notNull().default("en"),
  formats: jsonb().$type<Formats>().notNull().default({}),
  /** A theme of themes/registry.ts. Never read by anything that recommends clothes. */
  themeId: text("theme_id").notNull().default("noise"),
  appearanceMode: text("appearance_mode").$type<"light" | "dark" | "system">().notNull().default("dark"),
  themeUpdatedAt: ts("theme_updated_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const items = app.table("items", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  uploadKey: uuid("upload_key"),
  name: text().notNull().default(""),
  category: text().$type<ItemCategory>().notNull(),
  layer: text().$type<"base" | "mid">(),
  subcategory: text(),
  colorName: text("color_name"),
  colorHex: text("color_hex"),
  secondaryColors: jsonb("secondary_colors").$type<SecondaryColor[]>().notNull().default([]),
  printColors: jsonb("print_colors").$type<SecondaryColor[]>().notNull().default([]),
  pattern: text(),
  material: text(),
  fit: text(),
  warmth: smallint(),
  formality: smallint(),
  waterproof: boolean(),
  length: text().$type<"short" | "regular" | "long">(),
  seasons: text().array().notNull().default([]),
  styleTags: text("style_tags").array().notNull().default([]),
  detail: text(),
  notes: text(),
  provenance: jsonb().$type<Provenance>().notNull().default({}),
  brand: text(),
  shopUrl: text("shop_url"),
  lettering: text(),
  size: text(),
  product: jsonb().$type<ProductFacts>(),
  crop: jsonb().$type<Crop>(),
  availability: text().$type<Availability>().notNull().default("available"),
  neverWear: boolean("never_wear").notNull().default(false),
  priceCents: integer("price_cents"),
  analysisStatus: text("analysis_status").$type<"none" | "queued" | "running" | "done" | "failed">().notNull().default("none"),
  analysisError: text("analysis_error"),
  version: integer().notNull().default(1),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const itemPairs = app.table("item_pairs", {
  userId: userId(),
  itemA: uuid("item_a").notNull(),
  itemB: uuid("item_b").notNull(),
  relation: text().$type<"fits_over" | "not_over" | "never_together">().notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.itemA, t.itemB] })]);
export const outfits = app.table("outfits", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  comboKey: text("combo_key").notNull(),
  title: text(),
  source: text().$type<"suggestion" | "manual">().notNull(),
  saved: boolean().notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export const outfitItems = app.table("outfit_items", {
  userId: userId(),
  outfitId: uuid("outfit_id").notNull(),
  itemId: uuid("item_id").notNull(),
  slot: text().$type<Slot>().notNull(),
}, (t) => [primaryKey({ columns: [t.outfitId, t.itemId] })]);
export const outfitFeedback = app.table("outfit_feedback", {
  userId: userId(),
  outfitId: uuid("outfit_id").notNull(),
  verdict: smallint().$type<-1 | 1>().notNull(),
  reasons: text().array().notNull().default([]),
  note: text().notNull().default(""),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.outfitId] })]);
export const wearLog = app.table("wear_log", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  outfitId: uuid("outfit_id").notNull(),
  wornOn: date("worn_on").notNull(),
  occasion: text(),
  createdAt: ts("created_at").notNull().defaultNow(),
});
/** Single garments confirmed as worn after a rating. */
export const itemWears = app.table("item_wears", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  itemId: uuid("item_id").notNull(),
  ratingId: uuid("rating_id"),
  wornOn: date("worn_on").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export const dayPlans = app.table("day_plans", {
  userId: userId(),
  day: date().notNull(),
  /** Null: the occasion that is usual for this weekday. */
  occasion: text(),
  eveningOccasion: text("evening_occasion"),
  note: text().notNull().default(""),
  /** What the day is about, such as "Wedding". It makes the day an event: it can lie far ahead, and the app leaves its look alone. */
  event: text(),
  pinnedItemId: uuid("pinned_item_id"),
  manualWeather: jsonb("manual_weather").$type<ManualWeather>(),
  /** What the person chose. It always goes before the plan of the app. */
  currentLook: uuid("current_look").array(),
  /** What the app proposed when it planned the week. */
  plannedLook: uuid("planned_look").array(),
  aiLooks: jsonb("ai_looks").$type<{ itemIds: string[]; title: string; reason: string }[]>(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.day] })]);
export const dailyExclusions = app.table("daily_exclusions", {
  userId: userId(),
  day: date().notNull(),
  itemId: uuid("item_id").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.day, t.itemId] })]);
export const learnedPreferences = app.table("learned_preferences", {
  userId: userId(),
  key: text().notNull(),
  weight: real().notNull(),
  evidence: integer().notNull().default(1),
  confirmed: boolean().notNull().default(false),
  muted: boolean().notNull().default(false),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.key] })]);
export const memories = app.table("memories", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  text: text().notNull(),
  validUntil: date("valid_until"),
  muted: boolean().notNull().default(false),
  confirmed: boolean().notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const chatMessages = app.table("chat_messages", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  requestKey: uuid("request_key").notNull(),
  role: text().$type<"person" | "noise">().notNull(),
  text: text().notNull(),
  data: jsonb().$type<ChatData>().notNull().default({}),
  feedback: jsonb().$type<AnswerFeedback>(),
  createdAt: ts("created_at").notNull().default(sql`clock_timestamp()`),
});
export const sightings = app.table("sightings", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  itemId: uuid("item_id"),
  verdict: text().$type<"same" | "other" | "ignore">().notNull(),
  facts: jsonb().$type<Facts>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export const productSearches = app.table("product_searches", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  itemId: uuid("item_id"),
  query: text().notNull(),
  options: text().notNull(),
  candidates: jsonb().$type<Candidate[]>().notNull(),
  comparedWith: text("compared_with"),
  rejected: boolean().notNull().default(false),
  createdAt: ts("created_at").notNull().default(sql`clock_timestamp()`),
});
export const forecasts = app.table("forecasts", {
  userId: text("user_id").primaryKey(),
  latitude: doublePrecision().notNull(),
  longitude: doublePrecision().notNull(),
  fetchedAt: ts("fetched_at").notNull(),
  data: jsonb().$type<Forecast>().notNull(),
});
export const trips = app.table("trips", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  place: text().notNull(),
  latitude: doublePrecision().notNull(),
  longitude: doublePrecision().notNull(),
  firstDay: date("first_day").notNull(),
  lastDay: date("last_day").notNull(),
  bag: text().$type<BagId>().notNull(),
  washes: boolean().notNull().default(false),
  /** What most days are for. The usual week at home does not count on a journey. */
  occasion: text().notNull(),
  weather: jsonb().$type<TripWeather>(),
  /** The last attempt, also when no service answered. */
  weatherAt: ts("weather_at"),
  /** The bag was packed for the forecast of every day, or the person decided that it stays as it is. */
  settled: boolean().notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
/** A garment of the closet or own words, never both. */
export const tripItems = app.table("trip_items", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  tripId: uuid("trip_id").notNull(),
  itemId: uuid("item_id"),
  label: text(),
  count: smallint().notNull().default(1),
  packed: boolean().notNull().default(false),
  /** The person put it on the list. The app never takes it off again. */
  byHand: boolean("by_hand").notNull().default(false),
  createdAt: ts("created_at").notNull().default(sql`clock_timestamp()`),
});
export const aiSettings = app.table("ai_settings", {
  userId: text("user_id").primaryKey(),
  baseUrl: text("base_url").notNull(),
  visionModel: text("vision_model").notNull().default(""),
  textModel: text("text_model").notNull().default(""),
  imageModel: text("image_model").notNull().default(""),
  keyLast4: text("key_last4"),
  rerankEnabled: boolean("rerank_enabled").notNull().default(false),
  looksPhotos: boolean("looks_photos").notNull().default(false),
  productSearch: boolean("product_search").notNull().default(true),
  searchUsed: boolean("search_used").notNull().default(false),
  searchCountry: text("search_country").notNull().default("DE"),
  access: text().$type<"key" | "chatgpt">().notNull().default("key"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const chatgptAccounts = app.table("chatgpt_accounts", {
  userId: text("user_id").primaryKey(),
  state: text().$type<"connected" | "expired" | "disconnected">().notNull(),
  clientId: text("client_id").notNull(),
  subject: text().notNull(),
  visionModel: text("vision_model").notNull().default(""),
  textModel: text("text_model").notNull().default(""),
  ciphertext: bytea(),
  iv: bytea(),
  authTag: bytea("auth_tag"),
  keyVersion: integer("key_version"),
  expiresAt: ts("expires_at"),
  renewingUntil: ts("renewing_until"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const aiCredentials = app.table("ai_credentials", {
  userId: text("user_id").primaryKey(),
  boundBaseUrl: text("bound_base_url").notNull(),
  ciphertext: bytea().notNull(),
  iv: bytea().notNull(),
  authTag: bytea("auth_tag").notNull(),
  keyVersion: integer("key_version").notNull(),
});
export const aiUsage = app.table("ai_usage", {
  userId: userId(),
  bucket: text().notNull(),
  windowStart: ts("window_start").notNull(),
  count: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.bucket, t.windowStart] })]);
export const analysisJobs = app.table("analysis_jobs", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  itemId: uuid("item_id").notNull(),
  itemVersion: integer("item_version").notNull(),
  status: text().$type<"queued" | "running" | "done" | "failed">().notNull().default("queued"),
  attempts: integer().notNull().default(0),
  leaseUntil: ts("lease_until"),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export const outfitRatings = app.table("outfit_ratings", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  requestKey: uuid("request_key").notNull(),
  /** An occasion of ours as its id, or the words of the person. */
  occasion: text().notNull(),
  note: text(),
  status: text().$type<"running" | "done" | "failed">().notNull().default("running"),
  result: jsonb().$type<StoredRating>(),
  errorCode: text("error_code"),
  providerHost: text("provider_host").notNull(),
  model: text().notNull(),
  photoStored: boolean("photo_stored").notNull().default(false),
  feedback: jsonb().$type<AnswerFeedback>(),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export const media = app.table("media", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userId(),
  itemId: uuid("item_id"),
  ratingId: uuid("rating_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export const mediaVariants = app.table("media_variants", {
  userId: userId(),
  mediaId: uuid("media_id").notNull(),
  variant: text().$type<"full" | "card" | "thumb" | "cutout">().notNull(),
  fileName: text("file_name").notNull(),
  mime: text().notNull(),
  bytes: integer().notNull(),
  width: integer().notNull(),
  height: integer().notNull(),
  aiEdited: boolean("ai_edited").notNull().default(false),
  keyVersion: integer("key_version").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.mediaId, t.variant] })]);
export const mediaGc = app.table("media_gc", {
  fileName: text("file_name").primaryKey(),
  queuedAt: ts("queued_at").notNull().defaultNow(),
});
