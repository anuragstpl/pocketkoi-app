// The pond: a garden pool seen from above, with stone edges, a pebbled floor with moving
// light, the water's surface, the koi swimming about (wandering, keeping apart, turning from
// the edge, racing for food), ripples, and the decorations bought for it.
import * as THREE from "three";
import { KoiMesh, type KoiView } from "./koi";

export interface PondEvents {
  koi(k: KoiView): void;
  water(x: number, z: number, sx: number, sy: number): void;
  ate?(): void;
}

const A = 4.0; // half-width of the pond (x)
const B = 6.6; // half-length (z)
const DEEP = -1.4;

const outline = (th: number) => 1 + 0.06 * Math.sin(3 * th + 0.5) + 0.04 * Math.sin(5 * th + 1.3);
/** A point on the pond's edge at angle th, pulled in by `k` (1 = the edge). */
const edge = (th: number, k = 1) => new THREE.Vector2(A * outline(th) * Math.cos(th) * k, B * outline(th) * Math.sin(th) * k);
/** How far out a point is: 1 on the edge. */
function reach(x: number, z: number): number {
  const th = Math.atan2(z / B, x / A);
  const e = outline(th);
  return Math.hypot(x / (A * e), z / (B * e));
}

interface Fish {
  mesh: KoiMesh;
  shadow: THREE.Mesh;
  x: number;
  z: number;
  y: number;
  dir: number;
  speed: number;
  tx: number;
  tz: number;
  wander: number;
  turn: number;
  depth: number;
  gulp: number;
  seed: number;
}

interface Pellet {
  m: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
}

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = 1): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}

function speckle(c: CanvasRenderingContext2D, w: number, h: number, n: number, cols: string[], size = 3): void {
  for (let i = 0; i < n; i++) {
    c.fillStyle = cols[i % cols.length];
    c.globalAlpha = 0.2 + Math.random() * 0.5;
    const r = 0.5 + Math.random() * size;
    c.beginPath();
    c.ellipse(Math.random() * w, Math.random() * h, r, r * (0.6 + Math.random() * 0.5), Math.random() * 3, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

export class Pond {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(46, 1, 0.5, 300);
  fish = new Map<number, Fish>();
  private pellets: Pellet[] = [];
  private ripples: Array<{ m: THREE.Mesh; t: number; life: number; s: number }> = [];
  private petals: Array<{ m: THREE.Mesh; x: number; y: number; z: number; vy: number; life: number; floating: boolean; spin: number }> = [];
  private water!: THREE.ShaderMaterial;
  private floor!: THREE.ShaderMaterial;
  private decoGroup = new THREE.Group();
  private decoIds = "";
  private decoAnim: Array<(t: number, dt: number) => void> = [];
  private disposables: Array<{ dispose(): void }> = [];
  private t = 0;
  private ro: ResizeObserver;
  private ray = new THREE.Raycaster();
  private shadowTex: THREE.CanvasTexture;
  private pelletGeo = new THREE.SphereGeometry(0.12, 8, 6);
  private pelletMat = new THREE.MeshLambertMaterial({ color: "#D9873F", emissive: "#3A1A05" });
  private rippleGeo = new THREE.RingGeometry(0.86, 1, 48);
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private night = false;
  private lantern: THREE.PointLight | null = null;
  private hasPetals = false;
  private hasFalls = false;
  /** Title-style slow drift of the camera. */
  drift = true;

  constructor(private canvas: HTMLCanvasElement, private ev: PondEvents) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.shadowTex = canvasTex(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, "rgba(0,0,0,0.55)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    });
    this.build();
    this.scene.add(this.decoGroup);
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(canvas);
    this.fit();
  }

  private add<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  private fit(): void {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, r.width);
    const h = Math.max(1, r.height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = 44;
    this.camera.updateProjectionMatrix();
    // stand far enough back that the whole pond fits, a little tilted toward the far end
    const vf = Math.tan((this.camera.fov * Math.PI) / 360);
    const needW = (A * 1.18) / (vf * this.camera.aspect);
    const needH = (B * 0.98) / vf;
    const d = Math.max(needW, needH);
    this.camera.position.set(0, d * 0.84, d * 0.56);
    this.camera.lookAt(0, -0.6, 1.1);
  }

  private build(): void {
    const hour = new Date().getHours();
    this.night = hour >= 19 || hour < 6;
    const evening = hour >= 17 && hour < 19;
    this.scene.background = new THREE.Color(this.night ? "#0B1A1C" : "#2D4A2E");
    this.hemi = new THREE.HemisphereLight(this.night ? "#8FA9C8" : "#FFFFFF", this.night ? "#1C2A24" : "#4F6B3A", this.night ? 0.55 : 1.35);
    this.sun = new THREE.DirectionalLight(evening ? "#FFC690" : this.night ? "#9FB7FF" : "#FFF6E6", this.night ? 0.45 : 1.5);
    this.sun.position.set(-6, 14, 5);
    this.scene.add(this.hemi, this.sun);

    // the bank: grass and moss, with the pond cut out of it
    const pts = Array.from({ length: 96 }, (_, i) => edge((i / 96) * Math.PI * 2));
    const bank = new THREE.Shape([new THREE.Vector2(-60, -60), new THREE.Vector2(60, -60), new THREE.Vector2(60, 60), new THREE.Vector2(-60, 60)]);
    bank.holes.push(new THREE.Path(pts.slice().reverse()));
    const grass = this.add(
      canvasTex(256, 256, (c) => {
        c.fillStyle = "#4E7A3A";
        c.fillRect(0, 0, 256, 256);
        speckle(c, 256, 256, 2500, ["#3D6630", "#6A9550", "#5A8743", "#2F5326"], 2.5);
        speckle(c, 256, 256, 60, ["#E8E2B8", "#F3C1C9"], 1.2);
      }, 1),
    );
    const bankGeo = this.add(new THREE.ShapeGeometry(bank, 1));
    bankGeo.rotateX(-Math.PI / 2);
    const uvs = bankGeo.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) / 6, uvs.getY(i) / 6);
    const bankMesh = new THREE.Mesh(bankGeo, this.add(new THREE.MeshLambertMaterial({ map: grass, color: this.night ? "#6F8A7A" : "#FFFFFF" })));
    bankMesh.position.y = 0.32;
    this.scene.add(bankMesh);

    // the pond's wall, from the bank down to the floor
    const wall: number[] = [];
    const wuv: number[] = [];
    const widx: number[] = [];
    pts.forEach((p, i) => {
      wall.push(p.x, 0.33, p.y, p.x * 0.96, DEEP, p.y * 0.96);
      wuv.push(i / 8, 1, i / 8, 0);
    });
    for (let i = 0; i < pts.length; i++) {
      const a = i * 2;
      const b = ((i + 1) % pts.length) * 2;
      widx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const wallGeo = this.add(new THREE.BufferGeometry());
    wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wall, 3));
    wallGeo.setAttribute("uv", new THREE.Float32BufferAttribute(wuv, 2));
    wallGeo.setIndex(widx);
    wallGeo.computeVertexNormals();
    const moss = this.add(
      canvasTex(128, 128, (c) => {
        c.fillStyle = "#2E3B2F";
        c.fillRect(0, 0, 128, 128);
        speckle(c, 128, 128, 700, ["#3E5A3A", "#1F2A22", "#56705A"], 4);
      }),
    );
    this.scene.add(new THREE.Mesh(wallGeo, this.add(new THREE.MeshLambertMaterial({ map: moss, side: THREE.DoubleSide }))));

    // the floor: pebbles with light moving over them
    const pebbles = this.add(
      canvasTex(256, 256, (c) => {
        c.fillStyle = "#6E7A63";
        c.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 700; i++) {
          const x = Math.random() * 256;
          const y = Math.random() * 256;
          const r = 2.5 + Math.random() * 6;
          const shade = 95 + Math.random() * 80;
          const warm = Math.random() < 0.3 ? 14 : 0;
          c.fillStyle = `rgb(${shade + warm},${shade + 6},${shade - 10})`;
          c.beginPath();
          c.ellipse(x, y, r, r * 0.75, Math.random() * 3, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = "rgba(0,0,0,0.18)";
          c.beginPath();
          c.ellipse(x + 1.2, y + 1.4, r, r * 0.75, 0, 0, Math.PI * 2);
          c.globalCompositeOperation = "destination-over";
          c.fill();
          c.globalCompositeOperation = "source-over";
        }
      }, 1),
    );
    const floorGeo = this.add(new THREE.ShapeGeometry(new THREE.Shape(pts.map((p) => p.clone().multiplyScalar(0.97))), 1));
    floorGeo.rotateX(-Math.PI / 2);
    this.floor = this.add(
      new THREE.ShaderMaterial({
        uniforms: { map: { value: pebbles }, time: { value: 0 }, dim: { value: this.night ? 0.45 : 1.0 } },
        vertexShader: "varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
        fragmentShader: `uniform sampler2D map; uniform float time; uniform float dim; varying vec2 vP;
          float cell(vec2 p){ vec2 q = p + vec2(sin(p.y*1.3+time*0.6), cos(p.x*1.1-time*0.5))*0.35; vec2 f = fract(q) - 0.5; return length(f); }
          void main(){ vec3 col = texture2D(map, vP/2.4).rgb;
            float c1 = cell(vP*0.83 + time*0.05); float c2 = cell(vP*1.37 - time*0.04 + 3.1);
            float caus = smoothstep(0.44, 0.5, c1)*0.06 + smoothstep(0.45, 0.5, c2)*0.05;
            float r = length(vP/vec2(${A.toFixed(1)}, ${B.toFixed(1)}));
            float depth = mix(1.0, 0.55, smoothstep(0.55, 1.0, r));
            gl_FragColor = vec4((col*0.78*depth + vec3(0.85,1.0,0.9)*caus)*dim, 1.0); }`,
      }),
    );
    const floorMesh = new THREE.Mesh(floorGeo, this.floor);
    floorMesh.position.y = DEEP;
    this.scene.add(floorMesh);

    // the water's surface
    const waterGeo = this.add(new THREE.ShapeGeometry(new THREE.Shape(pts), 1));
    waterGeo.rotateX(-Math.PI / 2);
    this.water = this.add(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { time: { value: 0 }, deep: { value: new THREE.Color(this.night ? "#0A3436" : "#1F7A70") }, sky: { value: new THREE.Color(this.night ? "#2A4058" : evening ? "#F4C79A" : "#BFE3E6") } },
        vertexShader: "varying vec2 vP; varying vec3 vW; void main(){ vP = position.xz; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }",
        fragmentShader: `uniform float time; uniform vec3 deep; uniform vec3 sky; varying vec2 vP; varying vec3 vW;
          void main(){
            float w = sin(vP.x*1.6+time*0.8)*0.5+sin(vP.y*1.3-time*0.6)*0.5+sin((vP.x-vP.y)*2.3+time*1.1)*0.35;
            float glint = pow(max(0.0, w-0.85), 3.0)*1.4;
            vec3 v = normalize(cameraPosition - vW);
            float fres = pow(1.0 - max(0.0, v.y), 2.0);
            vec3 col = mix(deep, sky, 0.18 + fres*0.6) + glint;
            gl_FragColor = vec4(col, 0.3 + fres*0.35 + glint*0.3); }`,
      }),
    );
    const waterMesh = new THREE.Mesh(waterGeo, this.water);
    waterMesh.name = "water";
    waterMesh.renderOrder = 2;
    this.scene.add(waterMesh);

    // shrubs and grasses on the bank
    const bush = this.add(new THREE.IcosahedronGeometry(1, 1));
    const greens = ["#3F6E34", "#4F8240", "#365F2E", "#5B8F48"].map((c) => this.add(new THREE.MeshLambertMaterial({ color: this.night ? new THREE.Color(c).multiplyScalar(0.55) : c, flatShading: true })));
    const tuft = this.add(new THREE.ConeGeometry(0.06, 0.9, 4));
    const blade = this.add(new THREE.MeshLambertMaterial({ color: this.night ? "#3E5A34" : "#7BAA4E" }));
    let s2 = 5;
    const rnd2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
    for (const [th, k] of [[0.35, 1.34], [1.2, 1.3], [2.0, 1.36], [2.75, 1.32], [3.6, 1.35], [4.3, 1.28], [5.0, 1.33], [5.75, 1.3]]) {
      const p = edge(th, k);
      for (let j = 0; j < 3; j++) {
        const m = new THREE.Mesh(bush, greens[(j + Math.round(th * 3)) % greens.length]);
        const sc = 0.55 + rnd2() * 0.5;
        m.scale.set(sc, sc * 0.8, sc);
        m.position.set(p.x + (rnd2() - 0.5) * 1.1, 0.35 + sc * 0.5, p.y + (rnd2() - 0.5) * 1.1);
        this.scene.add(m);
      }
      for (let j = 0; j < 7; j++) {
        const g = new THREE.Mesh(tuft, blade);
        const q = edge(th + (rnd2() - 0.5) * 0.3, 1.05 + rnd2() * 0.08);
        g.position.set(q.x, 0.65, q.y);
        g.rotation.set((rnd2() - 0.5) * 0.6, 0, (rnd2() - 0.5) * 0.6);
        this.scene.add(g);
      }
    }

    // stones round the edge
    const stoneGeo = this.add(new THREE.DodecahedronGeometry(0.5, 0));
    const stoneMats = ["#8C8A84", "#A3A096", "#77766F", "#9A958A"].map((c) => this.add(new THREE.MeshLambertMaterial({ color: this.night ? new THREE.Color(c).multiplyScalar(0.6) : c, flatShading: true })));
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 64; i++) {
      const th = (i / 64) * Math.PI * 2 + rnd() * 0.05;
      const p = edge(th, 1.02 + rnd() * 0.04);
      const m = new THREE.Mesh(stoneGeo, stoneMats[i % stoneMats.length]);
      const s = 0.55 + rnd() * 0.5;
      m.scale.set(s * (1 + rnd() * 0.5), s * 0.55, s);
      m.position.set(p.x, 0.22 + rnd() * 0.1, p.y);
      m.rotation.set(rnd(), rnd() * 6, rnd());
      this.scene.add(m);
    }
  }

  // ---- koi -----------------------------------------------------------------------------------

  /** Brings the koi in the pond in line with the list: new ones slip in, gone ones leave. */
  setKoi(list: KoiView[]): void {
    const keep = new Set(list.map((k) => k.id));
    for (const [id, f] of this.fish) {
      if (keep.has(id)) continue;
      this.scene.remove(f.mesh.group, f.shadow);
      f.mesh.dispose();
      this.fish.delete(id);
    }
    for (const k of list) {
      const f = this.fish.get(k.id);
      if (f) {
        if (f.mesh.view.look.seed !== k.look.seed) {
          this.scene.remove(f.mesh.group);
          f.mesh.dispose();
          f.mesh = new KoiMesh(k);
          this.scene.add(f.mesh.group);
        }
        f.mesh.view = k;
        f.mesh.setSize(k.size);
        continue;
      }
      const mesh = new KoiMesh(k);
      const r = Math.random;
      const th = r() * Math.PI * 2;
      const p = edge(th, 0.3 + r() * 0.4);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(mesh.group, shadow);
      this.fish.set(k.id, { mesh, shadow, x: p.x, z: p.y, y: -0.6, dir: r() * Math.PI * 2, speed: 0.5, tx: 0, tz: 0, wander: 0, turn: 0, depth: -0.5 - r() * 0.4, gulp: 0, seed: r() * 100 });
    }
  }

  /** Throws a handful of food at a spot on the water. */
  feed(x: number, z: number): void {
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(this.pelletGeo, this.pelletMat);
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * 0.7;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      m.position.set(px, 0.03, pz);
      m.renderOrder = 5;
      this.scene.add(m);
      this.pellets.push({ m, x: px, z: pz, vx: Math.cos(a) * 0.08, vz: Math.sin(a) * 0.08, life: 40 });
    }
    this.ripple(x, z, 1.4);
    for (let i = 0; i < 3; i++) setTimeout(() => this.ripple(x + (Math.random() - 0.5), z + (Math.random() - 0.5), 0.7), 120 + i * 140);
  }

  get pelletsLeft(): number {
    return this.pellets.length;
  }

  ripple(x: number, z: number, s = 1): void {
    const m = new THREE.Mesh(this.rippleGeo, new THREE.MeshBasicMaterial({ color: "#E8FFFB", transparent: true, opacity: 0.6, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.02, z);
    m.renderOrder = 3;
    this.scene.add(m);
    this.ripples.push({ m, t: 0, life: 1.8, s });
  }

  /** What is under a point on the screen: a koi, a spot of water, or nothing. */
  pick(cx: number, cy: number): { koi?: KoiView; x?: number; z?: number } {
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    // koi are picked a little generously: the nearest one to the ray within reach
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.6);
    const hit = new THREE.Vector3();
    let best: Fish | null = null;
    let bd = 1e9;
    if (this.ray.ray.intersectPlane(plane, hit)) {
      for (const f of this.fish.values()) {
        const d = Math.hypot(f.x - hit.x, f.z - hit.z);
        const reachK = 0.5 + f.mesh.group.scale.x * 0.45;
        if (d < reachK && d < bd) {
          bd = d;
          best = f;
        }
      }
    }
    if (best) return { koi: best.mesh.view };
    const top = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    if (this.ray.ray.intersectPlane(top, hit) && reach(hit.x, hit.z) < 0.95) return { x: hit.x, z: hit.z };
    return {};
  }

  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const p = new THREE.Vector3(x, y, z).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  koiScreen(id: number): { x: number; y: number } | null {
    const f = this.fish.get(id);
    return f ? this.toScreen(f.x, f.y, f.z) : null;
  }

  // ---- decorations -------------------------------------------------------------------------

  setDecos(ids: string[]): void {
    const key = ids.slice().sort().join(",");
    if (key === this.decoIds) return;
    this.decoIds = key;
    this.decoGroup.clear();
    this.decoAnim = [];
    this.hasPetals = ids.includes("cherry");
    this.hasFalls = ids.includes("waterfall");
    if (this.lantern) {
      this.scene.remove(this.lantern);
      this.lantern = null;
    }
    const mat = (c: string, extra: THREE.MeshLambertMaterialParameters = {}) => this.add(new THREE.MeshLambertMaterial({ color: c, ...extra }));
    const box = this.add(new THREE.BoxGeometry(1, 1, 1));
    const cyl = this.add(new THREE.CylinderGeometry(1, 1, 1, 16));
    const put = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.scale.set(sx, sy, sz);
      o.rotation.y = ry;
      this.decoGroup.add(o);
      return o;
    };
    const pads: Array<[number, number, number]> = [[-2.6, -4.6, 0.75], [-1.7, -5.6, 0.55], [2.7, 3.2, 0.7], [3.1, 4.5, 0.5], [-3.0, 2.0, 0.6], [1.9, -2.7, 0.45], [-2.2, 5.4, 0.65]];
    const lily = ids.includes("lily");
    const lotus = ids.includes("lotus");
    if (lily || lotus) {
      const padTex = this.add(
        canvasTex(128, 128, (c) => {
          c.fillStyle = "#3E8A3C";
          c.beginPath();
          c.arc(64, 64, 62, 0.25, Math.PI * 2 - 0.05);
          c.lineTo(64, 64);
          c.fill();
          c.strokeStyle = "#5FAE55";
          c.lineWidth = 2;
          for (let a = 0.4; a < 6.2; a += 0.45) {
            c.beginPath();
            c.moveTo(64, 64);
            c.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58);
            c.stroke();
          }
        }),
      );
      padTex.repeat.set(1, 1);
      const padMat = this.add(new THREE.MeshLambertMaterial({ map: padTex, transparent: true, alphaTest: 0.5 }));
      const padGeo = this.add(new THREE.PlaneGeometry(2, 2));
      const use = lily ? pads : pads.slice(0, 3);
      use.forEach(([x, z, s], i) => {
        const p = put(padGeo, padMat, x, 0.04, z, s, s, 1);
        p.rotation.x = -Math.PI / 2;
        p.rotation.z = i * 1.7;
        p.renderOrder = 4;
        const sh = put(padGeo, this.add(new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false })), x + 0.4, DEEP + 0.02, z + 0.3, s * 1.2, s * 1.2, 1);
        sh.rotation.x = -Math.PI / 2;
        const ph = i * 1.3;
        this.decoAnim.push((t) => {
          p.rotation.z = i * 1.7 + Math.sin(t * 0.2 + ph) * 0.15;
          p.position.y = 0.04 + Math.sin(t * 0.9 + ph) * 0.01;
        });
      });
    }
    if (lotus) {
      const petal = this.add(new THREE.SphereGeometry(0.5, 10, 6));
      const pink = mat("#F4A7C1");
      const white = mat("#FFF1F5");
      const gold = mat("#F2C230");
      for (const [x, z] of [[-2.6, -4.6], [2.7, 3.2], [-3.0, 2.0]]) {
        const g = new THREE.Group();
        for (let k = 0; k < 8; k++) {
          const p = new THREE.Mesh(petal, k % 2 ? pink : white);
          p.scale.set(0.12, 0.06, 0.28);
          const a = (k / 8) * Math.PI * 2;
          p.position.set(Math.cos(a) * 0.16, 0.12, Math.sin(a) * 0.16);
          p.rotation.y = -a + Math.PI / 2;
          p.rotation.x = 0.7;
          g.add(p);
        }
        const c = new THREE.Mesh(petal, gold);
        c.scale.set(0.12, 0.08, 0.12);
        c.position.y = 0.14;
        g.add(c);
        g.position.set(x + 0.15, 0.04, z - 0.1);
        this.decoGroup.add(g);
      }
    }
    if (ids.includes("lantern")) {
      const stone = mat("#9C978C", { flatShading: true });
      const x = -A - 1.6;
      const z = -3.2;
      put(box, stone, x, 0.55, z, 0.9, 0.3, 0.9);
      put(cyl, stone, x, 1.25, z, 0.16, 1.2, 0.16);
      put(box, stone, x, 1.95, z, 0.8, 0.18, 0.8);
      put(box, mat("#FFD27A", { emissive: this.night ? "#FFB040" : "#664400" }), x, 2.3, z, 0.55, 0.5, 0.55);
      const roof = put(this.add(new THREE.ConeGeometry(0.75, 0.5, 4)), stone, x, 2.85, z, 1, 1, 1, Math.PI / 4);
      roof.castShadow = false;
      put(this.add(new THREE.SphereGeometry(0.14, 8, 6)), stone, x, 3.2, z, 1, 1, 1);
      if (this.night) {
        this.lantern = new THREE.PointLight("#FFB25C", 40, 12, 1.5);
        this.lantern.position.set(x, 2.4, z);
        this.scene.add(this.lantern);
      }
    }
    if (ids.includes("bamboo")) {
      const green = mat("#6FA34A");
      const dark = mat("#4E7F34");
      const leaf = mat("#79B455", { side: THREE.DoubleSide });
      const leafGeo = this.add(new THREE.PlaneGeometry(0.18, 0.9));
      for (let i = 0; i < 9; i++) {
        const x = A + 1.0 + (i % 3) * 0.45 + Math.sin(i) * 0.2;
        const z = 4.4 + Math.floor(i / 3) * 0.5;
        const h = 3.5 + ((i * 37) % 10) * 0.25;
        put(cyl, i % 2 ? green : dark, x, h / 2, z, 0.09, h, 0.09);
        for (let n = 1; n < 5; n++) put(cyl, dark, x, (h * n) / 5, z, 0.11, 0.06, 0.11);
        for (let l = 0; l < 4; l++) {
          const lf = put(leafGeo, leaf, x - 0.3, h - 0.3 - l * 0.3, z, 1, 1, 1);
          lf.rotation.set(1.2, i + l * 1.6, 0.6);
          const ph = i + l;
          this.decoAnim.push((t) => (lf.rotation.z = 0.6 + Math.sin(t * 1.3 + ph) * 0.12));
        }
      }
    }
    if (ids.includes("stones")) {
      const stone = mat("#B5B0A5", { flatShading: true });
      const sgeo = this.add(new THREE.CylinderGeometry(1, 1.08, 1, 9));
      for (const [x, z, s] of [[-A + 0.4, 5.0, 0.55], [-1.9, 5.5, 0.5], [-0.6, 6.1, 0.48], [0.8, 6.5, 0.45]]) put(sgeo, stone, x, 0.12, z, s, 0.3, s * 0.85, x);
    }
    if (ids.includes("cherry")) {
      const bark = mat("#5B3B2E");
      const x = A + 1.2;
      const z = -4.8;
      put(cyl, bark, x, 1.3, z, 0.22, 2.6, 0.22);
      const br = put(cyl, bark, x - 0.8, 2.6, z + 0.2, 0.12, 1.8, 0.12);
      br.rotation.z = 0.9;
      const blossom = this.add(new THREE.IcosahedronGeometry(1, 1));
      const pinks = [mat("#F6B8CB", { flatShading: true }), mat("#F9CFDC", { flatShading: true }), mat("#EFA0B8", { flatShading: true })];
      for (const [dx, dy, dz, s] of [[0, 3.4, 0, 1.4], [-1.3, 3.1, 0.4, 1.1], [0.9, 3.0, -0.5, 1.0], [-2.3, 2.8, 0.6, 0.9], [-0.6, 3.9, -0.6, 0.9], [0.5, 3.6, 0.9, 0.85]]) put(blossom, pinks[Math.round(s * 10) % 3], x + dx, dy, z + dz, s, s * 0.8, s);
    }
    if (ids.includes("bridge")) {
      const red = mat("#C8382C");
      const wood = mat("#8B5A3C");
      const zc = -0.6;
      const n = 14;
      const span = A * 2 + 2.2;
      for (let i = 0; i < n; i++) {
        const x0 = -span / 2 + (i / n) * span;
        const x1 = -span / 2 + ((i + 1) / n) * span;
        const xm = (x0 + x1) / 2;
        const y = 0.45 + 1.05 * (1 - Math.pow((2 * xm) / span, 2));
        const slope = Math.atan(-2.1 * ((2 * xm) / span) * (2 / span));
        const d = put(box, wood, xm, y, zc, (x1 - x0) * 1.04, 0.12, 1.3);
        d.rotation.z = slope;
        for (const s of [-1, 1]) {
          if (i % 2 === 0) put(box, red, xm, y + 0.35, zc + s * 0.62, 0.09, 0.7, 0.09);
          const rail = put(box, red, xm, y + 0.68, zc + s * 0.62, (x1 - x0) * 1.05, 0.08, 0.1);
          rail.rotation.z = slope;
        }
      }
    }
    if (ids.includes("waterfall")) {
      const rock = mat("#7E7C74", { flatShading: true });
      const rgeo = this.add(new THREE.DodecahedronGeometry(1, 0));
      const z = -B - 0.6;
      for (const [x, y, zz, s] of [[-1.3, 0.7, 0, 1.1], [1.2, 0.8, 0.1, 1.0], [0, 1.5, -0.4, 1.0], [-0.8, 2.0, -0.9, 0.8], [0.7, 2.1, -0.8, 0.85], [0, 0.5, 0.4, 0.6]]) {
        const r = put(rgeo, rock, x, y, z + zz, s, s * 0.8, s);
        r.rotation.set(x, y, zz);
      }
      const fallTex = this.add(
        canvasTex(64, 128, (c) => {
          c.fillStyle = "rgba(220,245,250,0.7)";
          c.fillRect(0, 0, 64, 128);
          for (let i = 0; i < 40; i++) {
            c.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`;
            c.fillRect(Math.random() * 64, Math.random() * 128, 2 + Math.random() * 3, 10 + Math.random() * 30);
          }
        }),
      );
      fallTex.repeat.set(1, 1);
      const fall = put(this.add(new THREE.PlaneGeometry(1.3, 2.0)), this.add(new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, depthWrite: false })), 0, 1.0, z + 0.75, 1, 1, 1);
      fall.rotation.x = -0.35;
      this.decoAnim.push((_t, dt) => (fallTex.offset.y += dt * 1.6));
    }
  }

  // ---- the frame -----------------------------------------------------------------------------

  step(dt: number): void {
    this.t += dt;
    const t = this.t;
    this.water.uniforms.time.value = t;
    this.floor.uniforms.time.value = t;
    for (const a of this.decoAnim) a(t, dt);
    // pellets drift and go soggy
    for (const p of this.pellets) {
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.vx *= 0.98;
      p.vz *= 0.98;
      p.life -= dt;
      p.m.position.set(p.x, 0.03 + Math.sin(t * 3 + p.x) * 0.01, p.z);
    }
    this.pellets = this.pellets.filter((p) => {
      if (p.life > 0 && reach(p.x, p.z) < 0.97) return true;
      this.scene.remove(p.m);
      return false;
    });
    // koi
    const all = [...this.fish.values()];
    for (const f of all) this.swim(f, all, dt);
    // ripples
    for (const r of this.ripples) {
      r.t += dt;
      const k = r.t / r.life;
      const s = (0.15 + k * 1.4) * r.s;
      r.m.scale.set(s, s, s);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    }
    this.ripples = this.ripples.filter((r) => {
      if (r.t < r.life) return true;
      this.scene.remove(r.m);
      (r.m.material as THREE.Material).dispose();
      return false;
    });
    if (Math.random() < dt * 0.25) {
      const th = Math.random() * Math.PI * 2;
      const p = edge(th, Math.random() * 0.8);
      this.ripple(p.x, p.y, 0.5);
    }
    if (this.hasFalls && Math.random() < dt * 3) this.ripple((Math.random() - 0.5) * 1.2, -B + 0.9, 0.5);
    if (this.hasPetals) this.petalStep(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private petalStep(dt: number): void {
    if (this.petals.length < 18 && Math.random() < dt * 1.2) {
      const m = new THREE.Mesh(this.add(new THREE.CircleGeometry(0.07, 5)), this.add(new THREE.MeshBasicMaterial({ color: "#F8C3D4", side: THREE.DoubleSide })));
      const p = { m, x: A + 0.2 - Math.random() * 3.2, y: 3.4, z: -4.8 + (Math.random() - 0.5) * 2, vy: -0.5 - Math.random() * 0.3, life: 25, floating: false, spin: Math.random() * 3 };
      this.scene.add(m);
      this.petals.push(p);
    }
    for (const p of this.petals) {
      p.life -= dt;
      if (!p.floating) {
        p.y += p.vy * dt;
        p.x += Math.sin(this.t * 2 + p.spin) * dt * 0.4 - dt * 0.15;
        p.m.rotation.set(this.t * p.spin, this.t, 0);
        if (p.y <= 0.04) {
          p.floating = reach(p.x, p.z) < 0.97;
          p.y = p.floating ? 0.04 : 0.36;
          if (!p.floating) p.life = Math.min(p.life, 4);
          p.m.rotation.set(-Math.PI / 2, 0, p.spin);
        }
      } else {
        p.x += Math.sin(this.t * 0.3 + p.spin) * dt * 0.08;
        p.z += dt * 0.05;
      }
      p.m.position.set(p.x, p.y, p.z);
    }
    this.petals = this.petals.filter((p) => {
      if (p.life > 0) return true;
      this.scene.remove(p.m);
      return false;
    });
  }

  private swim(f: Fish, all: Fish[], dt: number): void {
    const scale = f.mesh.group.scale.x;
    // food first: the nearest pellet within sight
    let food: Pellet | null = null;
    let fd = 7.5;
    for (const p of this.pellets) {
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      if (d < fd) {
        fd = d;
        food = p;
      }
    }
    f.wander -= dt;
    if (food) {
      f.tx = food.x;
      f.tz = food.z;
    } else if (f.wander <= 0 || Math.hypot(f.tx - f.x, f.tz - f.z) < 0.8) {
      const th = Math.random() * Math.PI * 2;
      const p = edge(th, 0.15 + Math.random() * 0.65);
      f.tx = p.x;
      f.tz = p.y;
      f.wander = 5 + Math.random() * 7;
    }
    let want = Math.atan2(f.tz - f.z, f.tx - f.x);
    // keep a little apart from the others
    let ax = 0;
    let az = 0;
    for (const o of all) {
      if (o === f) continue;
      const dx = f.x - o.x;
      const dz = f.z - o.z;
      const d = Math.hypot(dx, dz);
      const near = 0.6 * (scale + o.mesh.group.scale.x);
      if (d < near && d > 1e-4) {
        ax += (dx / d) * (near - d);
        az += (dz / d) * (near - d);
      }
    }
    // turn back from the edge
    const rch = reach(f.x, f.z);
    if (rch > 0.78) {
      ax -= f.x * (rch - 0.78) * 1.5;
      az -= (f.z * (rch - 0.78) * 1.5 * A) / B;
    }
    if (ax || az) {
      const k = Math.min(1, Math.hypot(ax, az) * 1.6);
      const sep = Math.atan2(az, ax);
      want = want + Math.atan2(Math.sin(sep - want), Math.cos(sep - want)) * k * 0.8;
    }
    const diff = Math.atan2(Math.sin(want - f.dir), Math.cos(want - f.dir));
    const rate = (food ? 2.6 : 1.3) * dt;
    const turn = Math.max(-rate, Math.min(rate, diff));
    f.dir += turn;
    f.turn += (turn / Math.max(dt, 1e-3) - f.turn) * Math.min(1, dt * 4);
    const target = (food ? 1.9 : 0.55 + 0.25 * Math.sin(this.t * 0.3 + f.seed)) * (0.75 + scale * 0.25);
    f.speed += (target - f.speed) * Math.min(1, dt * (food ? 2.5 : 0.8));
    f.x += Math.cos(f.dir) * f.speed * dt;
    f.z += Math.sin(f.dir) * f.speed * dt;
    // eat
    if (food && fd < 0.3 + scale * 0.35) {
      food.life = 0;
      f.gulp = 0.6;
      this.ripple(food.x, food.z, 0.55);
      this.ev.ate?.();
    }
    f.gulp = Math.max(0, f.gulp - dt);
    const wantY = food && fd < 2.5 ? -0.25 : f.depth + Math.sin(this.t * 0.4 + f.seed) * 0.12;
    f.y += (wantY + (f.gulp > 0 ? 0.12 : 0) - f.y) * Math.min(1, dt * 1.5);
    // draw
    const g = f.mesh.group;
    g.position.set(f.x, f.y, f.z);
    g.rotation.set(0, -f.dir, 0);
    f.mesh.u.phase.value += dt * (2.2 + f.speed * 3.2);
    f.mesh.u.amp.value = 0.045 + Math.min(0.06, f.speed * 0.025);
    f.mesh.u.bend.value = Math.max(-0.5, Math.min(0.5, -f.turn * 0.35));
    const len = scale * 1.1;
    f.shadow.scale.set(len * 1.4, len * 0.55, 1);
    f.shadow.rotation.z = -f.dir;
    f.shadow.position.set(f.x + 0.35, DEEP + 0.03, f.z + 0.25);
  }

  dispose(): void {
    this.ro.disconnect();
    for (const f of this.fish.values()) f.mesh.dispose();
    for (const d of this.disposables) d.dispose();
    this.pelletGeo.dispose();
    this.pelletMat.dispose();
    this.rippleGeo.dispose();
    this.renderer.dispose();
  }
}
