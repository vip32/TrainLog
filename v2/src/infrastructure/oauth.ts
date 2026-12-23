import { z } from "zod";
import { type ActivityAuth, athleteId, type ReadScope, readScopes } from "./activities";
import { forgetSession, loadSession, saveSession } from "./deviceSession";

const sessionKey = "trainlog:v2:pkce";
const transaction = z.strictObject({
  state: z.string(),
  verifier: z.string(),
  client: z.string(),
  redirect: z.string(),
  issuer: z.string(),
  started: z.number(),
  cacheHistory: z.boolean(),
  remember: z.boolean().default(false),
});
const grant = z.object({
  token_type: z.literal("Bearer"),
  access_token: z.string().min(1),
  scope: z.string(),
  athlete: z.object({ id: athleteId }),
});

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
function nonce() {
  return encode(crypto.getRandomValues(new Uint8Array(32)));
}

// A registered HTTP(S) return address is part of the proof. Never forward a
// response to an opaque origin or embed a secret in the client.
export class PublicClient implements ActivityAuth {
  private token?: string;
  private savedVersion?: string;
  private storageWarning?: string;
  private get target() {
    return JSON.stringify([this.issuer, this.client, this.redirect]);
  }
  reads = new Set<ReadScope>();
  cacheHistory = false;
  private channel?: BroadcastChannel;
  watch(changed: () => void) {
    const channel = this.channel;
    if (!channel) return;
    channel.onmessage = ({ data }) => {
      if (data === "disconnect" || (data?.grant && data.grant !== [...this.reads].join(","))) {
        this.reset();
        changed();
      }
    };
    return () => {
      channel.onmessage = null;
    };
  }
  athleteId?: string;
  private generation = 0;
  constructor(
    private readonly issuer: string,
    private readonly client: string,
    private readonly redirect: string,
  ) {}
  private checkTarget() {
    if (
      !this.client ||
      new URL(this.issuer).origin !== this.issuer ||
      !this.issuer.startsWith("https://") ||
      location.protocol === "file:" ||
      !window.isSecureContext ||
      this.redirect !== location.origin + location.pathname
    )
      throw Error("Unsupported callback");
  }
  async start(cacheHistory = false, remember = false) {
    this.checkTarget();
    this.reset();
    const state = nonce(),
      verifier = nonce();
    const challenge = encode(
      new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
    );
    sessionStorage.setItem(
      sessionKey,
      JSON.stringify({
        state,
        verifier,
        started: Date.now(),
        cacheHistory: cacheHistory || remember,
        remember,
        client: this.client,
        redirect: this.redirect,
        issuer: this.issuer,
      }),
    );
    const params = new URLSearchParams({
      client_id: this.client,
      redirect_uri: this.redirect,
      scope: readScopes.map((scope) => `${scope}:READ`).join(","),
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    location.assign(`${this.issuer}/oauth/authorize?${params}`);
  }
  async finish() {
    const q = new URLSearchParams(location.search);
    history.replaceState(null, "", location.pathname);
    this.checkTarget();
    const raw = sessionStorage.getItem(sessionKey);
    this.reset();
    const generation = this.generation;
    const tx = transaction.parse(JSON.parse(raw ?? "null"));
    const elapsed = Date.now() - tx.started;
    if (
      tx.client !== this.client ||
      tx.redirect !== this.redirect ||
      tx.issuer !== this.issuer ||
      elapsed < 0 ||
      elapsed > 300000 ||
      q.getAll("state").length !== 1 ||
      q.get("state") !== tx.state ||
      q.has("error") ||
      q.getAll("code").length !== 1 ||
      !q.get("code")
    )
      throw Error("Rejected callback");
    const response = await fetch(`${this.issuer}/api/oauth/token`, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      body: new URLSearchParams({
        client_id: this.client,
        code: q.get("code") ?? "",
        redirect_uri: this.redirect,
        code_verifier: tx.verifier,
      }),
    });
    if (!response.ok) throw Error("Exchange failed");
    const data = grant.parse(await response.json());
    if (generation !== this.generation) throw Error("Session changed");
    this.activate(data, tx.cacheHistory);
    if (tx.remember) {
      try {
        this.savedVersion = await saveSession(this.target, JSON.stringify(data));
      } catch {
        this.storageWarning =
          "Could not remember your sign-in. You’ll need to sign in again after closing this tab.";
      }
    }
  }
  async restore() {
    this.checkTarget();
    const saved = await loadSession(this.target);
    if (!saved) return false;
    this.activate(grant.parse(JSON.parse(saved.value)), true);
    this.savedVersion = saved.version;
    return true;
  }
  remember() {
    return this.storageWarning;
  }
  private activate(data: z.infer<typeof grant>, cacheHistory: boolean) {
    const granted = new Set(data.scope.split(",").map((s) => s.trim()));
    const reads = new Set(
      readScopes.filter((scope) => granted.has(`${scope}:READ`) || granted.has(`${scope}:WRITE`)),
    );
    if (!reads.has("ACTIVITY")) throw Error("Permission required");
    this.reads = reads;
    this.cacheHistory = cacheHistory;
    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel(`trainlog:v2:oauth:${data.athlete.id}`);
      this.channel.postMessage({ grant: [...reads].join(",") });
    }
    this.token = data.access_token;
    this.athleteId = data.athlete.id;
  }
  authorization() {
    if (!this.token) throw Error("Sign in required");
    return `Bearer ${this.token}`;
  }
  async logout() {
    const version = this.savedVersion;
    this.channel?.postMessage("disconnect");
    this.reset();
    if (version) await forgetSession(this.target, version);
  }
  private reset() {
    this.channel?.close();
    this.channel = undefined;
    this.reads.clear();
    this.cacheHistory = false;
    this.generation++;
    this.token = undefined;
    this.savedVersion = undefined;
    this.storageWarning = undefined;
    this.athleteId = undefined;
    sessionStorage.removeItem(sessionKey);
  }
}
