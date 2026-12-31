// Runs the real docker-compose.coolify.yml locally, with two changes in a test copy: the Coolify-only option exclude_from_hc is
// removed and the web port is published on this machine. Values that Coolify generates are random test values here.
//   node ops/stack.mjs up|down|env [project] [port]
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { COOLIFY, normaliseCoolify } from "../ci/compose-check.mjs";

export function stack(project = "garderobe-test", port = 3300, image = process.env.GARDEROBE_IMAGE ?? "garderobe:0.1.0") {
  const dir = `.data/stack/${project}`;
  const [file, envFile] = [`${dir}/compose.yaml`, `${dir}/.env`];
  const read = () => Object.fromEntries(readFileSync(envFile, "utf8").split("\n").filter(Boolean).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1)]; }));
  const write = (values) => writeFileSync(envFile, Object.entries(values).map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });
  const prepare = (values = {}) => {
    mkdirSync(dir, { recursive: true });
    const copy = normaliseCoolify(readFileSync(COOLIFY, "utf8"))
      .replace(/    expose:\r?\n      - "3000"\r?\n/, `    ports:\n      - "127.0.0.1:${port}:3000"\n    extra_hosts:\n      - "host.docker.internal:host-gateway"\n`)
      .replace("      MEDIA_ROOT: /data/media\n", '      MEDIA_ROOT: /data/media\n      WEATHER_URL: "${WEATHER_URL:-}"\n      WEATHER_ARCHIVE_URL: "${WEATHER_ARCHIVE_URL:-}"\n      GEOCODING_URL: "${GEOCODING_URL:-}"\n      CHATGPT_AUTH_URL: "${CHATGPT_AUTH_URL:-}"\n      CHATGPT_API_URL: "${CHATGPT_API_URL:-}"\n      OPENROUTER_URL: "${OPENROUTER_URL:-}"\n');
    if (!copy.includes("ports:") || !copy.includes("WEATHER_URL")) throw new Error(`${COOLIFY} no longer matches the test copy`);
    writeFileSync(file, copy);
    const secret = () => randomBytes(32).toString("hex");
    const key = () => randomBytes(32).toString("base64");
    const fresh = {
      GARDEROBE_IMAGE: image, SERVICE_URL_GARDEROBE_3000: `http://localhost:${port}`, SERVICE_USER_POSTGRES: "setup_admin", SERVICE_PASSWORD_64_PGADMIN: secret(),
      SERVICE_PASSWORD_64_APPDB: secret(), SERVICE_PASSWORD_64_AUTHDB: secret(), SERVICE_PASSWORD_64_AUTHSECRET: secret(), SERVICE_PASSWORD_64_SETUP: secret(),
      SERVICE_REALBASE64_32_AIKEY: key(), SERVICE_REALBASE64_32_MEDIAKEY: key(), AI_ALLOWED_PRIVATE_HOSTS: "host.docker.internal:4010,host.docker.internal:4012",
      WEATHER_URL: "http://host.docker.internal:4011", WEATHER_ARCHIVE_URL: "http://host.docker.internal:4011", GEOCODING_URL: "http://host.docker.internal:4011",
      CHATGPT_AUTH_URL: "http://host.docker.internal:4012", CHATGPT_API_URL: "http://host.docker.internal:4012/v1", OPENROUTER_URL: "http://host.docker.internal:4010",
    };
    write({ ...fresh, ...(existsSync(envFile) ? read() : {}), ...values });
  };
  const compose = (...args) => execFileSync("docker", ["compose", "-p", project, "--env-file", envFile, "-f", file, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26 });
  return {
    url: `http://localhost:${port}`, prepare, compose, env: read,
    up: () => compose("up", "-d", "--wait", "garderobe"),
    down: () => compose("down", "-v", "--remove-orphans"),
    id: (service) => compose("ps", "-aq", service).trim(),
  };
}

if (process.argv[1]?.endsWith("stack.mjs")) {
  const [, , command, project, port] = process.argv;
  const s = stack(project, port ? Number(port) : undefined);
  s.prepare();
  if (command === "up") { s.up(); console.log(`running on ${s.url}`); } else if (command === "down") { s.down(); console.log("stopped and removed"); }
}
