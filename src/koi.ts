// Drawing koi: the pattern seen from above (from the look the core gives), a flat portrait
// for cards, and a swimming 3D koi whose body and fins bend in a wave toward the tail.
import * as THREE from "three";

export interface Look {
  base: string;
  patch: string;
  amt: number;
  patch2: string;
  amt2: number;
  sumi: number;
  net: string;
  sides: boolean;
  metallic: boolean;
  tancho: boolean;
  doitsu: boolean;
  butterfly: boolean;
  seed: number;
}

export interface KoiView {
  id: number;
  name: string;
  variety: string;
  tier: number;
  size: number;
  max: number;
  male: boolean;
  adult: boolean;
  quality: number;
  look: Look;
  value: number;
  butterfly: boolean;
  doitsu: boolean;
  hungry: boolean;
  fedMins: number;
  restMins: number;
  ageDays: number;
}

/** Example looks for the variety book. */
export const BOOK_LOOK: Record<string, Partial<Look>> = {
  Kohaku: { base: "#F5F1E8", patch: "#D8361F", amt: 0.5 },
  "Shiro Muji": { base: "#F5F1E8" },
  Chagoi: { base: "#8C6B46", net: "#6A4E30" },
  Kigoi: { base: "#EBC63E" },
  "Shiro Bekko": { base: "#F5F1E8", sumi: 0.35 },
  Asagi: { base: "#7C98AE", patch: "#D9552C", net: "#4E6A82", sides: true },
  "Taisho Sanke": { base: "#F5F1E8", patch: "#D8361F", amt: 0.5, sumi: 0.25 },
  Showa: { base: "#1F1C20", patch: "#D8361F", amt: 0.4, patch2: "#F5F1E8", amt2: 0.35 },
  "Shiro Utsuri": { base: "#1F1C20", patch2: "#F5F1E8", amt2: 0.5 },
  Tancho: { base: "#F5F1E8", patch: "#D8361F", tancho: true },
  "Ki Utsuri": { base: "#1F1C20", patch2: "#F2C230", amt2: 0.5 },
  Shusui: { base: "#93AFC4", patch: "#D9552C", sides: true, doitsu: true },
  "Yamabuki Ogon": { base: "#ECB928", metallic: true },
  "Orenji Ogon": { base: "#EE7A22", metallic: true },
  "Platinum Ogon": { base: "#E7E9EE", metallic: true },
  Hariwake: { base: "#E7E9EE", patch: "#F0A02A", amt: 0.5, metallic: true },
  Kujaku: { base: "#E7E9EE", patch: "#EA6A2A", amt: 0.5, net: "#5A5E66", metallic: true },
};

export function bookLook(variety: string, seed = 7): Look {
  return { base: "#F5F1E8", patch: "", amt: 0, patch2: "", amt2: 0, sumi: 0, net: "", sides: false, metallic: false, tancho: false, doitsu: false, butterfly: false, seed, ...BOOK_LOOK[variety] };
}

function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/** Soft patches: clusters of overlapping round blobs over the back, about `amt` of it. */
function patches(c: CanvasRenderingContext2D, w: number, h: number, color: string, amt: number, seed: number, small = false): void {
  if (!color || amt <= 0) return;
  const r = rng(seed);
  c.fillStyle = color;
  const groups = small ? 6 + Math.round(amt * 18) : 1 + Math.round(amt * 4 + r() * 1.5);
  for (let g = 0; g < groups; g++) {
    // the first patch of a red pattern sits on the head
    const u = g === 0 && !small ? 0.06 + r() * 0.1 : 0.12 + r() * 0.7;
    const v = 0.5 + (r() - 0.5) * (small ? 0.75 : 0.45);
    const size = small ? 0.025 + r() * 0.04 : 0.07 + amt * 0.12 + r() * 0.05;
    const blobs = small ? 2 : 4 + Math.floor(r() * 5);
    for (let b = 0; b < blobs; b++) {
      const bu = u + (r() - 0.5) * size * 2.2;
      const bv = v + (r() - 0.5) * size * 3.2;
      c.beginPath();
      c.ellipse(bu * w, bv * h, size * w * (0.6 + r() * 0.5), size * h * (1.4 + r() * 1.2), r() * 0.6, 0, Math.PI * 2);
      c.fill();
    }
  }
}

/** The pattern seen from above: across the canvas runs head (left) to tail (right), down it
 * runs one side of the koi to the other, with the backbone along the middle. */
export function paintPattern(look: Look, w = 512, h = 192): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  c.fillStyle = look.base;
  c.fillRect(0, 0, w, h);
  // a slightly darker back toward the tail, paler sides
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(255,255,255,0.16)");
  g.addColorStop(0.5, "rgba(0,0,0,0.04)");
  g.addColorStop(1, "rgba(255,255,255,0.16)");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  if (look.sides && look.patch) {
    for (const [y0, y1] of [[0, 0.2], [1, 0.8]]) {
      const sg = c.createLinearGradient(0, y0 * h, 0, y1 * h);
      sg.addColorStop(0, look.patch);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = sg;
      c.fillRect(w * 0.12, Math.min(y0, y1) * h, w * 0.8, 0.2 * h);
    }
  }
  if (look.net) {
    // a net of scales
    c.strokeStyle = look.net;
    c.globalAlpha = 0.55;
    c.lineWidth = 1.6;
    const s = h / 9;
    for (let x = w * 0.16; x < w * 0.94; x += s * 0.9)
      for (let y = s / 2; y < h; y += s) {
        c.beginPath();
        c.arc(x + ((y / s) % 2) * s * 0.45, y, s * 0.55, -Math.PI / 2, Math.PI / 2);
        c.stroke();
      }
    c.globalAlpha = 1;
  }
  patches(c, w, h, look.patch2, look.amt2, look.seed ^ 0x55aa);
  patches(c, w, h, look.patch, look.amt, look.seed);
  if (look.sumi > 0) patches(c, w, h, "#1D1A1C", look.sumi, look.seed ^ 0x1234, true);
  if (look.tancho) {
    c.fillStyle = "#D8361F";
    c.beginPath();
    c.arc(w * 0.1, h * 0.5, h * 0.17, 0, Math.PI * 2);
    c.fill();
  }
  if (look.doitsu) {
    // big mirror scales along the back
    c.strokeStyle = "rgba(30,40,50,0.55)";
    c.fillStyle = "rgba(255,255,255,0.18)";
    c.lineWidth = 2;
    for (let x = w * 0.2; x < w * 0.85; x += h * 0.16) {
      c.beginPath();
      c.ellipse(x, h * 0.5, h * 0.07, h * 0.06, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }
  if (look.metallic) {
    // a metallic sheen along the back, and a sparkle
    const m = c.createLinearGradient(0, 0, 0, h);
    m.addColorStop(0.2, "rgba(255,255,255,0)");
    m.addColorStop(0.5, "rgba(255,255,255,0.55)");
    m.addColorStop(0.8, "rgba(255,255,255,0)");
    c.fillStyle = m;
    c.fillRect(0, 0, w, h);
    const r = rng(look.seed);
    c.fillStyle = "rgba(255,255,255,0.8)";
    for (let i = 0; i < 60; i++) c.fillRect(r() * w, r() * h, 2, 2);
  }
  // the head is a little paler, with eyes
  const hg = c.createLinearGradient(0, 0, w * 0.16, 0);
  hg.addColorStop(0, "rgba(255,255,255,0.18)");
  hg.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = hg;
  c.fillRect(0, 0, w * 0.16, h);
  c.fillStyle = "#151515";
  for (const y of [0.2, 0.8]) {
    c.beginPath();
    c.arc(w * 0.075, h * y, h * 0.04, 0, Math.PI * 2);
    c.fill();
  }
  return cv;
}

/** Half-width of the body (as a share of its length) at t (0 = nose, 1 = root of the tail). */
export function halfWidth(t: number): number {
  const pts: Array<[number, number]> = [
    [0, 0.02],
    [0.04, 0.085],
    [0.12, 0.135],
    [0.3, 0.16],
    [0.5, 0.14],
    [0.7, 0.095],
    [0.88, 0.05],
    [1, 0.035],
  ];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [t0, w0] = pts[i - 1];
      const [t1, w1] = pts[i];
      const k = (t - t0) / (t1 - t0);
      return w0 + (w1 - w0) * (k * k * (3 - 2 * k));
    }
  }
  return 0.035;
}

/** A flat portrait of a koi seen from above, nose up, for cards. */
export function drawKoi(c: CanvasRenderingContext2D, look: Look, cx: number, cy: number, len: number, wiggle = 0, silhouette = false): void {
  const pat = silhouette ? null : paintPattern(look, 256, 96);
  const top = cy - len * 0.42;
  const L = len * 0.82;
  const sway = (t: number) => Math.sin(wiggle - t * 3.2) * len * 0.045 * t * t;
  const fin = silhouette ? "rgba(255,255,255,0.18)" : look.butterfly ? "rgba(255,248,238,0.62)" : "rgba(255,245,235,0.55)";
  const finEdge = silhouette ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.85)";
  const bf = look.butterfly ? 1.6 : 1;
  c.save();
  // the tail fin
  c.fillStyle = fin;
  c.strokeStyle = finEdge;
  c.lineWidth = 1;
  const tx = cx + sway(1);
  const ty = top + L;
  c.beginPath();
  c.moveTo(tx, ty - len * 0.02);
  c.quadraticCurveTo(tx - len * 0.17 * bf, ty + len * 0.1 * bf, tx - len * 0.12 * bf + sway(1.2), ty + len * 0.2 * bf);
  c.quadraticCurveTo(tx, ty + len * 0.1 * bf, tx + len * 0.12 * bf + sway(1.2), ty + len * 0.2 * bf);
  c.quadraticCurveTo(tx + len * 0.17 * bf, ty + len * 0.1 * bf, tx, ty - len * 0.02);
  c.fill();
  c.stroke();
  // the pectoral fins
  for (const s of [-1, 1]) {
    const fx = cx + sway(0.25) + s * len * 0.12;
    const fy = top + L * 0.25;
    c.beginPath();
    c.ellipse(fx + s * len * 0.06 * bf, fy + len * 0.06 * bf, len * 0.045 * bf, len * 0.09 * bf, s * -0.7, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  // the body
  c.beginPath();
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = cx + sway(t) + halfWidth(t) * L;
    const y = top + t * L;
    i === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
  }
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    c.lineTo(cx + sway(t) - halfWidth(t) * L, top + t * L);
  }
  c.closePath();
  if (silhouette) {
    c.fillStyle = "rgba(255,255,255,0.14)";
    c.fill();
    c.restore();
    return;
  }
  c.save();
  c.clip();
  // the pattern runs head to tail along the body: turn it to point down the card
  for (let i = 0; i < N; i++) {
    const t0 = i / N;
    const hw = halfWidth(t0 + 0.5 / N) * L;
    c.save();
    c.translate(cx + sway(t0) - hw, top + t0 * L);
    c.rotate(Math.PI / 2);
    c.scale(1, -1);
    c.drawImage(pat!, t0 * pat!.width, 0, pat!.width / N + 1, pat!.height, 0, 0, L / N + 1, 2 * hw);
    c.restore();
  }
  // a soft shade at the sides for roundness
  const sh = c.createLinearGradient(cx - len * 0.14, 0, cx + len * 0.14, 0);
  sh.addColorStop(0, "rgba(0,0,0,0.22)");
  sh.addColorStop(0.3, "rgba(0,0,0,0)");
  sh.addColorStop(0.7, "rgba(0,0,0,0)");
  sh.addColorStop(1, "rgba(0,0,0,0.22)");
  c.fillStyle = sh;
  c.fillRect(cx - len, top, len * 2, L);
  c.restore();
  c.restore();
}

// ---- 3D -------------------------------------------------------------------------------------

const BODY_RINGS = 30;
const BODY_SIDES = 16;

/** The koi's body along +x (nose at +0.5, tail root at -0.5), one unit long, with an
 * attribute `aT` (0 nose … 1 tail root) for the swimming wave. */
export function bodyGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const at: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= BODY_RINGS; i++) {
    const t = i / BODY_RINGS;
    const w = halfWidth(t);
    const hgt = w * 0.62;
    for (let j = 0; j <= BODY_SIDES; j++) {
      const a = (j / BODY_SIDES) * Math.PI * 2;
      pos.push(0.5 - t, Math.sin(a) * hgt, Math.cos(a) * w);
      uv.push(t, 0.5 + 0.5 * Math.cos(a));
      at.push(t);
    }
  }
  for (let i = 0; i < BODY_RINGS; i++)
    for (let j = 0; j < BODY_SIDES; j++) {
      const a = i * (BODY_SIDES + 1) + j;
      const b = a + BODY_SIDES + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aT", new THREE.Float32BufferAttribute(at, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The tail and the two pectoral fins as thin flat shapes, longer for butterfly koi. */
export function finGeometry(butterfly: boolean): THREE.BufferGeometry {
  const bf = butterfly ? 1.65 : 1;
  const pos: number[] = [];
  const uv: number[] = [];
  const at: number[] = [];
  const idx: number[] = [];
  const quad = (pts: Array<[number, number, number, number]>) => {
    // pts: x, y, z, t
    const base = pos.length / 3;
    for (const [x, y, z, t] of pts) {
      pos.push(x, y, z);
      uv.push((x + 0.5) % 1, (z + 0.5) % 1);
      at.push(t);
    }
    for (let i = 1; i < pts.length - 1; i++) idx.push(base, base + i, base + i + 1);
  };
  // tail: a fan behind the tail root, in two lobes
  const tl = 0.24 * bf;
  const spread = 0.17 * bf;
  quad([
    [-0.49, 0, 0, 1],
    [-0.5 - tl * 0.8, 0.01, -spread, 1 + tl],
    [-0.5 - tl * 0.55, 0.02, -spread * 0.25, 1 + tl * 0.7],
    [-0.5 - tl * 0.62, 0.02, 0, 1 + tl * 0.75],
    [-0.5 - tl * 0.55, 0.02, spread * 0.25, 1 + tl * 0.7],
    [-0.5 - tl * 0.8, 0.01, spread, 1 + tl],
  ]);
  // pectorals
  for (const s of [-1, 1]) {
    quad([
      [0.3, -0.03, s * 0.1, 0.2],
      [0.33, -0.03, s * (0.13 + 0.03 * bf), 0.17],
      [0.3 - 0.12 * bf, -0.05, s * (0.16 + 0.1 * bf), 0.2 + 0.12 * bf],
      [0.26 - 0.06 * bf, -0.04, s * 0.12, 0.26],
    ]);
  }
  // a low dorsal fin along the back
  quad([
    [0.12, 0.09, 0, 0.38],
    [-0.12, 0.13 * (butterfly ? 1.2 : 1), 0, 0.62],
    [-0.2, 0.06, 0, 0.7],
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aT", new THREE.Float32BufferAttribute(at, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Adds the swimming wave to a material: each koi passes its own phase, amplitude and bend. */
export function swimming<T extends THREE.Material>(m: T, u: { phase: { value: number }; amp: { value: number }; bend: { value: number } }): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPhase = u.phase;
    sh.uniforms.uAmp = u.amp;
    sh.uniforms.uBend = u.bend;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aT; uniform float uPhase; uniform float uAmp; uniform float uBend;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nfloat k = pow(max(aT, 0.0), 1.6);\ntransformed.z += sin(uPhase - aT * 4.2) * uAmp * k + uBend * (aT - 0.25) * (aT - 0.25);",
      );
  };
  return m;
}

let finTex: THREE.CanvasTexture | null = null;
function finTexture(): THREE.CanvasTexture {
  if (finTex) return finTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const c = cv.getContext("2d")!;
  c.fillStyle = "rgba(255,250,242,0.55)";
  c.fillRect(0, 0, 64, 64);
  c.strokeStyle = "rgba(255,255,255,0.7)";
  for (let i = 0; i < 64; i += 5) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i, 64);
    c.stroke();
  }
  finTex = new THREE.CanvasTexture(cv);
  return finTex;
}

export class KoiMesh {
  group = new THREE.Group();
  body: THREE.Mesh;
  fins: THREE.Mesh;
  u = { phase: { value: 0 }, amp: { value: 0.06 }, bend: { value: 0 } };
  private tex: THREE.CanvasTexture;

  constructor(public view: KoiView) {
    this.tex = new THREE.CanvasTexture(paintPattern(view.look));
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const bodyMat = swimming(
      new THREE.MeshStandardMaterial({ map: this.tex, roughness: view.look.metallic ? 0.25 : 0.55, metalness: view.look.metallic ? 0.45 : 0.0 }),
      this.u,
    );
    const finMat = swimming(
      new THREE.MeshStandardMaterial({ map: finTexture(), color: view.look.patch && !view.look.sides ? "#FFE9DC" : "#FFFFFF", transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, roughness: 0.6 }),
      this.u,
    );
    this.body = new THREE.Mesh(bodyGeometry(), bodyMat);
    this.fins = new THREE.Mesh(finGeometry(view.look.butterfly), finMat);
    this.body.userData.koi = this;
    this.group.add(this.body, this.fins);
    this.setSize(view.size);
  }

  setSize(cm: number): void {
    // a fry is under a unit long in the pond, a 50 cm koi about 2.4
    const s = 0.7 + cm * 0.034;
    this.group.scale.set(s, s, s);
  }

  dispose(): void {
    this.tex.dispose();
    this.body.geometry.dispose();
    this.fins.geometry.dispose();
    (this.body.material as THREE.Material).dispose();
    (this.fins.material as THREE.Material).dispose();
  }
}
