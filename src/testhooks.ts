// Hooks for the emulator smoke test and store screenshots.
import { core } from "./kit/core";
import { go, wait } from "./kit/ui";
import { bookScreen, breedScreen, clock, koiListScreen, pondScreen, shopScreen, spawnScreen } from "./screens";

type W = Window & Record<string, any>;
const text = () => (document.querySelector("#app .screen") as HTMLElement | null)?.innerText.slice(0, 500) ?? "";

export function installTestHooks(): void {
  const w = window as W;
  w.__g = {
    core,
    text,
    clock,
    go: { pond: () => go(pondScreen()), koi: () => go(koiListScreen()), breed: () => go(breedScreen()), spawn: () => go(spawnScreen()), shop: () => go(shopScreen()), book: () => go(bookScreen()) },
    /** Throws food at the middle of the pond. */
    async feed() {
      if (!w.__pond) return "no pond";
      await w.__pond.feedAt(0.3, -1, 200, 400);
      await wait(300);
      return text();
    },
    /** Moves the clock on by `hours`, feeding every four hours, so the koi grow up. */
    async grow(hours = 24) {
      for (let h = 0; h < hours; h += 4) {
        clock.offset += 4 * 3_600_000;
        await core("refill", { now: Date.now() + clock.offset });
        await core("feed", { now: Date.now() + clock.offset }).catch(() => 0);
      }
      await w.__pond?.refresh();
      return JSON.stringify((await core<any>("state", { now: Date.now() + clock.offset })).koi.map((k: any) => [k.name, k.size, k.adult]));
    },
  };
}
