import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

/** Decodes a base64 key and insists on exactly 32 bytes. A wrong key must stop the app, never be replaced. */
function key32(name: string): Buffer {
  const raw = required(name).trim();
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32 || key.toString("base64").replace(/=+$/, "") !== raw.replace(/=+$/, "")) {
    throw new Error(`${name} must be base64 for exactly 32 bytes`);
  }
  return key;
}

/** `NAME` is the current key (version NAME_VERSION, default 1); `NAME_PREVIOUS` is "version:base64" for rotation. */
function keyring(name: string): Keyring {
  const current = Number(process.env[`${name}_VERSION`] || "1");
  const keys = new Map<number, Buffer>([[current, key32(name)]]);
  const previous = process.env[`${name}_PREVIOUS`];
  if (previous) {
    const [version, raw] = previous.split(/:(.*)/s);
    const key = Buffer.from(raw ?? "", "base64");
    if (!Number.isInteger(Number(version)) || key.length !== 32) {
      throw new Error(`${name}_PREVIOUS must look like "1:<base64 of 32 bytes>"`);
    }
    keys.set(Number(version), key);
  }
  return { current, keys };
}

export type Keyring = { current: number; keys: Map<number, Buffer> };

let cached: ReturnType<typeof load> | undefined;

function load() {
  return {
    baseUrl: required("BETTER_AUTH_URL").replace(/\/+$/, ""),
    authSecret: required("BETTER_AUTH_SECRET"),
    setupToken: required("SETUP_TOKEN"),
    aiKeys: keyring("ENCRYPTION_KEY"),
    mediaKeys: keyring("MEDIA_ENCRYPTION_KEY"),
    mediaRoot: required("MEDIA_ROOT"),
    mediaQuotaBytes: Number(process.env.MEDIA_QUOTA_MB || "2048") * 1024 * 1024,
    db: { host: required("DB_HOST"), port: Number(required("DB_PORT")), database: required("DB_NAME") },
    appDb: { user: required("DB_USER"), password: required("DB_PASSWORD") },
    authDb: { user: required("AUTH_DB_USER"), password: required("AUTH_DB_PASSWORD") },
    poolMax: Number(process.env.DB_POOL_MAX || "10"),
    smtpUrl: process.env.SMTP_URL || undefined,
    mailFrom: process.env.MAIL_FROM || undefined,
    aiAllowedPrivateHosts: (process.env.AI_ALLOWED_PRIVATE_HOSTS || "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
    weatherUrl: process.env.WEATHER_URL || "https://api.open-meteo.com",
    /** The weather of the same days last year, for a journey that is further away than any forecast. */
    weatherArchiveUrl: process.env.WEATHER_ARCHIVE_URL || "https://archive-api.open-meteo.com",
    geocodingUrl: process.env.GEOCODING_URL || "https://photon.komoot.io",
    /** Where the ChatGPT plan signs in and answers. Only tests point somewhere else. */
    chatgpt: { authUrl: process.env.CHATGPT_AUTH_URL || "https://auth.openai.com", apiUrl: process.env.CHATGPT_API_URL || "https://api.openai.com/v1" },
    /** Where a person signs in at OpenRouter. Only tests point somewhere else. */
    openRouterUrl: process.env.OPENROUTER_URL || "https://openrouter.ai",
    /** Set while the image is built. Missing in development and in own builds. */
    version: process.env.APP_VERSION || undefined,
    updateCheck: process.env.UPDATE_CHECK !== "false",
    bgRemovalUrl: process.env.BG_REMOVAL_URL || undefined,
    defaultAi:
      process.env.DEFAULT_AI_ENABLED === "true" && process.env.DEFAULT_AI_BASE_URL
        ? {
            baseUrl: process.env.DEFAULT_AI_BASE_URL,
            apiKey: process.env.DEFAULT_AI_API_KEY || "",
            visionModel: process.env.DEFAULT_AI_VISION_MODEL || "",
            textModel: process.env.DEFAULT_AI_TEXT_MODEL || "",
          }
        : undefined,
  };
}

/** Lazy so that `next build` needs no secrets. */
export function env() {
  return (cached ??= load());
}
