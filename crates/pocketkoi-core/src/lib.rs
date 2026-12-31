//! Pocket Koi core: koi genetics (colour, pattern, metallic, scaleless and butterfly-fin genes,
//! how they show and how they pass on), real-time growth while the koi are fed, the food tin,
//! breeding and the spawn to choose from, the dealer's koi of the day, selling, the pond's
//! beauty and the visitors' coins, decorations, upgrades, the variety book and progress.
//! Time comes from the screens as `now` (milliseconds since 1970) with every command, so the
//! pond carries on growing while the app is closed.

mod rng;

use rng::Rng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const HOUR: f64 = 3_600_000.0;
/// Koi keep growing for this long after a feeding.
pub const FED_HOURS: f64 = 4.0;
/// Centimetres a small, fed koi grows in an hour (it slows as it nears its full size).
pub const GROW_RATE: f64 = 2.4;
/// Size a koi can breed at.
pub const ADULT: f64 = 25.0;
/// A handful of food comes back to the tin every this many hours.
pub const REFILL_HOURS: f64 = 1.25;
/// Visitors leave coins for at most this many hours before they're collected.
pub const VISIT_CAP_HOURS: f64 = 12.0;
/// Parents rest this long after spawning.
pub const REST_HOURS: f64 = 6.0;
pub const FRY_SIZE: f64 = 4.0;

/// Colour alleles, most dominant first: black, chagoi brown, asagi blue, white, yellow.
pub const COLORS: [&str; 5] = ["black", "brown", "blue", "white", "yellow"];
const B: u8 = 0;
const C: u8 = 1;
const A: u8 = 2;
const W: u8 = 3;
const Y: u8 = 4;

/// Varieties: name, rarity tier (1 common … 4 very rare).
pub const VARIETIES: [(&str, u8); 17] = [
    ("Kohaku", 1),
    ("Shiro Muji", 1),
    ("Chagoi", 1),
    ("Kigoi", 1),
    ("Shiro Bekko", 1),
    ("Asagi", 2),
    ("Taisho Sanke", 2),
    ("Showa", 2),
    ("Shiro Utsuri", 2),
    ("Tancho", 3),
    ("Ki Utsuri", 3),
    ("Shusui", 3),
    ("Yamabuki Ogon", 3),
    ("Orenji Ogon", 3),
    ("Platinum Ogon", 3),
    ("Hariwake", 4),
    ("Kujaku", 4),
];

pub fn tier(variety: &str) -> u8 {
    VARIETIES.iter().find(|v| v.0 == variety).map(|v| v.1).unwrap_or(1)
}

const NAMES: [&str; 32] = [
    "Hana", "Sora", "Yuki", "Kin", "Momo", "Taro", "Hoshi", "Kumo", "Nami", "Ume", "Riku", "Haru",
    "Kiku", "Tora", "Aki", "Mizu", "Kai", "Nori", "Suzu", "Tama", "Hikari", "Kaze", "Ren", "Yume",
    "Mochi", "Sumi", "Koto", "Fuji", "Nagi", "Hotaru", "Kurumi", "Miso",
];

/// Decorations: id, name, price, beauty.
pub const DECOS: [(&str, &str, u32, u32); 8] = [
    ("lily", "Lily pads", 40, 4),
    ("bamboo", "Bamboo", 120, 8),
    ("lotus", "Lotus flowers", 90, 7),
    ("lantern", "Stone lantern", 150, 10),
    ("stones", "Stepping stones", 220, 12),
    ("cherry", "Cherry tree", 380, 20),
    ("bridge", "Red bridge", 600, 32),
    ("waterfall", "Waterfall", 900, 48),
];

/// Pond sizes (how many koi) and the price of each step up.
pub const POND: [u32; 5] = [6, 8, 10, 12, 16];
const POND_PRICE: [u32; 4] = [250, 600, 1400, 3000];
/// Food tin sizes (handfuls) and the price of each step up.
pub const TIN: [u32; 4] = [3, 4, 5, 6];
const TIN_PRICE: [u32; 3] = [120, 350, 800];

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Genes {
    pub color: [u8; 2],
    pub red: [bool; 2],
    pub sumi: [bool; 2],
    /// Recessive: metallic (ogon) when both are set.
    pub metal: [bool; 2],
    /// Recessive: scaleless (doitsu), a row of big scales along the back.
    pub doitsu: [bool; 2],
    /// Recessive: the red is only a round spot on the head.
    pub tancho: [bool; 2],
    /// Recessive: long butterfly fins.
    pub fins: [bool; 2],
    /// How much red and how much black (0–1), passed on as an in-between.
    pub red_amt: f64,
    pub sumi_amt: f64,
    /// Full-grown size in centimetres.
    pub max_size: f64,
    /// Where the patches fall.
    pub seed: u32,
}

impl Genes {
    pub fn base(&self) -> u8 {
        self.color[0].min(self.color[1])
    }
    pub fn other(&self) -> u8 {
        self.color[0].max(self.color[1])
    }
    pub fn has_red(&self) -> bool {
        self.red[0] || self.red[1]
    }
    pub fn has_sumi(&self) -> bool {
        self.sumi[0] || self.sumi[1]
    }
    pub fn metallic(&self) -> bool {
        self.metal[0] && self.metal[1]
    }
    pub fn scaleless(&self) -> bool {
        self.doitsu[0] && self.doitsu[1]
    }
    pub fn spot(&self) -> bool {
        self.tancho[0] && self.tancho[1]
    }
    pub fn butterfly(&self) -> bool {
        self.fins[0] && self.fins[1]
    }

    /// The variety these genes show as.
    pub fn variety(&self) -> &'static str {
        let red = self.has_red();
        let sumi = self.has_sumi();
        match self.base() {
            B => {
                if red {
                    "Showa"
                } else if self.other() == Y {
                    "Ki Utsuri"
                } else {
                    "Shiro Utsuri"
                }
            }
            C => "Chagoi",
            A => {
                if self.scaleless() {
                    "Shusui"
                } else {
                    "Asagi"
                }
            }
            W if self.metallic() => {
                if red && sumi {
                    "Kujaku"
                } else if red {
                    "Hariwake"
                } else {
                    "Platinum Ogon"
                }
            }
            W => {
                if red && self.spot() {
                    "Tancho"
                } else if red && sumi {
                    "Taisho Sanke"
                } else if red {
                    "Kohaku"
                } else if sumi {
                    "Shiro Bekko"
                } else {
                    "Shiro Muji"
                }
            }
            _ if self.metallic() => {
                if red {
                    "Orenji Ogon"
                } else {
                    "Yamabuki Ogon"
                }
            }
            _ => "Kigoi",
        }
    }

    /// How well the pattern turned out, 0–100: balanced patches and a lucky layout.
    pub fn quality(&self) -> u32 {
        let v = self.variety();
        let luck = (self.seed % 1000) as f64 / 1000.0;
        let balance = match v {
            "Kohaku" | "Showa" | "Hariwake" | "Kujaku" => 1.0 - (self.red_amt - 0.5).abs() * 2.0,
            "Taisho Sanke" => 1.0 - (self.red_amt - 0.5).abs() - (self.sumi_amt - 0.3).abs(),
            "Shiro Bekko" | "Shiro Utsuri" | "Ki Utsuri" => 1.0 - (self.sumi_amt - 0.4).abs() * 2.0,
            "Tancho" => 0.6 + 0.4 * luck,
            _ => 0.8,
        };
        (45.0 + 35.0 * balance.clamp(0.0, 1.0) + 20.0 * luck).round().clamp(0.0, 100.0) as u32
    }

    /// Colours and pattern for drawing.
    pub fn look(&self) -> Value {
        let v = self.variety();
        let red = self.red_amt;
        let sumi = if self.has_sumi() { self.sumi_amt } else { 0.0 };
        let (base, patch, amt, patch2, amt2, net, sides) = match v {
            "Kohaku" => ("#F5F1E8", "#D8361F", red, "", 0.0, "", false),
            "Taisho Sanke" => ("#F5F1E8", "#D8361F", red, "", 0.0, "", false),
            "Tancho" => ("#F5F1E8", "#D8361F", 0.0, "", 0.0, "", false),
            "Shiro Bekko" | "Shiro Muji" => ("#F5F1E8", "", 0.0, "", 0.0, "", false),
            "Showa" => ("#1F1C20", "#D8361F", red * 0.8, "#F5F1E8", 0.35, "", false),
            "Shiro Utsuri" => ("#1F1C20", "", 0.0, "#F5F1E8", 0.3 + 0.4 * (1.0 - self.sumi_amt), "", false),
            "Ki Utsuri" => ("#1F1C20", "", 0.0, "#F2C230", 0.3 + 0.4 * (1.0 - self.sumi_amt), "", false),
            "Asagi" => ("#7C98AE", "#D9552C", 0.0, "", 0.0, "#4E6A82", true),
            "Shusui" => ("#93AFC4", "#D9552C", 0.0, "", 0.0, "", true),
            "Chagoi" => ("#8C6B46", "", 0.0, "", 0.0, "#6A4E30", false),
            "Kigoi" => ("#EBC63E", "", 0.0, "", 0.0, "", false),
            "Yamabuki Ogon" => ("#ECB928", "", 0.0, "", 0.0, "", false),
            "Orenji Ogon" => ("#EE7A22", "", 0.0, "", 0.0, "", false),
            "Platinum Ogon" => ("#E7E9EE", "", 0.0, "", 0.0, "", false),
            "Hariwake" => ("#E7E9EE", "#F0A02A", red, "", 0.0, "", false),
            "Kujaku" => ("#E7E9EE", "#EA6A2A", red, "", 0.0, "#5A5E66", false),
            _ => ("#F5F1E8", "", 0.0, "", 0.0, "", false),
        };
        let sumi_shown = match v {
            "Taisho Sanke" | "Shiro Bekko" => sumi.max(0.15),
            _ => 0.0,
        };
        json!({
            "base": base, "patch": patch, "amt": amt, "patch2": patch2, "amt2": amt2,
            "sumi": sumi_shown, "net": net, "sides": sides, "metallic": self.metallic() && matches!(v, "Platinum Ogon" | "Yamabuki Ogon" | "Orenji Ogon" | "Hariwake" | "Kujaku"),
            "tancho": v == "Tancho", "doitsu": self.scaleless(), "butterfly": self.butterfly(), "seed": self.seed,
        })
    }

    /// A koi from the wild: mostly common, sometimes carrying something rare unseen.
    pub fn wild(r: &mut Rng) -> Genes {
        let col = |r: &mut Rng| {
            let x = r.f();
            if x < 0.5 {
                W
            } else if x < 0.62 {
                B
            } else if x < 0.72 {
                A
            } else if x < 0.84 {
                C
            } else {
                Y
            }
        };
        let carrier = |r: &mut Rng, p: f64| [r.chance(p), r.chance(p)];
        Genes {
            color: [col(r), col(r)],
            red: carrier(r, 0.45),
            sumi: carrier(r, 0.18),
            metal: carrier(r, 0.12),
            doitsu: carrier(r, 0.1),
            tancho: carrier(r, 0.12),
            fins: carrier(r, 0.1),
            red_amt: 0.25 + r.f() * 0.5,
            sumi_amt: 0.15 + r.f() * 0.5,
            max_size: 45.0 + r.f() * 25.0,
            seed: r.next_u64() as u32,
        }
    }

    /// A child: one of each parent's two genes at every place, in-betweens for amounts and
    /// size, and now and then a change (how new things turn up).
    pub fn child(a: &Genes, b: &Genes, r: &mut Rng) -> Genes {
        let pick2 = |r: &mut Rng, x: [u8; 2], y: [u8; 2]| [x[r.range(0, 1) as usize], y[r.range(0, 1) as usize]];
        let pickb = |r: &mut Rng, x: [bool; 2], y: [bool; 2], flip: f64| {
            let mut g = [x[r.range(0, 1) as usize], y[r.range(0, 1) as usize]];
            if r.chance(flip) {
                g[r.range(0, 1) as usize] = true;
            }
            g
        };
        let mut color = pick2(r, a.color, b.color);
        if r.chance(0.03) {
            color[r.range(0, 1) as usize] = r.range(0, 4) as u8;
        }
        let around = |r: &mut Rng, x: f64, y: f64, s: f64, lo: f64, hi: f64| ((x + y) / 2.0 + (r.f() - 0.5) * 2.0 * s).clamp(lo, hi);
        Genes {
            color,
            red: pickb(r, a.red, b.red, 0.02),
            sumi: pickb(r, a.sumi, b.sumi, 0.02),
            metal: pickb(r, a.metal, b.metal, 0.03),
            doitsu: pickb(r, a.doitsu, b.doitsu, 0.03),
            tancho: pickb(r, a.tancho, b.tancho, 0.03),
            fins: pickb(r, a.fins, b.fins, 0.03),
            red_amt: around(r, a.red_amt, b.red_amt, 0.14, 0.1, 0.9),
            sumi_amt: around(r, a.sumi_amt, b.sumi_amt, 0.14, 0.05, 0.9),
            max_size: around(r, a.max_size, b.max_size, 7.0, 40.0, 95.0),
            seed: r.next_u64() as u32,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Koi {
    pub id: u32,
    pub name: String,
    pub genes: Genes,
    pub male: bool,
    pub size: f64,
    pub born: f64,
    /// Growing until this time (ms).
    pub fed_until: f64,
    /// Resting after spawning until this time (ms).
    pub rest_until: f64,
}

impl Koi {
    pub fn value(&self) -> u32 {
        let base = [8.0, 20.0, 55.0, 140.0][(tier(self.genes.variety()) - 1) as usize];
        let size = (self.size / 30.0).powf(1.5);
        let q = 0.6 + self.genes.quality() as f64 / 125.0;
        let extra = if self.genes.butterfly() { 1.5 } else { 1.0 } * if self.genes.scaleless() { 1.2 } else { 1.0 };
        ((base * size * q * extra).round() as u32).max(2)
    }

    pub fn beauty(&self) -> f64 {
        let pts = [4.0, 8.0, 16.0, 30.0][(tier(self.genes.variety()) - 1) as usize];
        pts * (0.4 + 0.6 * (self.size / 45.0).min(1.0)) * if self.genes.butterfly() { 1.3 } else { 1.0 }
    }

    pub fn adult(&self) -> bool {
        self.size >= ADULT
    }

    /// Grows over the fed part of [from, to].
    fn grow(&mut self, from: f64, to: f64) {
        let end = to.min(self.fed_until);
        if end <= from {
            return;
        }
        let mut h = (end - from) / HOUR;
        let max = self.genes.max_size;
        while h > 0.0 && self.size < max {
            let step = h.min(0.25);
            let rate = GROW_RATE * (1.0 - self.size / max).max(0.0).powf(0.7);
            self.size = (self.size + rate * step).min(max);
            h -= step;
        }
    }

    fn view(&self, now: f64) -> Value {
        let g = &self.genes;
        let v = g.variety();
        json!({
            "id": self.id, "name": self.name, "variety": v, "tier": tier(v),
            "size": (self.size * 10.0).round() / 10.0, "max": g.max_size.round(), "male": self.male,
            "adult": self.adult(), "quality": g.quality(), "look": g.look(), "value": self.value(),
            "butterfly": g.butterfly(), "doitsu": g.scaleless(),
            "hungry": self.fed_until <= now,
            "fedMins": ((self.fed_until - now) / 60_000.0).max(0.0).round(),
            "restMins": ((self.rest_until - now) / 60_000.0).max(0.0).round(),
            "ageDays": ((now - self.born) / (24.0 * HOUR)).max(0.0).floor(),
        })
    }
}

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Save {
    pub version: u32,
    pub started: bool,
    pub coins: u32,
    pub koi: Vec<Koi>,
    pub next_id: u32,
    pub last: f64,
    pub food: f64,
    pub tin: u32,
    pub pond: u32,
    pub deco: Vec<String>,
    pub visitors: f64,
    pub book: Vec<String>,
    pub butterfly_seen: bool,
    pub doitsu_seen: bool,
    pub dealer_day: i64,
    pub dealer_bought: Vec<bool>,
    pub spawn: Vec<Koi>,
    pub bred: u32,
    pub sold: u32,
    pub last_collect: u32,
    pub collect_doubled: bool,
    pub seed: u64,
}

pub struct Game {
    pub save: Save,
    dirty: bool,
}

fn day_of(now: f64) -> i64 {
    (now / (24.0 * HOUR)).floor() as i64
}

impl Game {
    pub fn load(json: Option<&str>) -> Game {
        let mut save: Save = json.and_then(|j| serde_json::from_str(j).ok()).unwrap_or_default();
        save.version = 1;
        Game { save, dirty: false }
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(&self.save).unwrap()
    }

    pub fn take_dirty(&mut self) -> bool {
        std::mem::take(&mut self.dirty)
    }

    fn rng(&mut self) -> Rng {
        self.save.seed = self.save.seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        Rng::new(self.save.seed)
    }

    pub fn capacity(&self) -> u32 {
        POND[(self.save.pond as usize).min(POND.len() - 1)]
    }

    pub fn tin_cap(&self) -> u32 {
        TIN[(self.save.tin as usize).min(TIN.len() - 1)]
    }

    pub fn beauty(&self) -> f64 {
        let k: f64 = self.save.koi.iter().map(|k| k.beauty()).sum();
        let d: u32 = DECOS.iter().filter(|d| self.save.deco.iter().any(|x| x == d.0)).map(|d| d.3).sum();
        k + d as f64
    }

    /// Visitors' coins an hour.
    pub fn rate(&self) -> f64 {
        self.beauty() / 5.0
    }

    /// The first time: three young koi and some coins.
    fn start(&mut self, now: f64) {
        let s = &mut self.save;
        s.started = true;
        s.coins = 120;
        s.last = now;
        s.food = 3.0;
        s.seed = now as u64 ^ 0x5EED_C0FFEE;
        let mk = |color: [u8; 2], red: [bool; 2], extra: &dyn Fn(&mut Genes)| {
            let mut g = Genes {
                color,
                red,
                sumi: [false, false],
                metal: [false, false],
                doitsu: [false, false],
                tancho: [false, false],
                fins: [false, false],
                red_amt: 0.5,
                sumi_amt: 0.3,
                max_size: 60.0,
                seed: 0,
            };
            extra(&mut g);
            g
        };
        let starters = [
            ("Hana", false, mk([W, W], [true, false], &|g| {
                g.tancho = [true, false];
                g.seed = 4242;
                g.red_amt = 0.48;
            })),
            ("Taro", true, mk([W, Y], [false, false], &|g| {
                g.tancho = [true, false];
                g.metal = [true, false];
                g.seed = 777;
            })),
            ("Kumo", true, mk([C, W], [false, true], &|g| {
                g.metal = [true, false];
                g.fins = [true, false];
                g.seed = 1903;
                g.max_size = 70.0;
            })),
        ];
        for (name, male, g) in starters {
            let id = self.save.next_id;
            self.save.next_id += 1;
            self.save.koi.push(Koi { id, name: name.into(), genes: g, male, size: 14.0, born: now, fed_until: now, rest_until: 0.0 });
        }
        for i in 0..self.save.koi.len() {
            let v = self.save.koi[i].genes.variety();
            if !self.save.book.iter().any(|b| b == v) {
                self.save.book.push(v.to_string());
            }
        }
        self.dirty = true;
    }

    /// Time passes: koi grow while fed, the tin refills, visitors leave coins.
    pub fn tick(&mut self, now: f64) {
        if !self.save.started {
            self.start(now);
            return;
        }
        let from = self.save.last;
        if now <= from {
            // a clock turned back: start counting from here
            self.save.last = now;
            return;
        }
        let to = now.min(from + 60.0 * 24.0 * HOUR);
        for k in &mut self.save.koi {
            k.grow(from, to);
        }
        let h = (to - from) / HOUR;
        self.save.food = (self.save.food + h / REFILL_HOURS).min(self.tin_cap() as f64);
        let rate = self.rate();
        self.save.visitors = (self.save.visitors + rate * h).min(rate * VISIT_CAP_HOURS).max(self.save.visitors.min(rate * VISIT_CAP_HOURS));
        self.save.last = now;
        self.dirty = true;
    }

    fn dealer(&mut self, now: f64) -> Vec<(Koi, u32)> {
        let day = day_of(now);
        if self.save.dealer_day != day {
            self.save.dealer_day = day;
            self.save.dealer_bought = vec![false; 3];
            self.dirty = true;
        }
        let mut r = Rng::new(0xDEA1 ^ (day as u64).wrapping_mul(0x9E37_79B9));
        (0..3)
            .map(|i| {
                // the third is something less common, the first two everyday koi
                let g = loop {
                    let g = Genes::wild(&mut r);
                    let t = tier(g.variety());
                    if (i < 2 && t == 1) || (i == 2 && t == 2) {
                        break g;
                    }
                };
                let k = Koi {
                    id: 0,
                    name: NAMES[(g.seed % NAMES.len() as u32) as usize].into(),
                    genes: g,
                    male: r.chance(0.5),
                    size: 10.0 + r.f() * 5.0,
                    born: now,
                    fed_until: now,
                    rest_until: 0.0,
                };
                let price = (k.value() as f64 * 1.6 + 25.0 + i as f64 * 20.0).round() as u32;
                (k, price)
            })
            .collect()
    }

    /// Adds a koi to the pond and to the book; the coins for a new variety.
    fn add(&mut self, mut k: Koi, now: f64) -> Option<Value> {
        k.id = self.save.next_id;
        self.save.next_id += 1;
        k.fed_until = k.fed_until.max(now);
        let v = k.genes.variety();
        let mut news = None;
        if !self.save.book.iter().any(|b| b == v) {
            self.save.book.push(v.to_string());
            let reward = 20 * tier(v) as u32;
            self.save.coins += reward;
            news = Some(json!({"variety": v, "tier": tier(v), "reward": reward}));
        }
        if k.genes.butterfly() && !self.save.butterfly_seen {
            self.save.butterfly_seen = true;
            self.save.coins += 40;
            news = Some(json!({"variety": "Butterfly fins", "tier": 3, "reward": 40}));
        }
        if k.genes.scaleless() && !self.save.doitsu_seen {
            self.save.doitsu_seen = true;
            self.save.coins += 30;
            news = news.or(Some(json!({"variety": "Doitsu scales", "tier": 2, "reward": 30})));
        }
        self.save.koi.push(k);
        news
    }

    fn state(&mut self, now: f64) -> Value {
        let offers = self.dealer(now);
        let s = &self.save;
        let deco: Vec<Value> = DECOS
            .iter()
            .map(|d| json!({"id": d.0, "name": d.1, "price": d.2, "beauty": d.3, "owned": s.deco.iter().any(|x| x == d.0)}))
            .collect();
        let book: Vec<Value> = VARIETIES
            .iter()
            .map(|v| json!({"name": v.0, "tier": v.1, "seen": s.book.iter().any(|b| b == v.0)}))
            .collect();
        let food_have = s.food.floor() as u32;
        let next = if food_have >= self.tin_cap() { 0.0 } else { (1.0 - s.food.fract()) * REFILL_HOURS * 3600.0 };
        let pond_next = POND_PRICE.get(s.pond as usize).copied();
        let tin_next = TIN_PRICE.get(s.tin as usize).copied();
        json!({
            "coins": s.coins,
            "koi": s.koi.iter().map(|k| k.view(now)).collect::<Vec<_>>(),
            "capacity": self.capacity(),
            "food": {"have": food_have, "cap": self.tin_cap(), "nextSecs": next.round()},
            "visitors": {"coins": s.visitors.floor(), "rate": (self.rate() * 10.0).round() / 10.0, "full": s.visitors >= self.rate() * VISIT_CAP_HOURS - 0.5},
            "beauty": self.beauty().round(),
            "deco": deco,
            "upgrades": [
                {"what": "pond", "now": self.capacity(), "next": POND.get(s.pond as usize + 1), "price": pond_next},
                {"what": "tin", "now": self.tin_cap(), "next": TIN.get(s.tin as usize + 1), "price": tin_next},
            ],
            "dealer": offers.iter().enumerate().map(|(i, (k, p))| json!({"i": i, "koi": k.view(now), "price": p, "bought": s.dealer_bought.get(i).copied().unwrap_or(false)})).collect::<Vec<_>>(),
            "spawn": s.spawn.iter().map(|k| k.view(now)).collect::<Vec<_>>(),
            "book": book,
            "butterflySeen": s.butterfly_seen,
            "doitsuSeen": s.doitsu_seen,
            "bred": s.bred,
            "sold": s.sold,
            "canDouble": s.last_collect > 0 && !s.collect_doubled,
        })
    }

    fn find(&self, id: u64) -> Result<usize, String> {
        self.save.koi.iter().position(|k| k.id as u64 == id).ok_or_else(|| "That koi isn't in the pond".into())
    }

    pub fn dispatch(&mut self, cmd: &str, args: &Value) -> Result<Value, String> {
        let now = args["now"].as_f64().unwrap_or(self.save.last);
        if cmd != "reset" {
            self.tick(now);
        }
        match cmd {
            "state" => Ok(self.state(now)),
            "feed" => {
                if self.save.food < 1.0 {
                    return Err("The food tin is empty".into());
                }
                if self.save.koi.iter().all(|k| k.fed_until > now + 2.0 * HOUR) {
                    return Err("They're full for now".into());
                }
                self.save.food -= 1.0;
                for k in &mut self.save.koi {
                    k.fed_until = k.fed_until.max(now + FED_HOURS * HOUR);
                }
                self.dirty = true;
                Ok(self.state(now))
            }
            "refill" => {
                self.save.food = self.tin_cap() as f64;
                self.dirty = true;
                Ok(self.state(now))
            }
            "collect" => {
                let got = self.save.visitors.floor() as u32;
                if got == 0 {
                    return Err("No visitors' coins yet".into());
                }
                self.save.visitors -= got as f64;
                self.save.coins += got;
                self.save.last_collect = got;
                self.save.collect_doubled = false;
                self.dirty = true;
                Ok(json!({"coins": got, "state": self.state(now)}))
            }
            "double" => {
                if self.save.last_collect == 0 || self.save.collect_doubled {
                    return Err("Nothing to double".into());
                }
                self.save.coins += self.save.last_collect;
                self.save.collect_doubled = true;
                self.dirty = true;
                Ok(self.state(now))
            }
            "buy" => {
                let i = args["i"].as_u64().ok_or("Which koi?")? as usize;
                let offers = self.dealer(now);
                let (k, price) = offers.get(i).cloned().ok_or("No such koi")?;
                if self.save.dealer_bought.get(i).copied().unwrap_or(false) {
                    return Err("Already sold today".into());
                }
                if self.save.koi.len() as u32 >= self.capacity() {
                    return Err("The pond is full".into());
                }
                if self.save.coins < price {
                    return Err("Not enough coins yet".into());
                }
                self.save.coins -= price;
                self.save.dealer_bought[i] = true;
                let news = self.add(k, now);
                self.dirty = true;
                Ok(json!({"news": news, "state": self.state(now)}))
            }
            "sell" => {
                let i = self.find(args["id"].as_u64().ok_or("Which koi?")?)?;
                if self.save.koi.len() <= 2 {
                    return Err("Keep at least two koi in the pond".into());
                }
                let k = self.save.koi.remove(i);
                let v = k.value();
                self.save.coins += v;
                self.save.sold += 1;
                self.dirty = true;
                Ok(json!({"coins": v, "state": self.state(now)}))
            }
            "rename" => {
                let i = self.find(args["id"].as_u64().ok_or("Which koi?")?)?;
                let name: String = args["name"].as_str().unwrap_or("").trim().chars().filter(|c| !c.is_control()).take(16).collect();
                if name.is_empty() {
                    return Err("A koi needs a name".into());
                }
                self.save.koi[i].name = name;
                self.dirty = true;
                Ok(self.state(now))
            }
            "breed" => {
                if !self.save.spawn.is_empty() {
                    return Err("Choose from the last spawn first".into());
                }
                let a = self.find(args["a"].as_u64().ok_or("Which koi?")?)?;
                let b = self.find(args["b"].as_u64().ok_or("Which koi?")?)?;
                let (ka, kb) = (&self.save.koi[a], &self.save.koi[b]);
                if a == b || ka.male == kb.male {
                    return Err("It takes a male and a female".into());
                }
                if !ka.adult() || !kb.adult() {
                    return Err(format!("Both need to be {ADULT} cm or more"));
                }
                if ka.rest_until > now || kb.rest_until > now {
                    return Err("One of them is still resting".into());
                }
                let (ga, gb) = (ka.genes, kb.genes);
                let mut r = self.rng();
                let fry: Vec<Koi> = (0..6)
                    .map(|_| {
                        let g = Genes::child(&ga, &gb, &mut r);
                        Koi {
                            id: 0,
                            name: NAMES[(g.seed % NAMES.len() as u32) as usize].into(),
                            genes: g,
                            male: r.chance(0.5),
                            size: FRY_SIZE,
                            born: now,
                            fed_until: now,
                            rest_until: 0.0,
                        }
                    })
                    .collect();
                self.save.koi[a].rest_until = now + REST_HOURS * HOUR;
                self.save.koi[b].rest_until = now + REST_HOURS * HOUR;
                self.save.spawn = fry;
                self.save.bred += 1;
                self.dirty = true;
                Ok(self.state(now))
            }
            "keep" => {
                let picks: Vec<usize> = args["picks"].as_array().map(|a| a.iter().filter_map(|x| x.as_u64()).map(|x| x as usize).collect()).unwrap_or_default();
                let mut picks = picks;
                picks.sort_unstable();
                picks.dedup();
                if picks.iter().any(|&i| i >= self.save.spawn.len()) {
                    return Err("No such fry".into());
                }
                if self.save.koi.len() + picks.len() > self.capacity() as usize {
                    return Err("Not enough room in the pond".into());
                }
                let spawn = std::mem::take(&mut self.save.spawn);
                let mut news = vec![];
                for i in picks {
                    if let Some(n) = self.add(spawn[i].clone(), now) {
                        news.push(n);
                    }
                }
                self.dirty = true;
                Ok(json!({"news": news, "state": self.state(now)}))
            }
            "deco" => {
                let id = args["id"].as_str().unwrap_or("");
                let d = DECOS.iter().find(|d| d.0 == id).ok_or("No such decoration")?;
                if self.save.deco.iter().any(|x| x == id) {
                    return Err("Already in the pond".into());
                }
                if self.save.coins < d.2 {
                    return Err("Not enough coins yet".into());
                }
                self.save.coins -= d.2;
                self.save.deco.push(id.to_string());
                self.dirty = true;
                Ok(self.state(now))
            }
            "upgrade" => {
                let what = args["what"].as_str().unwrap_or("");
                let (lvl, prices): (u32, &[u32]) = match what {
                    "pond" => (self.save.pond, &POND_PRICE),
                    "tin" => (self.save.tin, &TIN_PRICE),
                    _ => return Err("No such upgrade".into()),
                };
                let p = *prices.get(lvl as usize).ok_or("Already the biggest")?;
                if self.save.coins < p {
                    return Err("Not enough coins yet".into());
                }
                self.save.coins -= p;
                if what == "pond" {
                    self.save.pond += 1;
                } else {
                    self.save.tin += 1;
                    self.save.food += 1.0;
                }
                self.dirty = true;
                Ok(self.state(now))
            }
            "reset" => {
                *self = Game::load(None);
                self.tick(now);
                self.dirty = true;
                Ok(self.state(now))
            }
            _ => Err(format!("Unknown command {cmd}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const T0: f64 = 1_798_000_000_000.0;

    fn run(g: &mut Game, cmd: &str, a: Value) -> Value {
        g.dispatch(cmd, &a).unwrap()
    }

    fn genes(color: [u8; 2]) -> Genes {
        Genes { color, red: [false; 2], sumi: [false; 2], metal: [false; 2], doitsu: [false; 2], tancho: [false; 2], fins: [false; 2], red_amt: 0.5, sumi_amt: 0.3, max_size: 60.0, seed: 1 }
    }

    #[test]
    fn genes_show_as_varieties() {
        let mut g = genes([W, W]);
        assert_eq!(g.variety(), "Shiro Muji");
        g.red = [true, false];
        assert_eq!(g.variety(), "Kohaku");
        g.sumi = [false, true];
        assert_eq!(g.variety(), "Taisho Sanke");
        g.sumi = [false, false];
        g.tancho = [true, true];
        assert_eq!(g.variety(), "Tancho");
        g.metal = [true, true];
        assert_eq!(g.variety(), "Hariwake");
        g.sumi = [true, true];
        assert_eq!(g.variety(), "Kujaku");
        let mut b = genes([W, B]);
        assert_eq!(b.variety(), "Shiro Utsuri");
        b.red = [true, true];
        assert_eq!(b.variety(), "Showa");
        assert_eq!(genes([Y, B]).variety(), "Ki Utsuri");
        assert_eq!(genes([C, B]).variety(), "Shiro Utsuri");
        assert_eq!(genes([C, A]).variety(), "Chagoi");
        let mut a = genes([A, Y]);
        assert_eq!(a.variety(), "Asagi");
        a.doitsu = [true, true];
        assert_eq!(a.variety(), "Shusui");
        let mut y = genes([Y, Y]);
        assert_eq!(y.variety(), "Kigoi");
        y.metal = [true, true];
        assert_eq!(y.variety(), "Yamabuki Ogon");
        y.red = [false, true];
        assert_eq!(y.variety(), "Orenji Ogon");
        let mut p = genes([W, Y]);
        p.metal = [true, true];
        assert_eq!(p.variety(), "Platinum Ogon");
        // every variety in the list can turn up
        for v in VARIETIES {
            let mut r = Rng::new(9);
            let mut found = false;
            for _ in 0..200_000 {
                let mut g = Genes::wild(&mut r);
                g.metal = [r.chance(0.3), r.chance(0.3)];
                g.tancho = [r.chance(0.4), r.chance(0.4)];
                g.doitsu = [r.chance(0.4), r.chance(0.4)];
                if g.variety() == v.0 {
                    found = true;
                    break;
                }
            }
            assert!(found, "{} never turned up", v.0);
        }
    }

    #[test]
    fn hidden_genes_come_out_in_a_quarter_of_the_young() {
        // two carriers of the metallic gene: about one in four of the young is metallic
        let mut a = genes([W, W]);
        a.metal = [true, false];
        let b = a;
        let mut r = Rng::new(5);
        let n = 20_000;
        let shown = (0..n).filter(|_| Genes::child(&a, &b, &mut r).metallic()).count();
        let share = shown as f64 / n as f64;
        assert!((0.23..0.32).contains(&share), "{share}");
        // a dominant gene from one parent shows in about half
        let mut c = genes([W, W]);
        c.red = [true, false];
        let d = genes([W, W]);
        let red = (0..n).filter(|_| Genes::child(&c, &d, &mut r).has_red()).count() as f64 / n as f64;
        assert!((0.47..0.56).contains(&red), "{red}");
        // amounts and size land between the parents
        let mut e = genes([W, W]);
        e.red_amt = 0.2;
        e.max_size = 50.0;
        let mut f = genes([W, W]);
        f.red_amt = 0.8;
        f.max_size = 80.0;
        let k = Genes::child(&e, &f, &mut r);
        assert!((0.3..=0.7).contains(&k.red_amt) && (55.0..=72.0).contains(&k.max_size));
    }

    #[test]
    fn start_feed_grow_and_refill() {
        let mut g = Game::load(None);
        let s = run(&mut g, "state", json!({"now": T0}));
        assert_eq!(s["koi"].as_array().unwrap().len(), 3);
        assert_eq!(s["coins"], 120);
        assert_eq!(s["food"]["have"], 3);
        assert_eq!(s["koi"][0]["variety"], "Kohaku");
        assert_eq!(s["koi"][1]["variety"], "Shiro Muji");
        assert_eq!(s["koi"][2]["variety"], "Chagoi");
        // unfed koi don't grow
        run(&mut g, "state", json!({"now": T0 + 5.0 * HOUR}));
        assert_eq!(g.save.koi[0].size, 14.0);
        // fed: four hours of growing, then they stop
        run(&mut g, "feed", json!({"now": T0 + 5.0 * HOUR}));
        assert_eq!(g.save.food, 2.0);
        run(&mut g, "state", json!({"now": T0 + 15.0 * HOUR}));
        let grown = g.save.koi[0].size;
        assert!(grown > 20.0 && grown < 14.0 + GROW_RATE * FED_HOURS + 0.01, "{grown}");
        // feeding again straight away when they're full is refused
        run(&mut g, "feed", json!({"now": T0 + 15.0 * HOUR}));
        assert!(g.dispatch("feed", &json!({"now": T0 + 15.5 * HOUR})).is_err());
        // the tin refills over time up to its size
        g.save.food = 0.0;
        assert!(g.dispatch("feed", &json!({"now": T0 + 15.5 * HOUR})).is_err());
        run(&mut g, "state", json!({"now": T0 + 40.0 * HOUR}));
        assert_eq!(g.save.food, 3.0);
        // growth slows near the full size and never passes it
        let mut k = g.save.koi[0].clone();
        k.fed_until = f64::MAX;
        k.grow(0.0, 1000.0 * HOUR);
        assert!((k.size - k.genes.max_size).abs() < 1e-9);
        // a clock turned back is ignored
        let before = g.save.koi[0].size;
        run(&mut g, "state", json!({"now": T0}));
        assert_eq!(g.save.koi[0].size, before);
    }

    #[test]
    fn visitors_come_for_the_beauty() {
        let mut g = Game::load(None);
        run(&mut g, "state", json!({"now": T0}));
        assert!(g.dispatch("collect", &json!({"now": T0})).is_err());
        let rate = g.rate();
        assert!(rate > 1.0);
        run(&mut g, "state", json!({"now": T0 + 2.0 * HOUR}));
        let r = run(&mut g, "collect", json!({"now": T0 + 2.0 * HOUR}));
        assert_eq!(r["coins"].as_u64().unwrap(), (rate * 2.0).floor() as u64);
        // at most twelve hours' worth waits
        run(&mut g, "state", json!({"now": T0 + 100.0 * HOUR}));
        assert!(g.save.visitors <= g.rate() * VISIT_CAP_HOURS + 1e-6);
        let c = g.save.coins;
        let r = run(&mut g, "collect", json!({"now": T0 + 100.0 * HOUR}));
        let got = r["coins"].as_u64().unwrap() as u32;
        run(&mut g, "double", json!({"now": T0 + 100.0 * HOUR}));
        assert_eq!(g.save.coins, c + got * 2);
        assert!(g.dispatch("double", &json!({"now": T0 + 100.0 * HOUR})).is_err());
        // decorations add beauty
        g.save.coins = 1000;
        let b = g.beauty();
        run(&mut g, "deco", json!({"now": T0 + 100.0 * HOUR, "id": "lantern"}));
        assert_eq!(g.beauty(), b + 10.0);
        assert!(g.dispatch("deco", &json!({"now": T0 + 100.0 * HOUR, "id": "lantern"})).is_err());
    }

    #[test]
    fn breeding_and_choosing_the_young() {
        let mut g = Game::load(None);
        run(&mut g, "state", json!({"now": T0}));
        let (hana, taro) = (g.save.koi[0].id as u64, g.save.koi[1].id as u64);
        // too young
        assert!(g.dispatch("breed", &json!({"now": T0, "a": hana, "b": taro})).is_err());
        for k in &mut g.save.koi {
            k.size = 30.0;
        }
        // two males
        let kumo = g.save.koi[2].id as u64;
        assert!(g.dispatch("breed", &json!({"now": T0, "a": taro, "b": kumo})).is_err());
        let s = run(&mut g, "breed", json!({"now": T0, "a": hana, "b": taro}));
        assert_eq!(s["spawn"].as_array().unwrap().len(), 6);
        assert!(g.dispatch("breed", &json!({"now": T0, "a": hana, "b": kumo})).is_err());
        // the pond holds six: three more fit
        assert!(g.dispatch("keep", &json!({"now": T0, "picks": [0, 1, 2, 3]})).is_err());
        let r = run(&mut g, "keep", json!({"now": T0, "picks": [0, 2, 5]}));
        assert_eq!(g.save.koi.len(), 6);
        assert!(g.save.spawn.is_empty());
        assert!(r["news"].is_array());
        assert!(g.save.koi.iter().skip(3).all(|k| k.size == FRY_SIZE));
        // parents rest
        assert!(g.dispatch("breed", &json!({"now": T0 + HOUR, "a": hana, "b": kumo})).is_err());
        assert!(g.dispatch("breed", &json!({"now": T0 + 7.0 * HOUR, "a": hana, "b": kumo})).is_ok());
        // Hana (tancho carrier) and Taro (tancho carrier) can have a Tancho, over many spawns
        let mut seen = std::collections::HashSet::new();
        let mut r = Rng::new(3);
        for _ in 0..2000 {
            seen.insert(Genes::child(&g.save.koi[0].genes, &g.save.koi[1].genes, &mut r).variety());
        }
        assert!(seen.contains("Tancho") && seen.contains("Kohaku") && seen.contains("Platinum Ogon"), "{seen:?}");
    }

    #[test]
    fn dealer_selling_upgrades_and_save() {
        let mut g = Game::load(None);
        let s = run(&mut g, "state", json!({"now": T0}));
        let offers = s["dealer"].as_array().unwrap().clone();
        assert_eq!(offers.len(), 3);
        assert_eq!(offers[2]["koi"]["tier"], 2);
        assert_eq!(offers[0]["koi"]["tier"], 1);
        // the same day, the same koi; a new day, new ones
        let s2 = run(&mut g, "state", json!({"now": T0 + 60_000.0}));
        assert_eq!(s2["dealer"][0]["koi"]["variety"], offers[0]["koi"]["variety"]);
        let p0 = offers[0]["price"].as_u64().unwrap() as u32;
        g.save.coins = p0;
        let r = run(&mut g, "buy", json!({"now": T0, "i": 0}));
        assert_eq!(g.save.koi.len(), 4);
        assert_eq!(g.save.coins, r["state"]["coins"].as_u64().unwrap() as u32);
        assert!(g.dispatch("buy", &json!({"now": T0, "i": 0})).is_err());
        // selling: bigger koi are worth more; the last two stay
        let id = g.save.koi[3].id as u64;
        let small = g.save.koi[3].value();
        g.save.koi[3].size = 50.0;
        assert!(g.save.koi[3].value() > small * 3);
        let c = g.save.coins;
        let r = run(&mut g, "sell", json!({"now": T0, "id": id}));
        assert_eq!(g.save.coins, c + r["coins"].as_u64().unwrap() as u32);
        let id2 = g.save.koi[2].id;
        run(&mut g, "sell", json!({"now": T0, "id": id2}));
        let id1 = g.save.koi[1].id;
        assert!(g.dispatch("sell", &json!({"now": T0, "id": id1})).is_err());
        // upgrades
        g.save.coins = 10_000;
        run(&mut g, "upgrade", json!({"now": T0, "what": "pond"}));
        assert_eq!(g.capacity(), 8);
        run(&mut g, "upgrade", json!({"now": T0, "what": "tin"}));
        assert_eq!(g.tin_cap(), 4);
        // rename, save and load
        let id0 = g.save.koi[0].id;
        run(&mut g, "rename", json!({"now": T0, "id": id0, "name": "  Princess Pearl the Third of the Pond  "}));
        assert_eq!(g.save.koi[0].name, "Princess Pearl t");
        let saved = g.to_json();
        let mut g2 = Game::load(Some(&saved));
        let s = run(&mut g2, "state", json!({"now": T0 + HOUR}));
        assert_eq!(s["capacity"], 8);
        assert_eq!(g2.save.koi.len(), 2);
        let mut g3 = Game::load(Some("nonsense"));
        run(&mut g3, "reset", json!({"now": T0}));
        assert_eq!(g3.save.koi.len(), 3);
    }
}
