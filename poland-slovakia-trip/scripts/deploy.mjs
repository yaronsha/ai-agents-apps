// Deploys the worker and the app, and sets Cloudflare up on the first run: the KV namespace, the
// push keys and the Pages project. The deploy workflow runs it after the build; every run is safe
// to repeat, since what already exists is kept.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { webcrypto } from "node:crypto";

const ROOT = new URL("../", import.meta.url).pathname;
export const KV_TITLE = "poland-slovakia-trip-TRIP_KV";
export const PAGES_PROJECT = "poland-slovakia-trip-app";
const KV_PLACEHOLDER = "REPLACE_WITH_KV_ID";
/** Passed on to the worker whenever the workflow has them; the others are set by hand in Cloudflare. */
const OPTIONAL = ["OPENAI_API_KEY", "GOOGLE_MAPS_KEY", "RAPIDAPI_KEY"];
const MIN_CODE = 12;

/** Runs wrangler in a folder of this project and returns what it printed. Throws with its error text. */
function wrangler(dir, args) {
  try {
    return execFileSync("npx", ["wrangler", ...args], { cwd: join(ROOT, dir), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    throw new Error(`wrangler ${args.slice(0, 3).join(" ")} failed:\n${err.stdout ?? ""}${err.stderr ?? ""}`);
  }
}

/** The JSON list in wrangler's output, which may start with notices. */
function list(out) {
  const start = out.search(/^\[/m);
  if (start < 0) throw new Error(`expected a JSON list from wrangler, got: ${out.slice(0, 200)}`);
  return JSON.parse(out.slice(start));
}

export function kvId(run) {
  const find = () => list(run("worker", ["kv", "namespace", "list"])).find((n) => n.title === KV_TITLE)?.id;
  const existing = find();
  if (existing) return existing;
  run("worker", ["kv", "namespace", "create", KV_TITLE]);
  const created = find();
  if (!created) throw new Error(`the KV namespace ${KV_TITLE} was created but is not in the list yet; run the deploy again`);
  return created;
}

/** Names of the worker's secrets; none when the worker does not exist yet. Any other failure stops the deploy. */
export function secretNames(run) {
  try {
    return list(run("worker", ["secret", "list"])).map((s) => s.name);
  } catch (err) {
    if (/Worker "[^"]+" not found/.test(String(err))) return [];
    throw err;
  }
}

async function vapidKeys() {
  const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicKey = Buffer.from(await webcrypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url");
  return { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_JWK: JSON.stringify(await webcrypto.subtle.exportKey("jwk", pair.privateKey)) };
}

/** The secrets to upload with this deploy. Push keys are made once: new ones would silence every phone. */
export async function secretsToSet(existing, env) {
  const set = {};
  const halves = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_JWK"].filter((k) => existing.includes(k)).length;
  if (halves === 1) throw new Error("only one of VAPID_PUBLIC_KEY and VAPID_PRIVATE_JWK is set on the worker; delete it or add the other");
  if (halves === 0) Object.assign(set, await vapidKeys());

  const code = env.APP_TOKEN?.trim();
  if (code) {
    if (code.length < MIN_CODE) throw new Error(`the access code is too short: use at least ${MIN_CODE} characters`);
    set.APP_TOKEN = code;
  } else if (!existing.includes("APP_TOKEN")) {
    throw new Error("there is no access code yet: add the repository secret POLAND_SLOVAKIA_APP_TOKEN");
  }
  for (const k of OPTIONAL) if (env[k]?.trim()) set[k] = env[k].trim();
  return set;
}

export async function deploy(run, env, files = { read: readFileSync, write: writeFileSync }) {
  const toml = join(ROOT, "worker/wrangler.toml");
  const config = files.read(toml, "utf8");
  // Only this checkout's copy is filled in; the id never needs committing.
  if (config.includes(KV_PLACEHOLDER)) files.write(toml, config.replace(KV_PLACEHOLDER, kvId(run)));

  const secrets = await secretsToSet(secretNames(run), env);
  const dir = mkdtempSync(join(tmpdir(), "poland-slovakia-"));
  try {
    const file = join(dir, "secrets.json");
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    run("worker", ["deploy", "--secrets-file", file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`Worker deployed. Secrets sent: ${Object.keys(secrets).join(", ") || "none"}.`);

  const projects = list(run("app", ["pages", "project", "list", "--json"]));
  if (!projects.some((p) => p["Project Name"] === PAGES_PROJECT)) {
    run("app", ["pages", "project", "create", PAGES_PROJECT, "--production-branch", "main"]);
  }
  // From app/, so wrangler reads the app's config and not the worker's.
  console.log(run("app", ["pages", "deploy", "dist", "--project-name", PAGES_PROJECT, "--branch", "main", "--commit-dirty=true"]));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  deploy(wrangler, process.env).catch((err) => {
    console.error(`::error::${String(err.message).split("\n")[0]}`);
    console.error(err.message);
    process.exit(1);
  });
}
