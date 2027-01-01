import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deploy, KV_TITLE, secretNames, secretsToSet } from "./deploy.mjs";

const env = { APP_TOKEN: "a-long-made-up-code" };

/** A pretend Cloudflare account that answers wrangler's commands and remembers what it was given. */
function account({ worker = false, secrets = [], kv = [{ id: "other", title: "someone-else" }], pages = false } = {}) {
  const calls = [];
  const state = { sent: undefined, file: undefined };
  const run = (dir, args) => {
    const cmd = args.join(" ");
    calls.push(`${dir}: ${cmd.replace(/\S+secrets\.json/, "FILE")}`);
    if (cmd === "kv namespace list") return `notice\n${JSON.stringify(kv, null, 2)}`;
    if (cmd.startsWith("kv namespace create")) return kv.push({ id: "new-id", title: args[3] }), "";
    if (cmd === "secret list") {
      if (!worker) throw new Error("wrangler secret list failed:\nWorker \"poland-slovakia-trip\" not found.\n\nIf this is a new Worker, run `wrangler deploy` first to create it.");
      return JSON.stringify(secrets.map((name) => ({ name, type: "secret_text" })));
    }
    if (args[0] === "deploy") {
      state.file = args[2];
      state.sent = JSON.parse(readFileSync(args[2], "utf8"));
    }
    if (cmd === "pages project list --json") return JSON.stringify(pages ? [{ "Project Name": "poland-slovakia-trip-app" }] : []);
    return "";
  };
  return { run, calls, state };
}

const files = () => {
  const f = { text: 'id = "REPLACE_WITH_KV_ID"', read: () => f.text, write: (_p, t) => (f.text = t) };
  return f;
};

describe("deploy", () => {
  it("sets everything up on an empty account", async () => {
    const a = account();
    const f = files();
    await deploy(a.run, env, f);
    expect(f.text).toBe('id = "new-id"');
    expect(Object.keys(a.state.sent).sort()).toEqual(["APP_TOKEN", "VAPID_PRIVATE_JWK", "VAPID_PUBLIC_KEY"]);
    expect(JSON.parse(a.state.sent.VAPID_PRIVATE_JWK)).toMatchObject({ kty: "EC", crv: "P-256" });
    expect(Buffer.from(a.state.sent.VAPID_PUBLIC_KEY, "base64url")).toHaveLength(65);
    expect(existsSync(a.state.file)).toBe(false);
    expect(a.calls.slice(-4)).toEqual([
      "worker: deploy --secrets-file FILE",
      "app: pages project list --json",
      "app: pages project create poland-slovakia-trip-app --production-branch main",
      "app: pages deploy dist --project-name poland-slovakia-trip-app --branch main --commit-dirty=true",
    ]);
  });

  it("keeps the storage and the push keys on the next deploy", async () => {
    const a = account({ worker: true, pages: true, secrets: ["APP_TOKEN", "VAPID_PRIVATE_JWK", "VAPID_PUBLIC_KEY"], kv: [{ id: "kept", title: KV_TITLE }] });
    const f = files();
    await deploy(a.run, { OPENAI_API_KEY: "k" }, f);
    expect(f.text).toBe('id = "kept"');
    expect(a.state.sent).toEqual({ OPENAI_API_KEY: "k" });
    expect(a.calls.some((c) => c.includes(" create "))).toBe(false);
  });

  it("stops, instead of making new push keys, when the secrets can't be read", () => {
    const broken = () => {
      throw new Error("Authentication error [code: 10000]");
    };
    expect(() => secretNames(broken)).toThrow("Authentication");
  });

  it("asks for an access code that is hard to guess", async () => {
    await expect(secretsToSet([], {})).rejects.toThrow("POLAND_SLOVAKIA_APP_TOKEN");
    await expect(secretsToSet([], { APP_TOKEN: "1234" })).rejects.toThrow("too short");
    await expect(secretsToSet(["VAPID_PUBLIC_KEY"], env)).rejects.toThrow("only one");
  });
});
