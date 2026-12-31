# Pocket Koi

A koi pond game for Android and iOS. Your pond starts with three young koi. Tap the water to
throw them a handful of food and they race for it; fed koi grow, in real time, for the next
four hours, even while the app is closed. At 25 cm they can breed: choose a female and a male,
and six fry hatch to choose from. Keep the ones you like; the rest go to the river.

Koi carry real genes. Black, brown, blue, white and yellow, red patches and black spots are
dominant or recessive as they are in koi, and some genes (metallic, the tancho spot, scaleless
doitsu scales, long butterfly fins) hide for a generation: two carriers can have young that
show what neither parent did. Seventeen varieties to find, from Kohaku and Chagoi to Tancho,
Platinum Ogon, Hariwake and Kujaku, plus the two rare traits.

Visitors come to see a beautiful pond and leave coins: more for rarer, bigger koi and for the
decorations (lily pads, lotus flowers, bamboo, a stone lantern that lights up at night,
stepping stones, a cherry tree dropping petals, a red bridge, a waterfall). The dealer brings
three young koi every day; grown koi sell for more. Coins also buy a bigger pond and a bigger
food tin.

The rules live in the Rust core: genetics and how varieties show, growth over time, the food
tin, breeding and the spawn, the dealer, values, beauty and visitors, decorations, upgrades,
the book and progress.

Free, with ads from Google AdMob: a banner at the bottom of the pond and the menus, an
optional video to fill the food tin or double the visitors' coins, and an occasional
full-screen ad after a spawn is chosen (at most every third).

Built with [Tauri 2](https://tauri.app): a Rust core shared by Android and iOS, and a
TypeScript interface drawn with three.js.

## Layout

| Path | What |
| --- | --- |
| `crates/pocketkoi-core` | Genes and varieties, growth, food, breeding, dealer, selling, visitors, decorations, upgrades, book, progress (with tests, including how hidden genes come out) |
| `src-tauri` | One `core` command into the Rust rules, and the progress file |
| `src/koi.ts` | Koi patterns painted from their genes, card portraits, the 3D koi and its swimming wave |
| `src/pond.ts` | The pond: bank, stones, floor and light, water, koi swimming and racing for food, ripples, decorations |
| `src/screens.ts` | The pond, a koi's card, the list, breeding and the spawn, the shop, the book, settings |
| `src/kit` | Shared game kit: ads (banner, rewarded, interstitial pacing), sound, screens, loop |
| `plugins/mobilekit` | Native side (Kotlin/Swift): AdMob, safe-area insets, system bars, rating prompt |
| `scripts/smoke` | Emulator smoke test and store screenshot run |

## Build

```sh
npm ci
cargo test --manifest-path crates/pocketkoi-core/Cargo.toml
npm run tauri android build -- --debug --apk --target aarch64
```

## Privacy

See [PRIVACY.md](PRIVACY.md). No account, no permissions; progress stays on the phone.
