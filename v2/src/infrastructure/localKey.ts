import type { ActivityAuth } from "./activities";

const slot = "trainlog:v2:personal:key";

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
  restore() {
    if (!allowsLocalKey()) return false;
    try {
      const saved = localStorage.getItem(slot);
      if (!saved) return false;
      this.begin(saved, false);
      return true;
    } catch {
      return false;
    }
  }
  begin(value: string, remember: boolean) {
    const key = value.trim();
    if (!allowsLocalKey() || !/^[!-~]+$/.test(key)) throw Error("Invalid key");
    this.#key = key;
    this.#remember = remember;
  }
  authorization() {
    if (!this.#key || !allowsLocalKey()) throw Error("Disconnected");
    return `Basic ${btoa(`API_KEY:${this.#key}`)}`;
  }
  verified() {
    if (!this.#remember || !this.#key || !allowsLocalKey()) return;
    this.#remember = false;
    try {
      localStorage.setItem(slot, this.#key);
    } catch {
      return "Browser storage is unavailable. This connection lasts for this tab only.";
    }
  }
  #forget() {
    this.#key = "";
    this.#remember = false;
  }
  watch(onChange: () => void) {
    const changed = (event: StorageEvent) => {
      if (event.key !== null && event.key !== slot) return;
      if (!this.#key || event.newValue === this.#key) return;
      this.#forget();
      onChange();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }
  logout() {
    const previous = this.#key;
    this.#forget();
    if (previous && allowsLocalKey() && localStorage.getItem(slot) === previous) {
      localStorage.removeItem(slot);
    }
  }
}
