import { z } from "zod";
import type { ActivityAuth } from "./activities";

const sessionKey = "trainlog:v2:pkce";
const transaction = z.strictObject({
  state: z.string(),
  verifier: z.string(),
  client: z.string(),
  redirect: z.string(),
  issuer: z.string(),
  started: z.number(),
});
const grant = z.object({
  token_type: z.literal("Bearer"),
  access_token: z.string().min(1),
  scope: z.string(),
  athlete: z.object({ id: z.string().min(1) }),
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
  async start() {
    this.checkTarget();
    this.logout();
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
        client: this.client,
        redirect: this.redirect,
        issuer: this.issuer,
      }),
    );
    const params = new URLSearchParams({
      client_id: this.client,
      redirect_uri: this.redirect,
      scope: "ACTIVITY:READ",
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
    this.logout();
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
    if (!data.scope.split(",").some((scope) => /^ACTIVITY:(READ|WRITE)$/.test(scope)))
      throw Error("Permission required");
    if (generation !== this.generation) throw Error("Session changed");
    this.token = data.access_token;
    this.athleteId = data.athlete.id;
  }
  authorization() {
    if (!this.token) throw Error("Sign in required");
    return `Bearer ${this.token}`;
  }
  logout() {
    this.generation++;
    this.token = undefined;
    this.athleteId = undefined;
    sessionStorage.removeItem(sessionKey);
  }
}
