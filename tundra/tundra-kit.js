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
const DEFAULT_CONFIG_ID = 'black';
const TUNDRA_CONFIGS = {
  black: { id: 'black', label: 'Black', swatch: '#1A1B1F', color: 0x0b0c10 },
  white: { id: 'white', label: 'White', swatch: '#E8E4D9', color: 0xe8e4d9 },
  sand: { id: 'sand', label: 'Sand', swatch: '#C9B48A', color: 0xb8a478 },
  jade: { id: 'jade', label: 'Jade/Green', swatch: '#2A5A48', color: 0x1f4a3c },
  salsa: { id: 'salsa', label: 'Salsa/Red', swatch: '#8E2430', color: 0x7a1f2b },
  grey: { id: 'grey', label: 'Grey', swatch: '#8A8D91', color: 0x6d7074 },
  blue: { id: 'blue', label: 'Blue', swatch: '#3D6A94', color: 0x345a80 },
  metallic: { id: 'metallic', label: 'Metallic', swatch: '#C8CCD0', color: 0xb4b8bc, metallic: true },
};
const LEGACY_PAINT_IDS = { red: 'sand', terminator: 'black', 'terminator-jade': 'jade' };
const TERMINATOR_PAINTS = new Set(['black', 'jade']);
const BED_CHOICES = new Set(['open', 'tonneau', 'bedCap']);

const DEFAULT_TRUCK_OPTIONS = {
  bed: 'tonneau',
  tonneau: true,
  bedCap: false,
  trd: false,
  trdColor: 'black',
  v8: false,
  terminator: true,
};
const TRD_DECAL_COLORS = {
  black: { fill: [8, 8, 10], ink: [255, 255, 255] },
  red: { fill: [196, 22, 32], ink: [255, 255, 255] },
  white: { fill: [244, 245, 247], ink: [12, 12, 14] },
};

function resolvePaintId(configId) {
  if (LEGACY_PAINT_IDS[configId]) return LEGACY_PAINT_IDS[configId];
  return TUNDRA_CONFIGS[configId] ? configId : DEFAULT_CONFIG_ID;
}

function resolveTundraConfig(configId) {
  return TUNDRA_CONFIGS[resolvePaintId(configId)] || TUNDRA_CONFIGS[DEFAULT_CONFIG_ID];
}

function terminatorAllowed(paintId) {
  return TERMINATOR_PAINTS.has(resolvePaintId(paintId));
}

function resolveBedChoice(options) {
  if (options && BED_CHOICES.has(options.bed)) return options.bed;
  if (options && options.bedCap === true) return 'bedCap';
  if (options && options.tonneau === false) return 'open';
  return DEFAULT_TRUCK_OPTIONS.bed;
}

function resolveTruckOptions(options, paintId) {
  const src = options && typeof options === 'object' ? options : null;
  const rawPaint = paintId || null;
  const migratedTerminator = rawPaint === 'terminator' || rawPaint === 'terminator-jade';
  const firstVisit = !rawPaint && !src;
  let terminator;
  if (src && typeof src.terminator === 'boolean') terminator = src.terminator;
  else if (migratedTerminator || firstVisit) terminator = true;
  else terminator = false;
  if (terminator && !terminatorAllowed(rawPaint || DEFAULT_CONFIG_ID)) terminator = false;

  let trd = src && typeof src.trd === 'boolean' ? src.trd : DEFAULT_TRUCK_OPTIONS.trd;
  let v8;
  if (src && typeof src.v8 === 'boolean') v8 = src.v8;
  else v8 = terminator ? false : true;
  if (terminator) {
    trd = false;
    v8 = false;
  }

  const bed = resolveBedChoice(src);
  return {
    bed,
    tonneau: bed === 'tonneau',
    bedCap: bed === 'bedCap',
    trd,
    trdColor: src && TRD_DECAL_COLORS[src.trdColor] ? src.trdColor : DEFAULT_TRUCK_OPTIONS.trdColor,
    v8,
    terminator,
  };
}

function normalizeTruckSetup(paintId, options) {
  return {
    paintId: resolvePaintId(paintId),
    options: resolveTruckOptions(options, paintId),
  };
}

function applyPaintFinish(mat, color = PAINT_BLACK, metallic = false) {
  mat.color.copy(color);
  mat.metalness = metallic ? 0.62 : 0.22;
  mat.roughness = metallic ? 0.2 : 0.18;
  mat.transparent = false;
  mat.opacity = 1;
  mat.depthWrite = true;
  if ('transmission' in mat) mat.transmission = 0;
  if ('clearcoat' in mat) {
    mat.clearcoat = 1;
    mat.clearcoatRoughness = metallic ? 0.06 : 0.08;
  }
}

function applyRoofPaintFinish(mat, color = PAINT_BLACK, metallic = false) {
  applyPaintFinish(mat, color, metallic);
  mat.metalness = metallic ? 0.28 : 0.12;
  mat.roughness = 0.88;
  mat.envMapIntensity = 0.14;
  if ('clearcoat' in mat) {
    mat.clearcoat = 0.28;
    mat.clearcoatRoughness = 0.3;
  }
}

function isBodyPaintName(name) {
  return name.includes('carpaint') && !name.includes('exhaust');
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
  pipe.name = 'TRD_Exhaust';
  return pipe;
}

function addTrdExhaustTips(scene) {
  scene.add(createTailPipe(1), createTailPipe(-1));
}

const BEDSIDE_X_BY_Z = [
  [-1.20, 0.923],
  [-1.30, 0.933],
  [-1.40, 0.935],
  [-1.50, 0.934],
  [-1.60, 0.921],
  [-1.70, 0.911],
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

function createBedsideDecal(side, texture, { name, height, y, z }) {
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
  mesh.name = name;
  mesh.position.set(side * 0.89, y, z);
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

const BEDSIDE_DECAL_PLACEMENT = {
  height: 0.1024,
  y: 1.07,
  z: -2.02,
};

function createBedDecal(side, texture) {
  return createBedsideDecal(side, texture, {
    name: 'T3_Bed_Decal',
    ...BEDSIDE_DECAL_PLACEMENT,
  });
}

const TRD_BEDSIDE_DECAL_PLACEMENT = {
  height: 0.0896,
  y: 1.068,
  z: -1.952,
};

function resolveTrdDecalColor(colorId) {
  return TRD_DECAL_COLORS[colorId] ? colorId : DEFAULT_TRUCK_OPTIONS.trdColor;
}

function createTrdDecalTexture(image, colorId) {
  const palette = TRD_DECAL_COLORS[resolveTrdDecalColor(colorId)];
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const t = (data[i] + data[i + 1] + data[i + 2]) / 765;
    data[i] = Math.round(palette.fill[0] + (palette.ink[0] - palette.fill[0]) * t);
    data[i + 1] = Math.round(palette.fill[1] + (palette.ink[1] - palette.fill[1]) * t);
    data[i + 2] = Math.round(palette.fill[2] + (palette.ink[2] - palette.fill[2]) * t);
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return prepareDecalTexture(texture);
}

function applyTrdDecalColor(scene, colorId) {
  const next = resolveTrdDecalColor(colorId);
  const image = scene.userData.trdDecalImage;
  if (!image || scene.userData.trdDecalColor === next) return;
  const texture = createTrdDecalTexture(image, next);
  const previous = scene.userData.trdDecalTexture;
  scene.traverse((obj) => {
    if (obj.name === 'TRD_Bed_Decal' && obj.material) {
      obj.material.map = texture;
      obj.material.needsUpdate = true;
    }
  });
  if (previous) previous.dispose();
  scene.userData.trdDecalTexture = texture;
  scene.userData.trdDecalColor = next;
}

function addTrdBedDecals(scene, assetBase = '.', onReady) {
  new THREE.TextureLoader().load(
    resolveAsset(assetBase, 'trd-off-road-decal.png'),
    (source) => {
      const image = source.image;
      const texture = createTrdDecalTexture(image, DEFAULT_TRUCK_OPTIONS.trdColor);
      scene.userData.trdDecalImage = image;
      scene.userData.trdDecalTexture = texture;
      scene.userData.trdDecalColor = DEFAULT_TRUCK_OPTIONS.trdColor;
      [1, -1].forEach((side) => {
        const mesh = createBedsideDecal(side, texture, {
          name: 'TRD_Bed_Decal',
          ...TRD_BEDSIDE_DECAL_PLACEMENT,
        });
        mesh.visible = false;
        scene.add(mesh);
      });
      source.dispose();
      if (onReady) onReady();
    },
    undefined,
    () => {
      if (onReady) onReady();
    }
  );
}

function prepareDecalTexture(texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function createGrilleDecal(texture, { name, width, x, y, z }) {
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
  mesh.position.set(x, y, z);
  mesh.name = name;
  return mesh;
}

function createGrilleBadge(texture) {
  // Right side of the grille as viewed from the front, inset from the outer frame.
  return createGrilleDecal(texture, {
    name: 'T3_Grille_Badge',
    width: 0.172,
    x: 0.286,
    y: 0.978,
    z: 2.490,
  });
}

function createToyotaEmblem(texture) {
  return createGrilleDecal(texture, {
    name: 'Toyota_Grille_Emblem',
    width: 0.198,
    x: 0.0,
    y: 0.978,
    z: 2.512,
  });
}

function createV8Badge(texture) {
  // Passenger-side grille bar, matching the factory V8 emblem location.
  return createGrilleDecal(texture, {
    name: 'V8_Grille_Badge',
    width: 0.064,
    x: 0.342,
    y: 0.990,
    z: 2.512,
  });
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
    color: PAINT_BLACK.clone(),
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

const SHELL_Z_FRONT_BASE = -0.548;
const SHELL_Z_REAR_BASE = -2.484;
const SHELL_Y_BASE = 1.292;
const SHELL_Y_RAIL = 1.346;
const SHELL_Y_ROOF = 1.838;
const SHELL_Y_SHOULDER = 1.708;
const SHELL_TUMBLE = (17.4 * Math.PI) / 180;
const CAB_REAR_RAKE = 0.202;
const REAR_AERO_RAKE = 0.26;

function shellFrontZ(y) {
  return SHELL_Z_FRONT_BASE + CAB_REAR_RAKE * (y - SHELL_Y_BASE);
}

function shellRearZ(y) {
  return SHELL_Z_REAR_BASE + REAR_AERO_RAKE * (y - SHELL_Y_BASE);
}

function shellZAt(y, t) {
  return shellFrontZ(y) + t * (shellRearZ(y) - shellFrontZ(y));
}

function shellBaseHalfWidth(z) {
  return Math.max(0.78, bedOuterHalfWidth(z) + 0.028);
}

function shellHalfWidthAtY(z, y) {
  return shellBaseHalfWidth(z) - Math.tan(SHELL_TUMBLE) * Math.max(0, y - SHELL_Y_RAIL);
}

function camperShellPoint(u, z) {
  const yBase = SHELL_Y_BASE;
  const yRail = SHELL_Y_RAIL;
  const yRoof = SHELL_Y_ROOF;
  const yShoulder = SHELL_Y_SHOULDER;
  const hwBase = shellBaseHalfWidth(z);
  const hwShoulder = shellHalfWidthAtY(z, yShoulder);
  const hwRoof = shellHalfWidthAtY(z, yRoof);
  const keys = [
    [0, -hwBase, yBase],
    [0.08, -hwBase, yRail],
    [0.18, -hwShoulder, yShoulder],
    [0.26, -hwRoof, yRoof],
    [0.5, 0, yRoof],
    [0.74, hwRoof, yRoof],
    [0.82, hwShoulder, yShoulder],
    [0.92, hwBase, yRail],
    [1, hwBase, yBase],
  ];
  const t = Math.min(1, Math.max(0, u));
  for (let i = 0; i < keys.length - 1; i++) {
    const [u0, x0, y0] = keys[i];
    const [u1, x1, y1] = keys[i + 1];
    if (t <= u1) {
      const k = (t - u0) / (u1 - u0 || 1);
      return new THREE.Vector3(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, z);
    }
  }
  return new THREE.Vector3(hwBase, yBase, z);
}

function createCamperShellGeometry() {
  const nz = 36;
  const nu = 36;
  const positions = [];
  const indices = [];
  const grid = [];

  for (let i = 0; i <= nz; i++) {
    const t = i / nz;
    const zMid = shellZAt((SHELL_Y_BASE + SHELL_Y_ROOF) / 2, t);
    grid[i] = [];
    for (let j = 0; j <= nu; j++) {
      const p = camperShellPoint(j / nu, zMid);
      grid[i][j] = positions.length / 3;
      positions.push(p.x, p.y, shellZAt(p.y, t));
    }
  }

  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nu; j++) {
      const a = grid[i][j];
      const b = grid[i][j + 1];
      const c = grid[i + 1][j + 1];
      const d = grid[i + 1][j];
      indices.push(a, b, c, a, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createCamperShellCapGeometry(faceRear) {
  const nu = 36;
  const t = faceRear ? 1 : 0;
  const zMid = shellZAt((SHELL_Y_BASE + SHELL_Y_ROOF) / 2, t);
  const positions = [];
  const indices = [];
  const ring = [];
  for (let j = 0; j <= nu; j++) {
    const p = camperShellPoint(j / nu, zMid);
    ring.push(positions.length / 3);
    positions.push(p.x, p.y, shellZAt(p.y, t));
  }
  const centerY = (SHELL_Y_BASE + SHELL_Y_ROOF) / 2;
  const center = positions.length / 3;
  positions.push(0, centerY, shellZAt(centerY, t));
  for (let j = 0; j < nu; j++) {
    if (faceRear) indices.push(center, ring[j], ring[j + 1]);
    else indices.push(center, ring[j + 1], ring[j]);
  }
  if (faceRear) indices.push(center, ring[nu], ring[0]);
  else indices.push(center, ring[0], ring[nu]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createShellPaintMaterial() {
  const material = new THREE.MeshPhysicalMaterial({
    color: PAINT_BLACK.clone(),
    metalness: 0.22,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });
  applyPaintFinish(material);
  return material;
}

function createCamperGlassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0x0a0c10,
    metalness: 0.12,
    roughness: 0.08,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createCamperWindow(width, height) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), createCamperGlassMaterial());
  mesh.name = 'Camper_Shell_Glass';
  return mesh;
}

function roundedConvexPolygonGeometry(corners, radius, arcSegs = 6) {
  const n = corners.length;
  const outline = [];
  for (let i = 0; i < n; i++) {
    const prev = corners[(i - 1 + n) % n];
    const curr = corners[i];
    const next = corners[(i + 1) % n];
    const inDx = curr.x - prev.x;
    const inDy = curr.y - prev.y;
    const outDx = next.x - curr.x;
    const outDy = next.y - curr.y;
    const inLen = Math.hypot(inDx, inDy) || 1;
    const outLen = Math.hypot(outDx, outDy) || 1;
    const r = Math.min(radius, inLen * 0.42, outLen * 0.42);
    const idx = inDx / inLen;
    const idy = inDy / inLen;
    const odx = outDx / outLen;
    const ody = outDy / outLen;
    const inNx = -idy;
    const inNy = idx;
    const outNx = -ody;
    const outNy = odx;
    const start = { x: curr.x - idx * r, y: curr.y - idy * r };
    const end = { x: curr.x + odx * r, y: curr.y + ody * r };
    const a1x = curr.x + inNx * r;
    const a1y = curr.y + inNy * r;
    const a2x = curr.x + outNx * r;
    const a2y = curr.y + outNy * r;
    const det = idx * ody - idy * odx;
    let cx = (a1x + a2x) / 2;
    let cy = (a1y + a2y) / 2;
    if (Math.abs(det) > 1e-6) {
      const t = ((a2x - a1x) * ody - (a2y - a1y) * odx) / det;
      cx = a1x + idx * t;
      cy = a1y + idy * t;
    }
    const a0 = Math.atan2(start.y - cy, start.x - cx);
    const a1 = Math.atan2(end.y - cy, end.x - cx);
    let sweepCCW = a1 - a0;
    while (sweepCCW <= -Math.PI) sweepCCW += Math.PI * 2;
    while (sweepCCW > Math.PI) sweepCCW -= Math.PI * 2;
    const sweepCW = sweepCCW > 0 ? sweepCCW - Math.PI * 2 : sweepCCW + Math.PI * 2;
    const midDist = (sweep) => {
      const a = a0 + sweep / 2;
      return Math.hypot(cx + Math.cos(a) * r - curr.x, cy + Math.sin(a) * r - curr.y);
    };
    const sweep = midDist(sweepCCW) <= midDist(sweepCW) ? sweepCCW : sweepCW;
    outline.push(start);
    for (let s = 1; s < arcSegs; s++) {
      const a = a0 + sweep * (s / arcSegs);
      outline.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    outline.push(end);
  }

  const positions = [];
  const indices = [];
  let cx = 0;
  let cy = 0;
  for (const p of outline) {
    cx += p.x;
    cy += p.y;
  }
  cx /= outline.length;
  cy /= outline.length;
  positions.push(cx, cy, 0);
  for (const p of outline) positions.push(p.x, p.y, 0);
  for (let i = 0; i < outline.length; i++) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % outline.length);
    indices.push(0, a, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createCamperRearWindowGeometry(bottomWidth, height) {
  const inset = Math.tan(SHELL_TUMBLE) * height;
  const hb = bottomWidth / 2;
  const ht = Math.max(0.12, hb - inset);
  const hh = height / 2;
  return roundedConvexPolygonGeometry(
    [
      { x: -hb, y: -hh },
      { x: hb, y: -hh },
      { x: ht, y: hh },
      { x: -ht, y: hh },
    ],
    0.038
  );
}

function createCamperRearWindow(bottomWidth, height) {
  const mesh = new THREE.Mesh(
    createCamperRearWindowGeometry(bottomWidth, height),
    createCamperGlassMaterial()
  );
  mesh.name = 'Camper_Shell_Glass';
  return mesh;
}

function createCamperSideWindowGeometry(width, height, shear, side) {
  const hw = width / 2;
  const hh = height / 2;
  const topShift = (side < 0 ? 1 : -1) * shear;
  return roundedConvexPolygonGeometry(
    [
      { x: -hw - topShift, y: -hh },
      { x: hw - topShift, y: -hh },
      { x: hw + topShift, y: hh },
      { x: -hw + topShift, y: hh },
    ],
    0.046
  );
}

function createCamperSideWindow(width, height, shear, side) {
  const mesh = new THREE.Mesh(
    createCamperSideWindowGeometry(width, height, shear, side),
    createCamperGlassMaterial()
  );
  mesh.name = 'Camper_Shell_Glass';
  return mesh;
}

function placeShellSideWindow(mesh, side, z, y) {
  const x = shellHalfWidthAtY(z, y) + 0.01;
  mesh.position.set(side * x, y, z);
  const outward = new THREE.Vector3(side * Math.cos(SHELL_TUMBLE), Math.sin(SHELL_TUMBLE), 0).normalize();
  const up = new THREE.Vector3(-side * Math.sin(SHELL_TUMBLE), Math.cos(SHELL_TUMBLE), 0).normalize();
  const along = new THREE.Vector3(0, 0, side > 0 ? -1 : 1);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, up, outward));
}

function createCamperShell() {
  const group = new THREE.Group();
  group.name = 'Camper_Shell';
  group.visible = false;

  const paint = createShellPaintMaterial();
  const body = new THREE.Mesh(createCamperShellGeometry(), paint);
  body.name = 'Camper_Shell_Body';
  group.add(body);

  const front = new THREE.Mesh(createCamperShellCapGeometry(false), paint);
  front.name = 'Camper_Shell_Body';
  group.add(front);

  const rear = new THREE.Mesh(createCamperShellCapGeometry(true), paint);
  rear.name = 'Camper_Shell_Body';
  group.add(rear);

  const sideY = 1.545;
  const sideZ = shellZAt(sideY, 0.5);
  const sideShear = 0.028;
  const leftWindow = createCamperSideWindow(1.46, 0.292, sideShear, -1);
  const rightWindow = createCamperSideWindow(1.46, 0.292, sideShear, 1);
  placeShellSideWindow(leftWindow, -1, sideZ, sideY);
  placeShellSideWindow(rightWindow, 1, sideZ, sideY);
  group.add(leftWindow, rightWindow);

  const rearWindow = createCamperRearWindow(1.16, 0.24);
  const rearY = 1.545;
  rearWindow.position.set(0, rearY, shellRearZ(rearY) - 0.008);
  const rearNormal = new THREE.Vector3(0, REAR_AERO_RAKE, -1).normalize();
  const rearUp = new THREE.Vector3(0, 1, REAR_AERO_RAKE).normalize();
  const rearRight = new THREE.Vector3().crossVectors(rearUp, rearNormal).normalize();
  rearUp.crossVectors(rearNormal, rearRight).normalize();
  rearWindow.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rearRight, rearUp, rearNormal));
  group.add(rearWindow);
  return group;
}

function addCamperShell(scene) {
  scene.add(createCamperShell());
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
      if (isBodyPaintName(name)) {
        applyPaintFinish(mat);
      } else if (name.includes('roof_glass')) {
        applyRoofPaintFinish(mat);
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

function addFactoryGrilleBadges(scene, assetBase = '.', onReady) {
  const loader = new THREE.TextureLoader();
  let pending = 2;
  const done = () => {
    pending -= 1;
    if (pending <= 0 && onReady) onReady();
  };
  const loadDecal = (file, createMesh) => {
    loader.load(
      resolveAsset(assetBase, file),
      (texture) => {
        const mesh = createMesh(prepareDecalTexture(texture));
        mesh.visible = false;
        scene.add(mesh);
        done();
      },
      undefined,
      done
    );
  };
  loadDecal('toyota-grille-emblem.png', createToyotaEmblem);
  loadDecal('v8-grille-badge.png', createV8Badge);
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

function applyTundraConfig(scene, configId = DEFAULT_CONFIG_ID, options) {
  const setup = normalizeTruckSetup(configId, options);
  const config = resolveTundraConfig(setup.paintId);
  const opts = setup.options;
  const color = new THREE.Color(config.color);
  const metallic = Boolean(config.metallic);
  const showT3 = Boolean(opts.terminator);
  const showTonneau = opts.bed === 'tonneau';
  const showExhaust = showT3 || opts.trd;
  const showTrdDecals = opts.trd && !showT3;
  applyTrdDecalColor(scene, opts.trdColor);
  scene.traverse((obj) => {
    if (obj.name === 'T3_Bed_Decal' || obj.name === 'T3_Grille_Badge') {
      obj.visible = showT3;
      return;
    }
    if (obj.name === 'Toyota_Grille_Emblem') {
      obj.visible = !showT3;
      return;
    }
    if (obj.name === 'V8_Grille_Badge') {
      obj.visible = !showT3 && opts.v8;
      return;
    }
    if (obj.name === 'TRD_Bed_Decal') {
      obj.visible = showTrdDecals;
      return;
    }
    if (obj.name === 'TRD_Exhaust') {
      obj.visible = showExhaust;
      return;
    }
    if (obj.name === 'Camper_Shell') {
      obj.visible = opts.bed === 'bedCap';
    }
    if (obj.name === 'Tonneau_Cover') {
      obj.visible = showTonneau;
      if (obj.material) {
        applyPaintFinish(obj.material, color, metallic);
        obj.material.needsUpdate = true;
      }
      return;
    }
    if (obj.name === 'Camper_Shell_Body' && obj.material) {
      applyPaintFinish(obj.material, color, metallic);
      obj.material.envMapIntensity = 1;
      obj.material.needsUpdate = true;
      return;
    }
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (!mat) continue;
      const name = (mat.name || '').toLowerCase();
      if (isBodyPaintName(name)) {
        applyPaintFinish(mat, color, metallic);
        mat.needsUpdate = true;
      } else if (name.includes('roof_glass')) {
        applyRoofPaintFinish(mat, color, metallic);
        mat.needsUpdate = true;
      }
    }
  });
  return config;
}

function dressTundraScene(scene, assetBase = '.') {
  addTrdExhaustTips(scene);
  addTonneauCover(scene);
  addCamperShell(scene);
  return new Promise((resolve) => {
    let pending = 4;
    const done = () => {
      pending -= 1;
      if (pending <= 0) resolve();
    };
    addTrdBedDecals(scene, assetBase, done);
    addBedDecals(scene, assetBase, done);
    addGrilleBadge(scene, assetBase, done);
    addFactoryGrilleBadges(scene, assetBase, done);
  });
}

export {
  MODEL_URL,
  DRACO_DECODER_PATH,
  DEFAULT_CONFIG_ID,
  DEFAULT_TRUCK_OPTIONS,
  TUNDRA_CONFIGS,
  resolvePaintId,
  resolveTundraConfig,
  resolveTruckOptions,
  terminatorAllowed,
  normalizeTruckSetup,
  buildStudioEnvironment,
  prepareTundraModel,
  addTrdExhaustTips,
  addTonneauCover,
  addBedDecals,
  addGrilleBadge,
  addFactoryGrilleBadges,
  loadTundraModel,
  dressTundraScene,
  applyTundraConfig,
};
