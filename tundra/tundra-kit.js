import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { DRACOLoader } from './vendor/loaders/DRACOLoader.js';

const MODEL_URL = './t3-tundra.glb';
const DRACO_DECODER_PATH = './vendor/draco/';

const HIDDEN_UNDERBODY = /^(Engine|Air_Cleaner|Washer_Bottle|Engine_Fuse|Anti_Lock|AC_Compressor|Power_Brake|Master_Cylinder|Engine_Brain|Engine_Part_Battery|Alternator|Engine_Frame|Transmission|Rear_Drive_Shaft|Rear_Axle|R_Front_Knee|R_Axle|L_Front_Knee|L_Axle|Exhaust_System|Carrier_Assembly|Transfer_Case|Radiator)/i;

const PAINT_BLACK = new THREE.Color(0x0b0c10);
const TINT_BLACK = new THREE.Color(0x040507);
const INTERIOR_GREY = new THREE.Color(0x2b2d31);
const TITANIUM = new THREE.Color(0x8d9298);
const CHROME = new THREE.Color(0xc5c9ce);
const INTERIOR_TRIM = /interior_(second|third|fourth|fifth|sixth|ninth)/;

function applyPaintFinish(mat) {
  mat.color.copy(PAINT_BLACK);
  mat.metalness = 0.22;
  mat.roughness = 0.18;
  mat.transparent = false;
  mat.opacity = 1;
  mat.depthWrite = true;
  if ('transmission' in mat) mat.transmission = 0;
  if ('clearcoat' in mat) {
    mat.clearcoat = 1;
    mat.clearcoatRoughness = 0.08;
  }
}

function applyEightyPercentTint(mat) {
  mat.color.copy(TINT_BLACK);
  mat.metalness = 0.08;
  mat.roughness = 0.06;
  mat.transparent = true;
  mat.opacity = 0.88;
  mat.depthWrite = false;
  if ('transmission' in mat) mat.transmission = 0.06;
  if ('clearcoat' in mat) {
    mat.clearcoat = 0.7;
    mat.clearcoatRoughness = 0.08;
  }
}

function applyInteriorGrey(mat) {
  mat.color.copy(INTERIOR_GREY);
  mat.metalness = 0.04;
  mat.roughness = 0.84;
}

function createTailPipe(side) {
  const start = new THREE.Vector3(side * 0.18, 0.85, -1.16);
  const end = new THREE.Vector3(side * 0.72, 0.54, -2.16);
  const dir = new THREE.Vector3().subVectors(end, start);
  const length = dir.length();

  const chrome = new THREE.MeshPhysicalMaterial({
    color: 0xd5dbe1,
    metalness: 1,
    roughness: 0.12,
    clearcoat: 0.45,
    clearcoatRoughness: 0.1,
  });
  const bore = new THREE.MeshStandardMaterial({
    color: 0x121316,
    metalness: 0.35,
    roughness: 0.62,
  });

  const pipe = new THREE.Group();
  const run = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.026, length - 0.12, 22),
    chrome
  );
  run.position.y = (length - 0.12) / 2;

  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.042, 0.14, 28, 1, true),
    chrome
  );
  sleeve.scale.set(1.22, 1, 0.82);
  sleeve.position.y = length - 0.07;

  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.006, 10, 28), chrome);
  lip.rotation.x = Math.PI / 2;
  lip.scale.set(1.22, 0.82, 1);
  lip.position.y = length;

  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.11, 24), bore);
  inner.scale.set(1.22, 1, 0.82);
  inner.position.y = length - 0.055;

  pipe.add(run, sleeve, lip, inner);
  pipe.position.copy(start);
  pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return pipe;
}

function addTrdExhaustTips(scene) {
  scene.add(createTailPipe(1), createTailPipe(-1));
}

const BEDSIDE_X_BY_Z = [
  [-1.78, 0.904],
  [-1.86, 0.897],
  [-1.94, 0.891],
  [-2.02, 0.883],
  [-2.10, 0.880],
  [-2.18, 0.876],
  [-2.26, 0.876],
  [-2.34, 0.874],
];

function bedsideOuterX(z) {
  if (z >= BEDSIDE_X_BY_Z[0][0]) return BEDSIDE_X_BY_Z[0][1];
  const last = BEDSIDE_X_BY_Z[BEDSIDE_X_BY_Z.length - 1];
  if (z <= last[0]) return last[1];
  for (let i = 0; i < BEDSIDE_X_BY_Z.length - 1; i++) {
    const [z0, x0] = BEDSIDE_X_BY_Z[i];
    const [z1, x1] = BEDSIDE_X_BY_Z[i + 1];
    if (z <= z0 && z >= z1) {
      const t = (z0 - z) / (z0 - z1);
      return x0 + (x1 - x0) * t;
    }
  }
  return last[1];
}

function createBedDecal(side, texture) {
  const height = 0.1024;
  const width = height * (texture.image.width / texture.image.height);
  const geometry = new THREE.PlaneGeometry(width, height, 18, 2);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(side * 0.89, 1.07, -2.02);
  mesh.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  mesh.updateMatrixWorld(true);

  const pos = geometry.attributes.position;
  const world = new THREE.Vector3();
  const inverse = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  for (let i = 0; i < pos.count; i++) {
    world.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    world.x = side * (bedsideOuterX(world.z) + 0.004);
    world.applyMatrix4(inverse);
    pos.setXYZ(i, world.x, world.y, world.z);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return mesh;
}

function prepareDecalTexture(texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function createGrilleBadge(texture) {
  const width = 0.172;
  const height = width * (texture.image.height / texture.image.width);
  const geometry = new THREE.PlaneGeometry(width, height);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  // Right side of the grille as viewed from the front, inset from the outer frame.
  mesh.position.set(0.286, 0.978, 2.490);
  mesh.name = 'T3_Grille_Badge';
  return mesh;
}

function tonneauQuarter(t) {
  const u = Math.min(1, Math.max(0, t));
  return {
    out: Math.sin(u * Math.PI * 0.5),
    drop: 1 - Math.cos(u * Math.PI * 0.5),
  };
}

function lerpTonneauKeys(z, keys) {
  if (z >= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (z <= last[0]) return last[1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [z0, v0] = keys[i];
    const [z1, v1] = keys[i + 1];
    if (z <= z0 && z >= z1) {
      const t = (z0 - z) / (z0 - z1);
      return v0 + (v1 - v0) * t;
    }
  }
  return last[1];
}

function bedOuterHalfWidth(z) {
  return lerpTonneauKeys(z, [
    [-0.538, 0.876],
    [-0.70, 0.882],
    [-0.90, 0.892],
    [-1.20, 0.916],
    [-1.50, 0.924],
    [-1.80, 0.900],
    [-2.10, 0.868],
    [-2.35, 0.858],
    [-2.50, 0.848],
  ]);
}

function tonneauHalfFlat(z) {
  return lerpTonneauKeys(z, [
    [-0.538, 0.825],
    [-1.50, 0.846],
    [-2.05, 0.830],
    [-2.35, 0.830],
    [-2.50, 0.827],
  ]);
}

function tonneauWrapDrop(z) {
  return lerpTonneauKeys(z, [
    [-0.538, 0.073],
    [-1.50, 0.077],
    [-2.05, 0.066],
    [-2.50, 0.054],
  ]);
}

function createTonneauGeometry() {
  const zFront = -0.538;
  const zRear = -2.452;
  const yTop = 1.386;
  const thickness = 0.016;
  const rearWrap = 0.021;
  const rearOverhang = 0.008;
  const rearDrop = 0.059;
  const frontRound = 0.024;
  const nz = 52;
  const nFlat = 12;
  const nWrap = 16;
  const nx = nFlat + nWrap * 2;

  const xAt = (j, z) => {
    const halfFlat = tonneauHalfFlat(z);
    const outer = bedOuterHalfWidth(z);
    const wrapWidth = Math.max(0.02, outer - halfFlat);
    if (j < nWrap) {
      const t = 1 - j / nWrap;
      return -(halfFlat + wrapWidth * Math.sin(t * Math.PI * 0.5));
    }
    if (j > nWrap + nFlat) {
      const t = (j - nWrap - nFlat) / nWrap;
      return halfFlat + wrapWidth * Math.sin(t * Math.PI * 0.5);
    }
    const t = (j - nWrap) / nFlat;
    return -halfFlat + t * halfFlat * 2;
  };

  const pointAt = (j, i, inset) => {
    const zFlat = zFront + (i / nz) * (zRear - zFront);
    const rearT = zFlat <= zRear + rearWrap ? Math.min(1, (zRear + rearWrap - zFlat) / rearWrap) : 0;
    const rearQ = tonneauQuarter(rearT);
    const z = zFlat - rearOverhang * rearQ.out;
    const x = xAt(j, zFlat);
    let sideT = 0;
    if (j < nWrap) sideT = 1 - j / nWrap;
    else if (j > nWrap + nFlat) sideT = (j - nWrap - nFlat) / nWrap;
    const sideQ = tonneauQuarter(sideT);
    const frontT = zFlat >= zFront && zFlat <= zFront + frontRound ? (zFront + frontRound - zFlat) / frontRound : 0;
    let y = yTop - tonneauWrapDrop(zFlat) * sideQ.drop - rearDrop * rearQ.drop * (1 - 0.28 * sideQ.drop);
    y -= 0.012 * tonneauQuarter(frontT).drop;
    if (inset) {
      y -= thickness;
      const pull = 0.012 * sideQ.drop;
      return new THREE.Vector3(
        x - Math.sign(x || 1) * pull,
        y,
        z + 0.01 * rearQ.drop
      );
    }
    return new THREE.Vector3(x, y, z);
  };

  const positions = [];
  const indices = [];
  const pushVertex = (v) => {
    positions.push(v.x, v.y, v.z);
    return positions.length / 3 - 1;
  };

  const outer = [];
  const inner = [];
  for (let i = 0; i <= nz; i++) {
    outer[i] = [];
    inner[i] = [];
    for (let j = 0; j <= nx; j++) {
      outer[i][j] = pushVertex(pointAt(j, i, false));
      inner[i][j] = pushVertex(pointAt(j, i, true));
    }
  }

  const addQuad = (a, b, c, d) => {
    indices.push(a, b, c, a, c, d);
  };

  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nx; j++) {
      addQuad(outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i + 1][j]);
      addQuad(inner[i][j], inner[i + 1][j], inner[i + 1][j + 1], inner[i][j + 1]);
    }
  }

  for (let i = 0; i < nz; i++) {
    addQuad(outer[i][0], outer[i + 1][0], inner[i + 1][0], inner[i][0]);
    addQuad(outer[i][nx], inner[i][nx], inner[i + 1][nx], outer[i + 1][nx]);
  }
  for (let j = 0; j < nx; j++) {
    addQuad(outer[0][j], inner[0][j], inner[0][j + 1], outer[0][j + 1]);
    addQuad(outer[nz][j], outer[nz][j + 1], inner[nz][j + 1], inner[nz][j]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createTonneauCover() {
  const material = new THREE.MeshPhysicalMaterial({
    color: PAINT_BLACK,
    metalness: 0.22,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });
  const mesh = new THREE.Mesh(createTonneauGeometry(), material);
  mesh.name = 'Tonneau_Cover';
  return mesh;
}

function addTonneauCover(scene) {
  scene.add(createTonneauCover());
}

/**
 * Build a custom dark automotive studio light-box environment for PMREM reflections.
 * Overhead and side strip softboxes trace crisp specular lines along gloss-black bodywork.
 */
function buildStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x06070a);

  const addSoftbox = (w, h, color, intensity, pos, lookAt = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
  };

  // Main overhead automotive light bar (runs along the length of the truck)
  addSoftbox(2.4, 9.0, 0xffffff, 3.0, [0, 5.2, 0.2], [0, 0.8, 0.2]);
  // Secondary angled overhead strips for crisp hood & fender highlights
  addSoftbox(1.5, 7.5, 0xdce8ff, 2.2, [4.6, 3.6, 0.5], [0, 0.9, 0.3]);
  addSoftbox(1.5, 7.5, 0xe8f0ff, 2.0, [-4.8, 3.4, 0.2], [0, 0.9, 0.2]);
  // Front-left key softbox to illuminate grille, T3 badge, and front 3/4 fender
  addSoftbox(4.2, 2.2, 0xf6f8ff, 2.2, [4.2, 2.1, 5.2], [0, 0.8, 0.8]);
  // Rear-right rim strip to carve out the cab roofline & SnugTop tonneau edge
  addSoftbox(4.5, 2.0, 0xc8dcff, 2.4, [-4.0, 2.6, -5.0], [0, 1.0, -0.5]);
  // Subtle low horizon bounce strips so lower door panels & fender flares read cleanly
  addSoftbox(10.0, 0.8, 0x454f62, 1.2, [5.8, 0.65, 0], [0, 0.65, 0]);
  addSoftbox(10.0, 0.8, 0x454f62, 1.1, [-5.8, 0.65, 0], [0, 0.65, 0]);
  // Subtle Toyota-red accent reflection strip low behind the truck
  addSoftbox(3.5, 0.55, 0xeb0a1e, 0.75, [0, 0.9, -6.2], [0, 0.8, 0]);

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return rt.texture;
}

function prepareTundraModel(model) {
  model.traverse((obj) => {
    if (HIDDEN_UNDERBODY.test(obj.name || '')) {
      obj.visible = false;
      return;
    }
    if (!obj.isMesh) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (!mat) continue;
      const name = (mat.name || '').toLowerCase();
      if (name.includes('carpaint') && !name.includes('exhaust')) {
        applyPaintFinish(mat);
      } else if (name.includes('roof_glass')) {
        applyPaintFinish(mat);
        mat.metalness = 0.12;
        mat.roughness = 0.88;
        mat.envMapIntensity = 0.14;
        if ('clearcoat' in mat) {
          mat.clearcoat = 0.28;
          mat.clearcoatRoughness = 0.3;
        }
      } else if (
        name.includes('l_rear_window_windowglass') ||
        name.includes('r_rear_window_windowglass') ||
        name.includes('tundra_interior_darkglass')
      ) {
        applyEightyPercentTint(mat);
      } else if (name.includes('rim')) {
        mat.color.copy(TITANIUM);
        mat.metalness = 0.88;
        mat.roughness = 0.28;
      } else if (name.includes('chrome') || name.includes('mattemetal')) {
        mat.color.copy(CHROME);
        mat.metalness = 1;
        mat.roughness = Math.min(mat.roughness ?? 0.2, 0.18);
      } else if (name.includes('brakedisk')) {
        mat.metalness = 0.7;
        mat.roughness = 0.42;
      } else if (INTERIOR_TRIM.test(name)) {
        applyInteriorGrey(mat);
      }
      if (mat.transparent) {
        mat.depthWrite = false;
      }
      mat.needsUpdate = true;
    }
  });

  const visibleBox = () => {
    const box = new THREE.Box3();
    model.updateMatrixWorld(true);
    model.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      let parent = obj.parent;
      while (parent) {
        if (!parent.visible) return;
        parent = parent.parent;
      }
      box.expandByObject(obj);
    });
    return box;
  };

  let box = visibleBox();
  let size = box.getSize(new THREE.Vector3());
  if (size.x > size.z * 1.15) {
    model.rotation.y = Math.PI / 2;
    box = visibleBox();
    size = box.getSize(new THREE.Vector3());
  }
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= box.min.y;
  model.updateMatrixWorld(true);
  return size;
}

function resolveAsset(assetBase, name) {
  const base = assetBase.endsWith('/') ? assetBase.slice(0, -1) : assetBase;
  return `${base}/${name}`;
}

function addBedDecals(scene, assetBase = '.', onReady) {
  new THREE.TextureLoader().load(
    resolveAsset(assetBase, 't3-bed-decal.png'),
    (texture) => {
      const map = prepareDecalTexture(texture);
      scene.add(createBedDecal(1, map), createBedDecal(-1, map));
      if (onReady) onReady();
    },
    undefined,
    () => {
      if (onReady) onReady();
    }
  );
}

function addGrilleBadge(scene, assetBase = '.', onReady) {
  new THREE.TextureLoader().load(
    resolveAsset(assetBase, 't3-grille-badge.png'),
    (texture) => {
      scene.add(createGrilleBadge(prepareDecalTexture(texture)));
      if (onReady) onReady();
    },
    undefined,
    () => {
      if (onReady) onReady();
    }
  );
}

function loadTundraModel({ assetBase = '.', dracoPath = './vendor/draco/' } = {}) {
  return new Promise((resolve, reject) => {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoPath);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.load(
      resolveAsset(assetBase, 't3-tundra.glb'),
      (gltf) => {
        const model = gltf.scene;
        const size = prepareTundraModel(model);
        resolve({ model, size, dracoLoader });
      },
      undefined,
      reject
    );
  });
}

function dressTundraScene(scene, assetBase = '.') {
  addTrdExhaustTips(scene);
  addTonneauCover(scene);
  return new Promise((resolve) => {
    let pending = 2;
    const done = () => {
      pending -= 1;
      if (pending <= 0) resolve();
    };
    addBedDecals(scene, assetBase, done);
    addGrilleBadge(scene, assetBase, done);
  });
}

export {
  MODEL_URL,
  DRACO_DECODER_PATH,
  buildStudioEnvironment,
  prepareTundraModel,
  addTrdExhaustTips,
  addTonneauCover,
  addBedDecals,
  addGrilleBadge,
  loadTundraModel,
  dressTundraScene,
};
