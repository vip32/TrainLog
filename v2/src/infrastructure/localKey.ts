import { z } from "zod";
import { type ActivityAuth, athleteId } from "./activities";

const slot = "trainlog:v2:personal:key";
const record = z.strictObject({ key: z.string(), owner: athleteId });

export function allowsLocalKey() {
  return (
    window.top === window.self &&
    ((location.protocol === "file:" && !location.hostname) ||
      (["http:", "https:"].includes(location.protocol) &&
        ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)))
  );
}

export class LocalKey implements ActivityAuth {
  #key = "";
  #remember = false;
  #saved = "";
  savedOwner?: string;
  restore() {
    if (!allowsLocalKey()) return false;
    try {
      const saved = localStorage.getItem(slot);
      if (!saved) return false;
      // Earlier V2 consent covered only the key. Keep those activities in memory.
      if (!saved.startsWith("{")) {
        this.begin(saved, false);
        this.#saved = saved;
        return true;
      }
      const { key, owner } = record.parse(JSON.parse(saved));
      this.begin(key, false);
      this.#saved = saved;
      this.savedOwner = owner;
      return true;
    } catch {
      return false;
    }
  }
  begin(value: string, remember: boolean) {
    const key = value.trim();
    if (!allowsLocalKey() || !/^[!-~]+$/.test(key)) throw Error("Invalid key");
    this.#forget();
    this.#key = key;
    this.#remember = remember;
  }
  authorization() {
    if (!this.#key || !allowsLocalKey()) throw Error("Disconnected");
    return `Basic ${btoa(`API_KEY:${this.#key}`)}`;
  }
  remember(owner: string) {
    if (!this.#remember || !this.#key || !allowsLocalKey()) return;
    this.#remember = false;
    try {
      const value = JSON.stringify({ key: this.#key, owner });
      localStorage.setItem(slot, value);
      this.#saved = value;
      this.savedOwner = owner;
    } catch {
      return "Browser storage is unavailable. This connection lasts for this tab only.";
    }
  }
  #forget() {
    this.savedOwner = undefined;
    this.#saved = "";
    this.#key = "";
    this.#remember = false;
  }
  watch(onChange: () => void) {
    const changed = (event: StorageEvent) => {
      if (event.key !== null && event.key !== slot) return;
      if (!this.#key || event.newValue === this.#saved) return;
      this.#forget();
      onChange();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }
  logout() {
    const previous = this.#saved;
    this.#forget();
    if (previous && allowsLocalKey() && localStorage.getItem(slot) === previous) {
      localStorage.removeItem(slot);
    }
  }
}
