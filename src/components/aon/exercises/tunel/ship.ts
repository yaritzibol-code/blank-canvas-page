/**
 * AON · Túnel 3D — nave del jugador.
 *
 * Carga `AON_MODELS.ship` (GLB con meshopt) y la normaliza: nariz hacia −Z
 * (hacia el fondo del túnel), centrada en el origen y con una envergadura que
 * cabe dentro del círculo de colisión (radio TUNEL_SHIP_RADIUS). Si el modelo
 * no carga, se construye una nave procedural (punta de flecha delta) para que
 * el ejercicio funcione siempre.
 */
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TUNEL_SHIP_RADIUS } from "@/modules/aon/tunel";

/** Envergadura visual: ≈ diámetro del círculo de colisión. */
export const SHIP_SPAN = TUNEL_SHIP_RADIUS * 2 * 0.98;

export interface ShipModel {
  object: THREE.Object3D;
  /** Toberas en el marco normalizado (para los brillos del motor). */
  nozzles: THREE.Vector3[];
  /** Materiales cuyo emissive se tiñe en un choque. */
  tintable: THREE.MeshStandardMaterial[];
  procedural: boolean;
}

/** Centra el objeto y lo escala para que su anchura (X) sea SHIP_SPAN. */
function normalize(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const k = SHIP_SPAN / Math.max(1e-6, size.x);
  const center = box.getCenter(new THREE.Vector3());
  root.position.sub(center.multiplyScalar(k));
  root.scale.multiplyScalar(k);
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(root);
}

/**
 * Carga el GLB de la nave. El modelo viene con la nariz hacia −X, arriba +Y y
 * las toberas en +X: girar −90° en Y lleva −X → −Z.
 */
export async function loadShipModel(
  loader: GLTFLoader,
  url: string,
  envMap: THREE.Texture | null,
): Promise<ShipModel> {
  const gltf = await loader.loadAsync(url);
  const model = gltf.scene;
  model.rotation.y = -Math.PI / 2;
  const holder = new THREE.Group();
  holder.add(model);
  const box = normalize(model);
  const tintable: THREE.MeshStandardMaterial[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m instanceof THREE.MeshStandardMaterial) {
        if (envMap) {
          m.envMap = envMap;
          m.envMapIntensity = 0.9;
        }
        m.emissive.set(0x000000);
        tintable.push(m);
      }
    }
  });
  const len = box.max.z - box.min.z;
  const span = box.max.x - box.min.x;
  return {
    object: holder,
    nozzles: [
      new THREE.Vector3(-span * 0.16, box.min.y * 0.1, box.max.z - len * 0.02),
      new THREE.Vector3(span * 0.16, box.min.y * 0.1, box.max.z - len * 0.02),
    ],
    tintable,
    procedural: false,
  };
}

/** Nave procedural de respaldo: fuselaje cónico + alas delta + cabina. */
export function buildProceduralShip(envMap: THREE.Texture | null): ShipModel {
  const group = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({
    color: 0xdfe6ee,
    metalness: 0.75,
    roughness: 0.28,
    envMap,
    envMapIntensity: 1,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x1b2f4a,
    metalness: 0.6,
    roughness: 0.4,
    envMap,
    envMapIntensity: 0.8,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x0c2233,
    emissive: new THREE.Color(0x2fb7d0),
    emissiveIntensity: 0.9,
    metalness: 0.2,
    roughness: 0.1,
    envMap,
  });
  const accent = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x5fd4e6) });

  // Fuselaje: torno con nariz afilada hacia −Z.
  const profile = [
    new THREE.Vector2(0.0, -1.0),
    new THREE.Vector2(0.06, -0.8),
    new THREE.Vector2(0.13, -0.45),
    new THREE.Vector2(0.17, -0.05),
    new THREE.Vector2(0.18, 0.4),
    new THREE.Vector2(0.15, 0.62),
    new THREE.Vector2(0.0, 0.64),
  ];
  const body = new THREE.LatheGeometry(profile, 24);
  body.rotateX(Math.PI / 2); // eje Y del torno → Z (nariz en −Z)
  body.scale(1, 0.75, 1);
  group.add(new THREE.Mesh(body, hull));

  // Alas delta extruidas.
  const wing = new THREE.Shape();
  wing.moveTo(0.12, -0.35);
  wing.lineTo(1.0, 0.45);
  wing.lineTo(0.92, 0.6);
  wing.lineTo(0.12, 0.5);
  wing.lineTo(0.12, -0.35);
  const wingGeo = new THREE.ExtrudeGeometry(wing, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
  wingGeo.rotateX(Math.PI / 2);
  wingGeo.translate(0, 0.02, 0);
  const right = new THREE.Mesh(wingGeo, hull);
  const left = new THREE.Mesh(wingGeo, hull);
  left.scale.x = -1;
  group.add(right, left);

  // Franjas de las alas y derivas.
  const stripe = new THREE.BoxGeometry(0.5, 0.012, 0.03);
  for (const sx of [-1, 1]) {
    const s = new THREE.Mesh(stripe, accent);
    s.position.set(sx * 0.55, 0.045, 0.32);
    s.rotation.y = sx * -0.78;
    group.add(s);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.22, 0.3), dark);
    fin.position.set(sx * 0.2, 0.14, 0.42);
    fin.rotation.z = sx * -0.35;
    group.add(fin);
  }

  // Cabina.
  const canopy = new THREE.SphereGeometry(0.11, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(0.9, 0.8, 2.2);
  const cab = new THREE.Mesh(canopy, glass);
  cab.position.set(0, 0.08, -0.2);
  group.add(cab);

  // Toberas.
  const nozzleGeo = new THREE.CylinderGeometry(0.07, 0.085, 0.14, 16, 1, true);
  nozzleGeo.rotateX(Math.PI / 2);
  const nozzles: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) {
    const n = new THREE.Mesh(nozzleGeo, dark);
    n.position.set(sx * 0.1, 0, 0.64);
    group.add(n);
    nozzles.push(new THREE.Vector3(sx * 0.1, 0, 0.72));
  }

  const holder = new THREE.Group();
  holder.add(group);
  normalize(group);
  // Las toberas siguen la misma transformación que el grupo.
  group.updateMatrix();
  for (const n of nozzles) n.applyMatrix4(group.matrix);
  return { object: holder, nozzles, tintable: [hull, dark], procedural: true };
}

/** Libera geometrías, materiales y texturas de un objeto. */
export function disposeObject(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh && !(o as THREE.Points).isPoints && !(o as THREE.Line).isLine) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
      m.dispose();
    }
  });
  textures.forEach((t) => t.dispose());
}
