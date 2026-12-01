/**
 * AON · Túnel 3D — escena Three.js.
 *
 * Cámara detrás de la nave, dentro de un túnel cilíndrico con paneles sci-fi.
 * Todo lo que importa para el resultado sale del estado de la simulación:
 *  - La nave se dibuja EXACTAMENTE en (x, y) del plano de cruce (z = 0); sólo
 *    la actitud (alabeo/cabeceo) y la cámara se suavizan.
 *  - Las compuertas se construyen con los mismos datos que `passesObstacle`
 *    (ver gates.ts) y giran con `sectorCenterAt(sector, rotT)` usando el mismo
 *    reloj de rotación `rotT` que la simulación.
 *  - La cámara mira siempre paralela al eje y sigue a la nave casi por
 *    completo (control «mouse-look»): la nave queda cerca del centro y son el
 *    túnel y las compuertas los que se desplazan en pantalla al maniobrar.
 *  - Choque: retroceso de cámara (y sacudida salvo movimiento reducido); el
 *    rebote en sí (la nave retrocede por la pista) lo decide la simulación.
 *
 * Mundo: radio de juego = 1 (unidades de la lógica), x a la derecha, y arriba,
 * la pista avanza hacia −Z. Un obstáculo en la pista `s` está en z = −(s − sPos).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { sectorCenterAt, TUNEL_SHIP_RADIUS, type TunelObstacle } from "@/modules/aon/tunel";
import { VIEW_DEPTH, type TunelFrame, type TunelRenderer } from "./types";
import {
  buildCircleLine,
  buildCollarGeometry,
  buildGateGeometry,
  TUNNEL_R,
  type GateGeometry,
} from "./gates";
import {
  makeGatePanelTexture,
  makeGlowTexture,
  makeRadialMask,
  makeRibbonGlowTexture,
} from "./textures";
import {
  buildProceduralShip,
  disposeObject,
  loadShipModel,
  SHIP_SPAN,
  type ShipModel,
} from "./ship";

export interface ThreeRendererAssets {
  ship: string;
  beacon: string;
  tunnelWall: string;
  spaceCore: string;
}

/* ── Cámara ─────────────────────────────────────────────────────────── */
/** Distancia de la cámara por detrás del plano de cruce. */
const CAM_D = 0.85;
/** Fracción de la posición de la nave que sigue la cámara («la pantalla se mueve contigo»). */
const CAM_FOLLOW = 0.94;
/** Semialtura visible (dimensión menor) en el plano de cruce, en reposo. */
const VIEW_HALF = 0.6;
/** Apertura extra del campo de visión a velocidad máxima. */
const FOV_KICK = 0.1;
const CAM_TAU = 0.07;
/** Retroceso de cámara al chocar (unidades) y su duración (s). */
const RECOIL_Z = 0.34;
const RECOIL_SEC = 0.6;
/** Rango de velocidades de avance para normalizar efectos (tutorial · tope del reto final). */
const SPEED_LO = 2.5;
const SPEED_HI = 9.6;

/* ── Pista ──────────────────────────────────────────────────────────── */
const TUNNEL_NEAR = CAM_D + 2;
const TUNNEL_FAR = -(VIEW_DEPTH + 6);
const TUNNEL_LEN = TUNNEL_NEAR - TUNNEL_FAR;
const WALL_TILES_AROUND = 3;
/** Largo de una baldosa de la textura (mantiene la proporción 1024×576). */
const WALL_TILE_LEN = (2 * Math.PI * TUNNEL_R) / WALL_TILES_AROUND / (1024 / 576);
const STREAK_NEAR = CAM_D + 0.4;
const STREAK_SPAN = VIEW_DEPTH + 6;
const BEACON_COUNT = 6;
const BEACON_H = 0.24;

/* ── Colores ────────────────────────────────────────────────────────── */
const NAVY = new THREE.Color(0x030a18);
const CYAN = new THREE.Color(0x5fd4e6);
const GOLD = new THREE.Color(0xe3c98a);
const RED = new THREE.Color(0xff5a46);
const WHITE = new THREE.Color(0xf4f6fa);

const HIT_PULSE_SEC = 0.55;
const BURST_SEC = 0.6;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function smooth(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / tau);
}
function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

type Quality = 0 | 1 | 2;

function readQualityPref(): "high" | "low" | null {
  try {
    const v = window.localStorage.getItem("fp.tunel.quality");
    return v === "high" || v === "low" ? v : null;
  } catch {
    return null;
  }
}

interface GateMats {
  wall: THREE.MeshStandardMaterial;
  collar: THREE.MeshStandardMaterial;
  rim: THREE.MeshBasicMaterial;
  glow: THREE.MeshBasicMaterial;
}

interface GateVis {
  ob: TunelObstacle;
  group: THREE.Group;
  rotor: THREE.Group;
  geo: GateGeometry;
  mats: GateMats;
  base: THREE.Color;
  hitAt: number;
}

interface Burst {
  points: THREE.Points;
  ring: THREE.Mesh;
  pmat: THREE.PointsMaterial;
  rmat: THREE.MeshBasicMaterial;
  start: number;
  s: number;
  x: number;
  y: number;
  active: boolean;
}

/** Crea el renderizador WebGL. Lanza si no hay contexto WebGL disponible. */
export function createThreeRenderer(
  canvas: HTMLCanvasElement,
  assets: ThreeRendererAssets,
  opts: { reducedMotion: boolean },
): TunelRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  const reduced = opts.reducedMotion;
  const pref = readQualityPref();
  let quality: Quality = pref === "low" ? 0 : 2;
  const pixelRatioFor = (q: Quality) =>
    Math.min(q === 2 ? 2 : q === 1 ? 1.5 : 1, window.devicePixelRatio || 1);
  renderer.setPixelRatio(pixelRatioFor(quality));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(NAVY, 1);

  const onContextLost = (e: Event) => e.preventDefault();
  canvas.addEventListener("webglcontextlost", onContextLost);

  let disposed = false;
  let w = 640;
  let h = 460;

  const scene = new THREE.Scene();
  scene.background = NAVY.clone();
  scene.fog = new THREE.Fog(NAVY.getHex(), 2.2, VIEW_DEPTH + 3);

  const camera = new THREE.PerspectiveCamera(70, w / h, 0.03, 60);
  camera.position.set(0, 0, CAM_D);

  // Entorno de reflejos para los metales (nave, compuertas).
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTex = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();

  /* ── Luces ── */
  scene.add(new THREE.HemisphereLight(0x7fc4e0, 0x0a1426, 1.1));
  const key = new THREE.DirectionalLight(0xdfefff, 1.4);
  key.position.set(0.6, 1.2, 1.5);
  scene.add(key);
  const shipLight = new THREE.PointLight(0x5fd4e6, 2.2, 3.2, 1.6);
  scene.add(shipLight);

  /* ── Texturas ── */
  const texLoader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const wallTex = texLoader.load(assets.tunnelWall);
  wallTex.colorSpace = THREE.SRGBColorSpace;
  wallTex.wrapS = THREE.RepeatWrapping;
  wallTex.wrapT = THREE.RepeatWrapping;
  wallTex.anisotropy = Math.min(8, maxAniso);
  wallTex.repeat.set(WALL_TILES_AROUND, TUNNEL_LEN / WALL_TILE_LEN);
  const coreTex = texLoader.load(assets.spaceCore);
  coreTex.colorSpace = THREE.SRGBColorSpace;
  const glowTex = makeGlowTexture();
  const ribbonTex = makeRibbonGlowTexture();
  const coreMask = makeRadialMask(256, 0.12, 0.5);
  const panelTex = makeGatePanelTexture();
  panelTex.repeat.set(0.6, 0.6);
  panelTex.anisotropy = Math.min(8, maxAniso);
  const textures: THREE.Texture[] = [
    wallTex,
    coreTex,
    glowTex,
    ribbonTex,
    coreMask,
    panelTex,
    envTex,
  ];

  /* ── Túnel ── */
  const tunnelGeo = new THREE.CylinderGeometry(TUNNEL_R, TUNNEL_R, TUNNEL_LEN, 72, 1, true);
  tunnelGeo.rotateX(Math.PI / 2); // eje Y → Z (el extremo +Y queda cerca de la cámara)
  tunnelGeo.translate(0, 0, (TUNNEL_NEAR + TUNNEL_FAR) / 2);
  const tunnelMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    emissiveMap: wallTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.34,
    color: 0x6c7f94,
    metalness: 0.55,
    roughness: 0.55,
    side: THREE.BackSide,
  });
  const tunnel = new THREE.Mesh(tunnelGeo, tunnelMat);
  scene.add(tunnel);

  /* ── Núcleo de luz al fondo ── */
  const coreGeo = new THREE.PlaneGeometry(1, 1);
  const coreMat = new THREE.MeshBasicMaterial({
    map: coreTex,
    alphaMap: coreMask,
    color: new THREE.Color(0.55, 0.55, 0.55),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.scale.setScalar(TUNNEL_R * 3.4);
  core.position.z = TUNNEL_FAR + 0.6;
  const core2 = new THREE.Mesh(coreGeo, coreMat.clone());
  (core2.material as THREE.MeshBasicMaterial).opacity = 0.45;
  core2.scale.setScalar(TUNNEL_R * 5.2);
  core2.position.z = TUNNEL_FAR + 0.7;
  const haloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: CYAN.clone().multiplyScalar(0.45),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const halo = new THREE.Mesh(coreGeo, haloMat);
  halo.scale.setScalar(TUNNEL_R * 5);
  halo.position.z = TUNNEL_FAR + 0.8;
  scene.add(halo, core2, core);

  /* ── Estelas de velocidad ── */
  const streakCount = reduced ? 46 : 150;
  const streakGeo = new THREE.BufferGeometry();
  const streakPos = new Float32Array(streakCount * 6);
  const streakCol = new Float32Array(streakCount * 6);
  streakGeo.setAttribute(
    "position",
    new THREE.BufferAttribute(streakPos, 3).setUsage(THREE.DynamicDrawUsage),
  );
  streakGeo.setAttribute(
    "color",
    new THREE.BufferAttribute(streakCol, 3).setUsage(THREE.DynamicDrawUsage),
  );
  const streakData = Array.from({ length: streakCount }, (_, i) => {
    const a = Math.random() * Math.PI * 2;
    // La mayoría cerca de la pared (no estorban la lectura de las aberturas).
    const rho = 0.55 + Math.pow(Math.random(), 0.6) * (TUNNEL_R - 0.6);
    return {
      x: Math.cos(a) * rho,
      y: Math.sin(a) * rho,
      phase: Math.random() * STREAK_SPAN,
      len: 0.6 + Math.random() * 0.6,
      gold: i % 9 === 0,
    };
  });
  const streakMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const streaks = new THREE.LineSegments(streakGeo, streakMat);
  streaks.frustumCulled = false;
  scene.add(streaks);
  let streakDrawCount = streakCount;

  /* ── Balizas en las paredes ── */
  const beaconGroup = new THREE.Group();
  scene.add(beaconGroup);
  const beaconLightMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: GOLD.clone().multiplyScalar(2),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beacons = Array.from({ length: BEACON_COUNT }, (_, i) => {
    const angle = i * 2.39996 + 0.6;
    const g = new THREE.Group();
    g.position.set(Math.cos(angle) * TUNNEL_R, Math.sin(angle) * TUNNEL_R, 0);
    g.rotation.z = angle + Math.PI / 2; // +Y local apunta al eje del túnel
    const inner = new THREE.Group();
    g.add(inner);
    const light = new THREE.Sprite(beaconLightMat.clone());
    light.position.set(0, BEACON_H * 0.98, 0);
    light.scale.setScalar(0.16);
    inner.add(light);
    g.visible = false;
    beaconGroup.add(g);
    return { g, inner, light, phase: (i / BEACON_COUNT) * STREAK_SPAN, blink: i * 1.7 };
  });
  let beaconModel: THREE.Object3D | null = null;

  /* ── Compuertas ── */
  const collarGeo = buildCollarGeometry();
  const matPool: GateMats[] = [];
  const allMats: GateMats[] = [];
  const takeMats = (): GateMats => {
    const m = matPool.pop();
    if (m) return m;
    const made: GateMats = {
      wall: new THREE.MeshStandardMaterial({
        map: panelTex,
        color: 0x6d8399,
        emissive: new THREE.Color(0x06182a),
        metalness: 0.72,
        roughness: 0.4,
        envMap: envTex,
        envMapIntensity: 0.35,
        transparent: true,
        opacity: 0.88,
      }),
      collar: new THREE.MeshStandardMaterial({
        map: panelTex,
        color: 0x56697e,
        emissive: new THREE.Color(0x061626),
        metalness: 0.8,
        roughness: 0.34,
        envMap: envTex,
        envMapIntensity: 0.5,
        transparent: true,
      }),
      // Las cintas pueden quedar con cualquier orientación de vértices: doble cara.
      rim: new THREE.MeshBasicMaterial({
        color: CYAN.clone(),
        transparent: true,
        side: THREE.DoubleSide,
      }),
      glow: new THREE.MeshBasicMaterial({
        map: ribbonTex,
        side: THREE.DoubleSide,
        color: CYAN.clone(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    };
    allMats.push(made);
    return made;
  };
  const gates = new Map<number, GateVis>();
  const liveIds = new Set<number>();

  const createGate = (ob: TunelObstacle): GateVis => {
    const geo = buildGateGeometry(ob);
    const mats = takeMats();
    const base = (geo.rotating ? GOLD : CYAN).clone();
    const group = new THREE.Group();
    const rotor = new THREE.Group();
    const collar = new THREE.Mesh(collarGeo.body, mats.collar);
    const collarRim = new THREE.Mesh(collarGeo.rim, mats.rim);
    const collarGlow = new THREE.Mesh(collarGeo.glow, mats.glow);
    rotor.add(
      new THREE.Mesh(geo.wall, mats.wall),
      new THREE.Mesh(geo.glow, mats.glow),
      new THREE.Mesh(geo.rim, mats.rim),
    );
    group.add(collar, collarGlow, collarRim, rotor);
    scene.add(group);
    return { ob, group, rotor, geo, mats, base, hitAt: -10 };
  };

  const removeGate = (g: GateVis) => {
    scene.remove(g.group);
    g.geo.wall.dispose();
    g.geo.rim.dispose();
    g.geo.glow.dispose();
    matPool.push(g.mats);
  };

  /* ── Nave ── */
  const shipRoot = new THREE.Group();
  const attitude = new THREE.Group();
  shipRoot.add(attitude);
  scene.add(shipRoot);
  let ship: ShipModel | null = null;
  const engineMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: CYAN.clone().multiplyScalar(2.2),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const engineCoreMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: WHITE.clone().multiplyScalar(2.4),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const engineSprites: THREE.Sprite[] = [];
  const attachShip = (m: ShipModel) => {
    if (disposed) {
      disposeObject(m.object);
      return;
    }
    ship = m;
    attitude.add(m.object);
    for (const n of m.nozzles) {
      const glow = new THREE.Sprite(engineMat);
      glow.position.copy(n);
      const coreS = new THREE.Sprite(engineCoreMat);
      coreS.position.copy(n);
      attitude.add(glow, coreS);
      engineSprites.push(glow, coreS);
    }
  };
  // Huella de colisión: círculo exacto de radio TUNEL_SHIP_RADIUS en el plano de cruce.
  const footprintGeo = buildCircleLine(TUNEL_SHIP_RADIUS);
  const footprintMat = new THREE.LineBasicMaterial({
    color: WHITE,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const footprint = new THREE.Line(footprintGeo, footprintMat);
  footprint.renderOrder = 3;
  shipRoot.add(footprint);

  // Guía del tutorial: dónde cruzará la nave en la próxima compuerta.
  const guideGeo = buildCircleLine(TUNEL_SHIP_RADIUS, 48);
  const guideMat = new THREE.LineDashedMaterial({
    color: WHITE,
    dashSize: 0.025,
    gapSize: 0.02,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  const guide = new THREE.Line(guideGeo, guideMat);
  guide.computeLineDistances();
  guide.visible = false;
  guide.renderOrder = 3;
  scene.add(guide);

  /* ── Carga de modelos ── */
  const gltfLoader = new GLTFLoader();
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  loadShipModel(gltfLoader, assets.ship, envTex)
    .then(attachShip)
    .catch(() => attachShip(buildProceduralShip(envTex)));
  gltfLoader
    .loadAsync(assets.beacon)
    .then((gltf) => {
      const model = gltf.scene;
      if (disposed) {
        disposeObject(model);
        return;
      }
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const k = BEACON_H / Math.max(1e-6, size.y);
      model.scale.multiplyScalar(k);
      const c = box.getCenter(new THREE.Vector3());
      model.position.set(-c.x * k, -box.min.y * k, -c.z * k);
      model.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m instanceof THREE.MeshStandardMaterial) {
          m.envMap = envTex;
          m.envMapIntensity = 0.8;
        }
      });
      beaconModel = model;
      for (const b of beacons) b.inner.add(model.clone());
    })
    .catch(() => {
      // Sin modelo: las balizas quedan como luces en la pared.
    });

  /* ── Partículas de paso / choque ── */
  const burstGeo = (() => {
    const n = reduced ? 18 : 40;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.1;
      const r = 0.82 + Math.random() * 0.36;
      p[i * 3] = Math.cos(a) * r;
      p[i * 3 + 1] = Math.sin(a) * r;
      p[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    return g;
  })();
  const ringGeo = new THREE.RingGeometry(0.9, 1, 72);
  const bursts: Burst[] = Array.from({ length: 5 }, () => {
    const pmat = new THREE.PointsMaterial({
      map: glowTex,
      size: 0.035,
      color: CYAN.clone(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const rmat = new THREE.MeshBasicMaterial({
      color: CYAN.clone(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const points = new THREE.Points(burstGeo, pmat);
    const ring = new THREE.Mesh(ringGeo, rmat);
    points.visible = false;
    ring.visible = false;
    scene.add(points, ring);
    return { points, ring, pmat, rmat, start: 0, s: 0, x: 0, y: 0, active: false };
  });
  const spawnBurst = (s: number, x: number, y: number, color: THREE.Color) => {
    const b = bursts.find((q) => !q.active) ?? bursts[0];
    b.active = true;
    b.start = clock;
    b.s = s;
    b.x = x;
    b.y = y;
    b.pmat.color.copy(color).multiplyScalar(2);
    b.rmat.color.copy(color).multiplyScalar(1.6);
  };

  /* ── Postproceso (bloom) ── */
  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  const ensureComposer = () => {
    if (composer || quality < 2) return;
    // Con densidad de píxeles alta el MSAA aporta poco y cuesta mucho.
    const samples = renderer.getPixelRatio() >= 1.75 ? 0 : 4;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.62, 0.42, 0.78);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  };
  const dropComposer = () => {
    if (!composer) return;
    composer.renderTarget1.dispose();
    composer.renderTarget2.dispose();
    bloom?.dispose();
    composer.dispose();
    composer = null;
    bloom = null;
  };
  ensureComposer();

  // Precompila los programas de las compuertas (y del resto de la escena) sin
  // bloquear: así la primera compuerta no provoca un tirón a mitad de vuelo.
  const warmGate = createGate({
    id: -1,
    kind: "abertura",
    level: 1,
    s: 0,
    sequence: false,
    sectors: [{ center0: 0, aperture: 1, omega: 0 }],
    holes: [],
  });
  warmGate.group.position.z = TUNNEL_NEAR + 20; // detrás de la cámara
  if (renderer.extensions.has("KHR_parallel_shader_compile")) {
    renderer
      .compileAsync(scene, camera)
      .catch(() => {})
      .finally(() => removeGate(warmGate));
  } else {
    renderer.compile(scene, camera);
    removeGate(warmGate);
  }

  const setQuality = (q: Quality) => {
    quality = q;
    renderer.setPixelRatio(pixelRatioFor(q));
    renderer.setSize(w, h, false);
    if (q < 2) dropComposer();
    else ensureComposer();
    if (q === 0) streakDrawCount = Math.ceil(streakCount / 2);
  };

  /* ── Estado de animación ── */
  let clock = 0;
  let last = performance.now();
  let camX = 0;
  let camY = 0;
  let viewHalf = VIEW_HALF;
  let lastX = 0;
  let lastY = 0;
  let vxs = 0;
  let vys = 0;
  let bank = 0;
  let pitch = 0;
  let yaw = 0;
  let shakeT = -10;
  let recoilT = -10;
  let shipHitAt = -10;
  let perfAcc = 0;
  let perfFrames = 0;
  let perfWarm = 0;
  let firstFrame = true;
  const tmpV = new THREE.Vector3();
  const tmpC = new THREE.Color();

  const updateProjection = () => {
    const aspect = w / h;
    const tanHalfV = aspect >= 1 ? viewHalf / CAM_D : viewHalf / (CAM_D * aspect);
    const fov = (2 * Math.atan(tanHalfV) * 180) / Math.PI;
    if (Math.abs(camera.fov - fov) > 1e-3 || camera.aspect !== aspect) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
  };

  const adaptQuality = (dt: number) => {
    if (pref) return;
    perfWarm += dt;
    if (perfWarm < 2.5) return;
    perfAcc += dt;
    perfFrames++;
    if (perfAcc < 2) return;
    const avg = perfAcc / perfFrames;
    perfAcc = 0;
    perfFrames = 0;
    // < ~42 fps sostenidos: baja un escalón (bloom → resolución → estelas).
    if (avg > 1 / 42 && quality > 0) setQuality((quality - 1) as Quality);
  };

  const render = (f: TunelFrame) => {
    if (disposed) return;
    const now = performance.now();
    const dt = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    clock += dt;
    if (!firstFrame) adaptQuality(dt);
    const speedK = clamp((f.speed - SPEED_LO) / (SPEED_HI - SPEED_LO), 0, 1);

    /* Túnel y núcleo */
    wallTex.offset.y = -mod(f.sPos / WALL_TILE_LEN, 1);
    core.rotation.z = clock * 0.05;
    core2.rotation.z = -clock * 0.03;

    /* Estelas: fijas en la pista, se estiran con la velocidad */
    const streakLen = 0.03 + 0.07 * f.speed;
    for (let i = 0; i < streakDrawCount; i++) {
      const sd = streakData[i];
      const z = STREAK_NEAR - mod(sd.phase - f.sPos, STREAK_SPAN);
      const len = streakLen * sd.len;
      const depth = (STREAK_NEAR - z) / STREAK_SPAN;
      const b = Math.pow(1 - depth, 2) * (0.35 + 0.9 * speedK) * (reduced ? 0.6 : 1);
      const o = i * 6;
      streakPos[o] = sd.x;
      streakPos[o + 1] = sd.y;
      streakPos[o + 2] = z;
      streakPos[o + 3] = sd.x;
      streakPos[o + 4] = sd.y;
      streakPos[o + 5] = z - len;
      const c = sd.gold ? GOLD : CYAN;
      streakCol[o] = (c.r * 0.6 + 0.4) * b * 1.6;
      streakCol[o + 1] = (c.g * 0.6 + 0.4) * b * 1.6;
      streakCol[o + 2] = (c.b * 0.6 + 0.4) * b * 1.6;
      streakCol[o + 3] = 0;
      streakCol[o + 4] = 0;
      streakCol[o + 5] = 0;
    }
    streakGeo.setDrawRange(0, streakDrawCount * 2);
    streakGeo.attributes.position.needsUpdate = true;
    streakGeo.attributes.color.needsUpdate = true;

    /* Compuertas */
    liveIds.clear();
    for (const ob of f.obs) {
      const d = ob.s - f.sPos;
      if (d > VIEW_DEPTH + 1) break;
      liveIds.add(ob.id);
      if (!gates.has(ob.id)) gates.set(ob.id, createGate(ob));
    }
    const nextId = f.obs.length > 0 ? f.obs[0].id : -1;
    for (const [id, g] of gates) {
      const d = g.ob.s - f.sPos;
      if (!liveIds.has(id) && d < -(CAM_D + 0.25)) {
        removeGate(g);
        gates.delete(id);
        continue;
      }
      g.group.position.z = -d;
      if (g.geo.hasSectors) g.rotor.rotation.z = sectorCenterAt(g.ob.sectors[0], f.rotT);
      const fadeIn = clamp((VIEW_DEPTH - d) / 3, 0, 1);
      const fadeOut = d < 0 ? clamp(1 + d / (CAM_D * 0.85), 0, 1) : 1;
      const k = fadeIn * fadeOut;
      const hitK = clamp(1 - (clock - g.hitAt) / HIT_PULSE_SEC, 0, 1);
      const bright = id === nextId ? 1.55 : 1.15;
      tmpC.copy(g.base).multiplyScalar(bright).lerp(RED, hitK);
      if (hitK > 0) tmpC.multiplyScalar(1 + hitK * 1.4);
      g.mats.rim.color.copy(tmpC);
      g.mats.rim.opacity = k;
      g.mats.glow.color.copy(tmpC).multiplyScalar(0.55);
      g.mats.glow.opacity = k;
      g.mats.wall.opacity = 0.88 * k;
      g.mats.wall.emissive.setRGB(0.01 + hitK * 0.7, 0.035 + hitK * 0.05, 0.07);
      g.mats.collar.opacity = k;
      g.mats.collar.emissive.setRGB(0.02 + hitK * 0.5, 0.07, 0.12);
    }

    /* Balizas */
    for (const b of beacons) {
      const z = STREAK_NEAR - mod(b.phase - f.sPos * 1, STREAK_SPAN);
      b.g.position.z = z;
      // Se repliegan junto a un collar para no atravesarlo.
      let nearest = Infinity;
      for (const g of gates.values()) nearest = Math.min(nearest, Math.abs(g.group.position.z - z));
      const sc = clamp((nearest - 0.12) / 0.3, 0, 1);
      b.g.visible = sc > 0.01;
      b.inner.scale.setScalar(Math.max(0.001, sc));
      const blink = 0.35 + 0.65 * Math.max(0, Math.sin(clock * 3.2 + b.blink));
      (b.light.material as THREE.SpriteMaterial).opacity = blink;
      b.light.visible = true;
    }

    /* Nave: posición exacta de la simulación; sólo la actitud se suaviza */
    if (firstFrame) {
      lastX = f.x;
      lastY = f.y;
      camX = f.x * CAM_FOLLOW;
      camY = f.y * CAM_FOLLOW;
    }
    const ivx = dt > 0 ? (f.x - lastX) / dt : 0;
    const ivy = dt > 0 ? (f.y - lastY) / dt : 0;
    lastX = f.x;
    lastY = f.y;
    const av = smooth(dt, 0.07);
    vxs += (ivx - vxs) * av;
    vys += (ivy - vys) * av;
    const aa = smooth(dt, 0.09);
    const hover = reduced ? 0 : Math.sin(clock * 2.1) * 0.035;
    bank += (clamp(-vxs * 0.34, -0.85, 0.85) + hover - bank) * aa;
    pitch += (clamp(vys * 0.24, -0.5, 0.5) - pitch) * aa;
    yaw += (clamp(-vxs * 0.1, -0.3, 0.3) - yaw) * aa;
    shipRoot.position.set(f.x, f.y, 0);
    attitude.rotation.set(pitch, yaw, bank, "YXZ");
    shipLight.position.set(f.x, f.y + 0.05, 0.25);
    const shipHitK = clamp(1 - (clock - shipHitAt) / 0.45, 0, 1);
    if (ship) {
      for (const m of ship.tintable) m.emissive.setRGB(shipHitK * 0.9, shipHitK * 0.12, 0);
    }
    const flicker = 1 + Math.sin(clock * 47) * 0.06 + Math.sin(clock * 31) * 0.05;
    const eScale = SHIP_SPAN * (0.2 + 0.14 * speedK) * flicker;
    for (let i = 0; i < engineSprites.length; i++) {
      engineSprites[i].scale.setScalar(i % 2 === 0 ? eScale : eScale * 0.42);
    }
    shipLight.intensity = 1.6 + 1.2 * speedK;
    footprintMat.opacity = 0.22 + 0.5 * shipHitK;
    footprintMat.color.copy(WHITE).lerp(RED, shipHitK);

    /* Guía del tutorial */
    const next = f.obs[0];
    if (f.showGuide && next && next.s - f.sPos > 0.05 && next.s - f.sPos < VIEW_DEPTH) {
      guide.visible = true;
      guide.position.set(f.x, f.y, -(next.s - f.sPos) + 0.04);
    } else {
      guide.visible = false;
    }

    /* Partículas */
    for (const b of bursts) {
      if (!b.active) continue;
      const a = (clock - b.start) / BURST_SEC;
      if (a >= 1) {
        b.active = false;
        b.points.visible = false;
        b.ring.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - a, 3);
      const z = -(b.s - f.sPos);
      const r = TUNEL_SHIP_RADIUS * 1.2 + 0.22 * e;
      b.points.visible = true;
      b.ring.visible = true;
      b.points.position.set(b.x, b.y, z);
      b.points.scale.set(r, r, 1);
      b.ring.position.set(b.x, b.y, z);
      const rr = TUNEL_SHIP_RADIUS * 1.1 + 0.15 * e;
      b.ring.scale.set(rr, rr, 1);
      b.pmat.opacity = 1 - a;
      b.rmat.opacity = (1 - a) * 0.6;
    }

    /* Cámara: sigue a la nave con retardo; FOV se abre con la velocidad */
    const ac = smooth(dt, CAM_TAU);
    camX += (f.x * CAM_FOLLOW - camX) * ac;
    camY += (f.y * CAM_FOLLOW - camY) * ac;
    const targetHalf = VIEW_HALF * (1 + (reduced ? 0.3 : 1) * FOV_KICK * speedK);
    viewHalf += (targetHalf - viewHalf) * smooth(dt, 0.35);
    updateProjection();
    let sx = 0;
    let sy = 0;
    const shakeK = reduced ? 0 : clamp(1 - (clock - shakeT) / 0.45, 0, 1);
    if (shakeK > 0) {
      const amp = 0.045 * shakeK * shakeK;
      sx = (Math.random() * 2 - 1) * amp;
      sy = (Math.random() * 2 - 1) * amp;
    }
    // Retroceso: la cámara se aparta de golpe y vuelve (reducido sin sacudida).
    const ra = clock - recoilT;
    let recoil = 0;
    if (ra >= 0 && ra < RECOIL_SEC) {
      const env = ra < 0.08 ? ra / 0.08 : Math.pow(1 - (ra - 0.08) / (RECOIL_SEC - 0.08), 2);
      recoil = RECOIL_Z * env * (reduced ? 0.3 : 1);
    }
    camera.position.set(camX + sx, camY + sy, CAM_D + recoil);
    camera.rotation.set(reduced ? 0 : recoil * 0.25, 0, reduced ? 0 : bank * 0.12);

    firstFrame = false;
    if (composer && quality === 2) composer.render(dt);
    else renderer.render(scene, camera);
  };

  return {
    kind: "webgl",
    resize(nw, nh) {
      w = Math.max(1, nw);
      h = Math.max(1, nh);
      renderer.setSize(w, h, false);
      composer?.setPixelRatio(renderer.getPixelRatio());
      composer?.setSize(w, h);
      updateProjection();
    },
    render,
    shipScreen() {
      tmpV.copy(shipRoot.position).project(camera);
      return { x: ((tmpV.x + 1) / 2) * w, y: ((1 - tmpV.y) / 2) * h };
    },
    gatePassed(ob, x, y) {
      spawnBurst(ob.s, x, y, WHITE.clone().lerp(CYAN, 0.5));
    },
    gateHit(ob, x, y) {
      const g = gates.get(ob.id);
      if (g) g.hitAt = clock;
      shakeT = clock;
      recoilT = clock;
      shipHitAt = clock;
      spawnBurst(ob.s, x, y, RED);
    },
    dispose() {
      disposed = true;
      canvas.removeEventListener("webglcontextlost", onContextLost);
      for (const g of gates.values()) removeGate(g);
      gates.clear();
      for (const m of allMats) {
        m.wall.dispose();
        m.collar.dispose();
        m.rim.dispose();
        m.glow.dispose();
      }
      collarGeo.body.dispose();
      collarGeo.rim.dispose();
      collarGeo.glow.dispose();
      tunnelGeo.dispose();
      tunnelMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      (core2.material as THREE.Material).dispose();
      haloMat.dispose();
      streakGeo.dispose();
      streakMat.dispose();
      for (const b of beacons) (b.light.material as THREE.Material).dispose();
      beaconLightMat.dispose();
      if (beaconModel) disposeObject(beaconModel);
      if (ship) disposeObject(ship.object);
      engineMat.dispose();
      engineCoreMat.dispose();
      footprintGeo.dispose();
      footprintMat.dispose();
      guideGeo.dispose();
      guideMat.dispose();
      burstGeo.dispose();
      ringGeo.dispose();
      for (const b of bursts) {
        b.pmat.dispose();
        b.rmat.dispose();
      }
      textures.forEach((t) => t.dispose());
      dropComposer();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
