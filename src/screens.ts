// Screens: the pond (home: feed, tap a koi, collect the visitors' coins), a koi's card, the
// list of koi, breeding and choosing from the spawn, the shop (the dealer's koi of the day,
// decorations, upgrades), the variety book, and settings.
import { afterRound } from "./kit/adplan";
import { core } from "./kit/core";
import { icon } from "./kit/icons";
import { rewardedReady, showRewarded } from "./kit/native";
import { askIfDue, noteGoodMoment } from "./kit/review";
import { settingsScreen } from "./kit/settings";
import { sfx, vibrate } from "./kit/sound";
import { go, h, sheet, toast, wait, type Screen } from "./kit/ui";
import { Loop } from "./kit/loop";
import { bookLook, drawKoi, type KoiView, type Look } from "./koi";
import { Pond } from "./pond";

const S = (d: string, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ic = {
  coin: `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#F2C94C" stroke="#A97F14" stroke-width="1.6"/><circle cx="12" cy="12" r="3.4" fill="none" stroke="#A97F14" stroke-width="1.6"/></svg>`,
  food: `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="14" r="3.2" fill="#C47A3B"/><circle cx="15" cy="11" r="3" fill="#B4682E"/><circle cx="13.5" cy="17.5" r="2.6" fill="#D08A47"/><circle cx="17.5" cy="16" r="2" fill="#B4682E"/></svg>`,
  people: S('<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14.5 14.4c2.8-.5 6.5 1.2 6.5 5.6"/>', 18),
  fish: S('<path d="M3 12c3-5 9-6 13-3l5-3v12l-5-3c-4 3-10 2-13-3z"/><circle cx="8" cy="11" r="0.6" fill="currentColor"/>', 24),
  heart: S('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', 24),
  shop: S('<path d="M4 9l1.5-5h13L20 9M4 9h16v11H4zM4 9c0 2 1.5 3 3 3s3-1 3-3c0 2 1.5 3 3 3s3-1 3-3c0 2 1 3 2 3"/>', 24),
  book: S('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7"/>', 24),
  pen: S('<path d="M4 20h4L19 9l-4-4L4 16z"/>', 18),
  star: `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.5L12 17.2 6.1 20.4l1.3-6.5L2.5 9.3l6.6-.8z" fill="currentColor"/></svg>`,
  check: S('<path d="M5 12l5 5 9-10"/>', 20),
};

const PRIVACY = "https://anuragstpl.github.io/pocketkoi/privacy/";

/** Test runs can move the clock forward to see the koi grow. */
export const clock = { offset: 0 };
const now = () => Date.now() + clock.offset;
const call = <T = any>(cmd: string, args: Record<string, unknown> = {}) => core<T>(cmd, { ...args, now: now() });

interface Deco {
  id: string;
  name: string;
  price: number;
  beauty: number;
  owned: boolean;
}
interface State {
  coins: number;
  koi: KoiView[];
  capacity: number;
  food: { have: number; cap: number; nextSecs: number };
  visitors: { coins: number; rate: number; full: boolean };
  beauty: number;
  deco: Deco[];
  upgrades: Array<{ what: "pond" | "tin"; now: number; next: number | null; price: number | null }>;
  dealer: Array<{ i: number; koi: KoiView; price: number; bought: boolean }>;
  spawn: KoiView[];
  book: Array<{ name: string; tier: number; seen: boolean }>;
  butterflySeen: boolean;
  doitsuSeen: boolean;
  bred: number;
  sold: number;
  canDouble: boolean;
}

function webglOk(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.max(1, Math.round(m))} min`);
const stars = (n: number) => h("span", { class: "tier" }, Array.from({ length: 4 }, (_, i) => h("i", { class: i < n ? "on" : "", html: ic.star })));
const coinRow = (n: number) => h("span", { class: "coins" }, h("span", { html: ic.coin }), h("b", {}, String(n)));
const backRow = (title: string, back: () => void, extra?: HTMLElement) =>
  h("div", { class: "row", style: { marginBottom: "14px" } }, h("button", { class: "icon-btn", "aria-label": "Back", html: icon.back, onclick: back }), h("h2", { class: "grow" }, title), extra ?? null);

/** A koi drawn on a little patch of water. */
export function portrait(look: Look, w: number, hgt: number, silhouette = false): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = w * dpr;
  cv.height = hgt * dpr;
  cv.style.width = `${w}px`;
  cv.style.height = `${hgt}px`;
  const c = cv.getContext("2d")!;
  c.scale(dpr, dpr);
  const g = c.createRadialGradient(w / 2, hgt / 2, 4, w / 2, hgt / 2, Math.max(w, hgt) * 0.7);
  g.addColorStop(0, "#1D5A5C");
  g.addColorStop(1, "#0D3436");
  c.fillStyle = g;
  c.fillRect(0, 0, w, hgt);
  drawKoi(c, look, w / 2, hgt / 2, Math.min(hgt * 0.95, w * 1.6), 0.6, silhouette);
  return cv;
}

function status(k: KoiView): { text: string; cls: string } {
  if (k.restMins > 0) return { text: `Resting · ${mins(k.restMins)}`, cls: "rest" };
  if (k.hungry) return { text: "Hungry", cls: "hungry" };
  if (k.adult) return { text: "Ready to breed", cls: "ready" };
  return { text: `Growing · ${mins(k.fedMins)}`, cls: "grow" };
}

/** Celebrates a new variety in the book. */
async function newsSheet(news: any): Promise<void> {
  if (!news) return;
  sfx.great();
  vibrate(40);
  noteGoodMoment(1);
  const look = news.variety in { "Butterfly fins": 1, "Doitsu scales": 1 } ? bookLook("Kohaku") : bookLook(news.variety);
  if (news.variety === "Butterfly fins") look.butterfly = true;
  if (news.variety === "Doitsu scales") Object.assign(look, bookLook("Shusui"));
  await sheet(
    h("div", { class: "news" },
      portrait(look, 260, 150),
      h("p", { class: "eyebrow" }, "New in your book"),
      h("h2", {}, news.variety),
      stars(news.tier),
      h("p", { class: "coins-line" }, h("span", { html: ic.coin }), ` +${news.reward} coins`),
    ),
    [{ label: "Lovely", value: "ok", kind: "primary" }],
  );
}

// ---- the pond -----------------------------------------------------------------------------

export function pondScreen(): Screen {
  let pond: Pond | null = null;
  let loop: Loop | null = null;
  let root: HTMLElement;
  let st: State | null = null;
  let gone = false;
  let busy = false;
  let lastFull = 0;
  let tick = 0;

  const refresh = async (s?: State) => {
    st = s ?? (await call<State>("state"));
    if (gone || !st) return;
    pond?.setKoi(st.koi);
    pond?.setDecos(st.deco.filter((d) => d.owned).map((d) => d.id));
    const food = root.querySelector("#food")!;
    food.replaceChildren(h("span", { html: ic.food }), h("b", {}, `${st.food.have}/${st.food.cap}`), h("small", {}, st.food.have < st.food.cap ? ` +1 in ${mins(Math.ceil(st.food.nextSecs / 60))}` : ""));
    const vis = root.querySelector<HTMLButtonElement>("#visitors")!;
    vis.replaceChildren(h("span", { html: ic.people }), h("b", {}, st.visitors.coins > 0 ? `+${st.visitors.coins}` : `${st.visitors.rate}/h`));
    vis.classList.toggle("ready", st.visitors.coins > 0);
    root.querySelector("#coins")!.replaceChildren(coinRow(st.coins));
    const hungry = st.koi.filter((k) => k.hungry).length;
    const tip = root.querySelector("#tip")!;
    tip.textContent = st.spawn.length
      ? "Your fry are waiting: open Breed to choose"
      : hungry
        ? hungry === st.koi.length
          ? "They're hungry: tap the water to feed them"
          : `${hungry} hungry: tap the water to feed them`
        : `Growing nicely · beauty ${st.beauty}`;
    tip.classList.toggle("hungry", hungry > 0);
    root.querySelector("#badge-breed")?.classList.toggle("on", st.spawn.length > 0);
  };

  async function feedAt(x: number, z: number, sx: number, sy: number): Promise<void> {
    if (!st || busy) return;
    busy = true;
    try {
      const s = await call<State>("feed");
      pond?.feed(x, z);
      sfx.soft();
      vibrate(10);
      await refresh(s);
    } catch (e) {
      const msg = String((e as Error).message || e);
      pond?.ripple(x, z, 0.8);
      if (msg.includes("empty")) {
        const mins0 = Math.ceil((st.food.nextSecs || 0) / 60);
        const v = await sheet(h("div", {}, h("h2", {}, "The food tin is empty"), h("p", { class: "muted" }, `A handful comes back every 75 minutes${mins0 ? ` (the next in ${mins(mins0)})` : ""}.`)), [
          ...(rewardedReady() ? [{ label: "Fill it (video)", value: "ad", kind: "reward" }] : []),
          { label: "OK", value: "ok" },
        ]);
        if (v === "ad" && (await showRewarded())) {
          const s = await call<State>("refill");
          sfx.good();
          await refresh(s);
        }
      } else if (Date.now() - lastFull > 4000) {
        lastFull = Date.now();
        const m = Math.min(...st.koi.map((k) => k.fedMins)) - 120;
        toast(m > 0 ? `They're full. Feed them again in ${mins(m)}` : msg);
        void sx;
        void sy;
      }
    } finally {
      busy = false;
    }
  }

  async function collect(): Promise<void> {
    if (!st || st.visitors.coins < 1) {
      toast(`Visitors leave about ${st?.visitors.rate ?? 0} coins an hour. More beauty, more visitors.`, 2600);
      return;
    }
    const r = await call<{ coins: number; state: State }>("collect");
    sfx.coin();
    vibrate(15);
    const b = root.querySelector<HTMLElement>("#visitors")!.getBoundingClientRect();
    const p = h("div", { class: "pop", style: { left: `${b.left + b.width / 2}px`, top: `${b.bottom + 14}px` } }, `+${r.coins}`);
    root.append(p);
    setTimeout(() => p.remove(), 1200);
    await refresh(r.state);
    if (r.coins >= 10 && rewardedReady()) {
      const v = await sheet(h("div", {}, h("h2", {}, `The visitors left ${r.coins} coins`), h("p", { class: "muted" }, "Watch a short video to double them?")), [
        { label: "Double them (video)", value: "ad", kind: "reward" },
        { label: "No thanks", value: "no" },
      ]);
      if (v === "ad" && (await showRewarded())) {
        await refresh(await call<State>("double"));
        sfx.coin();
      }
    }
  }

  // a tap on a koi opens its card; on the water, feeds them
  let down: { x: number; y: number; t: number } | null = null;
  const pdown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).id === "stage") down = { x: e.clientX, y: e.clientY, t: Date.now() };
  };
  const pup = (e: PointerEvent) => {
    if (!down || !pond) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 14) return;
    const hit = pond.pick(e.clientX, e.clientY);
    if (hit.koi) {
      sfx.tap();
      void koiCard(hit.koi.id, () => void refresh());
    } else if (hit.x !== undefined) void feedAt(hit.x, hit.z!, e.clientX, e.clientY);
  };

  return {
    banner: true,
    render() {
      root = h("div", { class: "screen pond-screen" },
        h("canvas", { id: "stage" }),
        h("div", { class: "pond-top" },
          h("div", { id: "coins" }),
          h("div", { class: "pill", id: "food" }),
          h("button", { class: "pill vis", id: "visitors", onclick: collect }),
          h("div", { class: "grow" }),
          h("button", { class: "icon-btn glass", "aria-label": "Settings", html: icon.gear, onclick: () => go(settings()) }),
        ),
        h("div", { class: "pond-title" }, h("span", {}, "Pocket"), h("b", {}, "Koi")),
        h("div", { class: "tip", id: "tip" }),
        h("div", { class: "dock" },
          h("button", { id: "btn-koi", onclick: () => go(koiListScreen()) }, h("span", { html: ic.fish }), "Koi"),
          h("button", { id: "btn-breed", onclick: () => go(breedScreen()) }, h("span", { html: ic.heart }), "Breed", h("i", { class: "badge", id: "badge-breed" })),
          h("button", { id: "btn-shop", onclick: () => go(shopScreen()) }, h("span", { html: ic.shop }), "Shop"),
          h("button", { id: "btn-book", onclick: () => go(bookScreen()) }, h("span", { html: ic.book }), "Book"),
        ),
      );
      root.addEventListener("pointerdown", pdown);
      root.addEventListener("pointerup", pup);
      return root;
    },
    async mounted() {
      if (webglOk()) {
        pond = new Pond(root.querySelector<HTMLCanvasElement>("#stage")!, {
          koi: () => {},
          water: () => {},
          ate: () => Math.random() < 0.3 && sfx.tick(),
        });
        loop = new Loop((dt) => {
          pond?.step(dt);
          tick += dt;
          if (tick > 30) {
            tick = 0;
            void refresh();
          }
        });
        loop.start();
      }
      await refresh();
      (window as any).__pond = { pond, refresh, feedAt, collect, get state() { return st; } };
      askIfDue(6);
    },
    leave() {
      gone = true;
      loop?.stop();
      pond?.dispose();
      (window as any).__pond = null;
    },
  };
}

function settings(): Screen {
  return settingsScreen({
    about: "Pocket Koi. Feed your koi and watch them grow, breed them for rare colours and patterns, and make the pond beautiful for the visitors. Made by AIPATH DIGINEXT.",
    privacy: PRIVACY,
    onReset: async () => void (await call("reset")),
    back: () => go(pondScreen()),
    backIcon: icon.back,
  });
}

// ---- a koi's card -------------------------------------------------------------------------

async function koiCard(id: number, after: () => void, back: () => void = () => {}): Promise<void> {
  const st = await call<State>("state");
  const k = st.koi.find((x) => x.id === id);
  if (!k) return;
  const s = status(k);
  const name = h("h2", { class: "koi-name" }, k.name);
  const wrap = h("div", { class: "sheet-wrap koi-card" });
  const close = () => {
    wrap.classList.remove("on");
    setTimeout(() => wrap.remove(), 250);
    after();
  };
  wrap.addEventListener("click", (e) => e.target === wrap && close());
  const sell = async () => {
    const v = await sheet(h("div", {}, h("h2", {}, `Sell ${k.name}?`), h("p", { class: "muted" }, `The dealer pays ${k.value} coins for this ${k.variety}.`)), [
      { label: `Sell for ${k.value}`, value: "yes", kind: "primary" },
      { label: "Keep", value: "no" },
    ]);
    if (v !== "yes") return;
    try {
      await call("sell", { id: k.id });
      sfx.coin();
      toast(`${k.name} went to a new pond · +${k.value} coins`);
      close();
      back();
    } catch (e) {
      toast(String((e as Error).message || e));
    }
  };
  const rename = async () => {
    const input = h("input", { class: "name-input", value: k.name, maxlength: 16, "aria-label": "Name" }) as HTMLInputElement;
    const v = await sheet(h("div", {}, h("h2", {}, "A new name"), input), [
      { label: "Save", value: "ok", kind: "primary" },
      { label: "Cancel", value: "no" },
    ]);
    if (v !== "ok") return;
    try {
      await call("rename", { id: k.id, name: input.value });
      name.textContent = input.value.trim().slice(0, 16);
      k.name = name.textContent;
    } catch (e) {
      toast(String((e as Error).message || e));
    }
  };
  wrap.append(
    h("div", { class: "sheet", role: "dialog" },
      portrait(k.look, 320, 170),
      h("div", { class: "row center-row" }, name, h("button", { class: "icon-btn small", "aria-label": "Rename", html: ic.pen, onclick: rename })),
      h("p", { class: "variety" }, `${k.variety}${k.butterfly ? " · butterfly fins" : ""}${k.doitsu && k.variety !== "Shusui" ? " · doitsu" : ""}`, " ", stars(k.tier)),
      h("div", { class: "facts" },
        h("div", {}, h("b", {}, `${k.size.toFixed(1)} cm`), h("small", {}, `of ${k.max} cm`)),
        h("div", {}, h("b", {}, k.male ? "♂ Male" : "♀ Female"), h("small", {}, k.ageDays ? `${k.ageDays} days old` : "new")),
        h("div", {}, h("b", {}, `${k.quality}`), h("small", {}, "pattern")),
      ),
      h("p", { class: `status ${s.cls}` }, s.text, !k.adult ? h("small", {}, ` · can breed at 25 cm`) : null),
      h("div", { class: "sheet-buttons" },
        k.adult && k.restMins === 0 ? h("button", { class: "btn primary", onclick: () => (close(), go(breedScreen(k.id))) }, h("span", { html: ic.heart }), " Breed") : null,
        h("button", { class: "btn", id: "btn-sell", onclick: sell }, h("span", { html: ic.coin }), ` Sell · ${k.value}`),
        h("button", { class: "btn ghost", onclick: close }, "Close"),
      ),
    ),
  );
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("on"));
}

// ---- the list of koi ----------------------------------------------------------------------

function koiListScreen(): Screen {
  let root: HTMLElement;
  const draw = async () => {
    const st = await call<State>("state");
    const list = st.koi.slice().sort((a, b) => b.value - a.value);
    root.replaceChildren(
      backRow(`Your koi · ${st.koi.length}/${st.capacity}`, () => go(pondScreen()), coinRow(st.coins)),
      h("div", { class: "cards" },
        list.map((k) => {
          const s = status(k);
          return h("button", { class: "kcard", onclick: () => koiCard(k.id, () => void draw()) },
            portrait(k.look, 150, 96),
            h("b", {}, k.name, h("span", { class: "sex" }, k.male ? " ♂" : " ♀")),
            h("small", {}, `${k.variety} · ${k.size.toFixed(0)} cm`),
            h("span", { class: `chip ${s.cls}` }, s.text),
          );
        }),
      ),
    );
  };
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    mounted: () => void draw(),
    back: () => (go(pondScreen()), true),
  };
}

// ---- breeding -----------------------------------------------------------------------------

function breedScreen(pre?: number): Screen {
  let root: HTMLElement;
  let mum: number | null = null;
  let dad: number | null = null;
  const draw = async () => {
    const st = await call<State>("state");
    if (st.spawn.length) return go(spawnScreen());
    const adults = st.koi.filter((k) => k.adult);
    if (pre !== undefined) {
      const p = st.koi.find((k) => k.id === pre);
      if (p) p.male ? (dad = p.id) : (mum = p.id);
      pre = undefined;
    }
    const pick = (male: boolean) => {
      const list = adults.filter((k) => k.male === male);
      const chosen = male ? dad : mum;
      if (!list.length) return h("p", { class: "muted empty" }, male ? "No grown male yet. Koi can breed at 25 cm: keep them fed." : "No grown female yet. Koi can breed at 25 cm: keep them fed.");
      return h("div", { class: "pick-row" },
        list.map((k) =>
          h("button", {
            class: `pcard ${chosen === k.id ? "on" : ""} ${k.restMins > 0 ? "resting" : ""}`,
            id: `pick-${k.id}`,
            disabled: k.restMins > 0,
            onclick: () => {
              male ? (dad = k.id) : (mum = k.id);
              sfx.tap();
              void draw();
            },
          }, portrait(k.look, 120, 74), h("b", {}, k.name), h("small", {}, k.restMins > 0 ? `resting ${mins(k.restMins)}` : k.variety)),
        ),
      );
    };
    const growing = st.koi.filter((k) => !k.adult).sort((a, b) => b.size - a.size)[0];
    const note = growing && adults.length < 2 ? h("p", { class: "muted", style: { fontSize: "15px" } }, `${growing.name} is ${growing.size.toFixed(0)} cm: ${(25 - growing.size).toFixed(0)} cm to go.`) : h("span");
    root.replaceChildren(
      backRow("Breed", () => go(pondScreen()), coinRow(st.coins)),
      h("p", { class: "muted" }, "Choose a female and a male. Their young can take after either, and now and then show something neither parent did."),
      h("h3", { class: "pick-h" }, "♀ Female"),
      pick(false),
      h("h3", { class: "pick-h" }, "♂ Male"),
      pick(true),
      note,
      h("div", { class: "spacer" }),
      h("button", {
        class: "btn primary wide big",
        id: "btn-spawn",
        disabled: mum === null || dad === null,
        onclick: async () => {
          try {
            await call("breed", { a: mum, b: dad });
            sfx.great();
            vibrate(30);
            go(spawnScreen());
          } catch (e) {
            toast(String((e as Error).message || e));
          }
        },
      }, h("span", { html: ic.heart }), " Spawn"),
    );
  };
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    mounted: () => void draw(),
    back: () => (go(pondScreen()), true),
  };
}

function spawnScreen(): Screen {
  let root: HTMLElement;
  const keep = new Set<number>();
  const draw = async () => {
    const st = await call<State>("state");
    if (!st.spawn.length) return go(pondScreen());
    const room = st.capacity - st.koi.length;
    const seen = new Set(st.book.filter((b) => b.seen).map((b) => b.name));
    root.replaceChildren(
      backRow("Six fry hatched", () => go(pondScreen())),
      h("p", { class: "muted" }, room > 0 ? `Your pond has room for ${room} more. Tap the ones to keep; the rest go to the river.` : "Your pond is full. Sell a koi or make the pond bigger to keep any of these."),
      h("div", { class: "cards" },
        st.spawn.map((k, i) =>
          h("button", {
            class: `kcard fry ${keep.has(i) ? "on" : ""}`,
            id: `fry-${i}`,
            onclick: () => {
              if (keep.has(i)) keep.delete(i);
              else if (keep.size < room) keep.add(i);
              else return toast(room > 0 ? `Room for ${room} only` : "The pond is full");
              sfx.tap();
              void draw();
            },
          },
            portrait(k.look, 150, 96),
            !seen.has(k.variety) ? h("i", { class: "new" }, "New!") : null,
            keep.has(i) ? h("i", { class: "tick", html: ic.check }) : null,
            h("b", {}, k.variety),
            h("small", {}, `${k.male ? "♂" : "♀"}${k.butterfly ? " · butterfly" : ""}${k.doitsu ? " · doitsu" : ""} · pattern ${k.quality}`),
          ),
        ),
      ),
      h("div", { class: "spacer" }),
      h("button", {
        class: "btn primary wide big",
        id: "btn-keep",
        onclick: async () => {
          if (!keep.size) {
            const v = await sheet(h("div", {}, h("h2", {}, "Let them all go?"), h("p", { class: "muted" }, "None of these fry will stay.")), [
              { label: "Let them go", value: "yes", kind: "primary" },
              { label: "Back", value: "no" },
            ]);
            if (v !== "yes") return;
          }
          try {
            const r = await call<{ news: any[] }>("keep", { picks: [...keep] });
            for (const n of r.news) await newsSheet(n);
            await afterRound();
            go(pondScreen());
          } catch (e) {
            toast(String((e as Error).message || e));
          }
        },
      }, keep.size ? `Keep ${keep.size}` : "Keep none"),
    );
  };
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    mounted: () => void draw(),
    back: () => (go(pondScreen()), true),
  };
}

// ---- the shop -----------------------------------------------------------------------------

function shopScreen(tab: "koi" | "pond" | "more" = "koi"): Screen {
  let root: HTMLElement;
  const buy = async (cmd: string, args: Record<string, unknown>) => {
    try {
      const r: any = await call(cmd, args);
      sfx.coin();
      vibrate(15);
      if (r?.news) await newsSheet(r.news);
      void draw();
    } catch (e) {
      sfx.bad();
      toast(String((e as Error).message || e));
    }
  };
  const draw = async () => {
    const st = await call<State>("state");
    const full = st.koi.length >= st.capacity;
    const body =
      tab === "koi"
        ? h("div", { class: "col" },
            h("p", { class: "muted" }, "The dealer brings three young koi every day."),
            st.dealer.map((o) =>
              h("div", { class: "offer" },
                portrait(o.koi.look, 128, 82),
                h("div", { class: "grow" }, h("b", {}, o.koi.variety, " ", stars(o.koi.tier)), h("small", {}, `${o.koi.male ? "♂" : "♀"} · ${o.koi.size.toFixed(0)} cm · grows to about ${o.koi.max} cm`)),
                o.bought
                  ? h("span", { class: "maxed" }, "Sold")
                  : h("button", { class: `btn ${st.coins >= o.price && !full ? "primary" : ""}`, id: `buy-${o.i}`, onclick: () => (full ? toast("The pond is full") : buy("buy", { i: o.i })) }, h("span", { html: ic.coin }), ` ${o.price}`),
              ),
            ),
            full ? h("p", { class: "muted" }, "Your pond is full: make it bigger under More.") : null,
          )
        : tab === "pond"
          ? h("div", { class: "col" },
              h("p", { class: "muted" }, `Beauty ${st.beauty}. More beauty brings more visitors, and more coins.`),
              st.deco.map((d) =>
                h("div", { class: "offer deco" },
                  h("div", { class: "grow" }, h("b", {}, d.name), h("small", {}, `+${d.beauty} beauty`)),
                  d.owned
                    ? h("span", { class: "maxed" }, "In the pond")
                    : h("button", { class: `btn ${st.coins >= d.price ? "primary" : ""}`, id: `deco-${d.id}`, onclick: () => buy("deco", { id: d.id }) }, h("span", { html: ic.coin }), ` ${d.price}`),
                ),
              ),
            )
          : h("div", { class: "col" },
              st.upgrades.map((u) =>
                h("div", { class: "offer deco" },
                  h("div", { class: "grow" }, h("b", {}, u.what === "pond" ? "A bigger pond" : "A bigger food tin"), h("small", {}, u.next ? (u.what === "pond" ? `Room for ${u.next} koi (now ${u.now})` : `${u.next} handfuls (now ${u.now})`) : `${u.now}: the biggest there is`)),
                  u.price === null ? h("span", { class: "maxed" }, "Max") : h("button", { class: `btn ${st.coins >= u.price ? "primary" : ""}`, id: `up-${u.what}`, onclick: () => buy("upgrade", { what: u.what }) }, h("span", { html: ic.coin }), ` ${u.price}`),
                ),
              ),
            );
    root.replaceChildren(
      backRow("Shop", () => go(pondScreen()), coinRow(st.coins)),
      h("div", { class: "tabs" },
        (["koi", "pond", "more"] as const).map((t) => h("button", { class: `tab ${tab === t ? "on" : ""}`, onclick: () => ((tab = t), sfx.tap(), void draw()) }, t === "koi" ? "Koi" : t === "pond" ? "Pond" : "More")),
      ),
      body,
    );
  };
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    mounted: () => void draw(),
    back: () => (go(pondScreen()), true),
  };
}

// ---- the book -----------------------------------------------------------------------------

function bookScreen(): Screen {
  let root: HTMLElement;
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    async mounted() {
      const st = await call<State>("state");
      const seen = st.book.filter((b) => b.seen).length;
      const fins = bookLook("Kohaku", 31);
      fins.butterfly = true;
      root.replaceChildren(
        backRow(`Varieties · ${seen} of ${st.book.length}`, () => go(pondScreen())),
        h("div", { class: "cards book" },
          st.book.map((b) =>
            h("div", { class: `kcard ${b.seen ? "" : "unseen"}` }, portrait(bookLook(b.name), 150, 92, !b.seen), h("b", {}, b.seen ? b.name : "?"), stars(b.tier)),
          ),
          h("div", { class: `kcard ${st.butterflySeen ? "" : "unseen"}` }, portrait(fins, 150, 92, !st.butterflySeen), h("b", {}, st.butterflySeen ? "Butterfly fins" : "?"), h("small", {}, "a rare trait")),
          h("div", { class: `kcard ${st.doitsuSeen ? "" : "unseen"}` }, portrait(bookLook("Shusui"), 150, 92, !st.doitsuSeen), h("b", {}, st.doitsuSeen ? "Doitsu scales" : "?"), h("small", {}, "a rare trait")),
        ),
        h("p", { class: "muted", style: { marginTop: "12px", fontSize: "15px" } }, "Some colours hide for a generation: two koi that both carry one can have young that show it."),
      );
    },
    back: () => (go(pondScreen()), true),
  };
}

export { breedScreen, bookScreen, koiListScreen, shopScreen, spawnScreen, wait };
