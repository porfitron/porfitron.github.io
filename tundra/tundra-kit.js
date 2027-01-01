import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { DRACOLoader } from './vendor/loaders/DRACOLoader.js';

const MODEL_URL = './t3-tundra.glb';
const PRE_FACELIFT_MODEL_FILE = 'tundra-2002.glb';
const MODEL_FACELIFT = 'facelift';
const MODEL_PRE_FACELIFT = 'pre-facelift';
// Both models share the same cab and bed coordinates. Pinning the shorter
// pre-facelift body to the facelift's centering offset keeps every
// fixed-position accessory aligned.
const FACELIFT_CENTER_OFFSET_Z = -0.017611729348807392;
const PRE_FACELIFT_BUMPER_TRIM = 'Front_Bumper_Trim';
const PRE_FACELIFT_GRILLE_TILT = -0.2;
const PRE_FACELIFT_DECALS = {
  T3_Grille_Badge: { x: 0.27, y: 0.982, z: 2.505 },
  Ironman_Grille_Badge: { x: 0.27, y: 0.982, z: 2.511, yaw: 0.05 },
  Toyota_Grille_Emblem: { x: 0, y: 0.987, z: 2.513 },
  V8_Grille_Badge: { x: 0.32, y: 0.938, z: 2.501 },
};
const PRE_FACELIFT_FRONT_PLATE = { x: 0, y: 0.705, z: 2.634 };
const T800_MODEL_URL = './t800-endoskeleton.glb';
const T800_MODEL_NAME = 'T800_Endoskeleton';
const DRACO_DECODER_PATH = './vendor/draco/';
// Pickup-box inner floor sits near y=0.90; bed center is the midpoint of Pickup_Box.
const T800_BED_POSITION = { x: 0, y: 0.902, z: -1.509 };
const T800_BED_YAW = 30 * Math.PI / 180;

const HIDDEN_UNDERBODY = /^(Engine|Air_Cleaner|Washer_Bottle|Engine_Fuse|Anti_Lock|AC_Compressor|Power_Brake|Master_Cylinder|Engine_Brain|Engine_Part_Battery|Alternator|Engine_Frame|Transmission|Rear_Drive_Shaft|Rear_Axle|R_Front_Knee|R_Axle|L_Front_Knee|L_Axle|Exhaust_System|Carrier_Assembly|Transfer_Case|Radiator)/i;

const PAINT_BLACK = new THREE.Color(0x0b0c10);
const TINT_BLACK = new THREE.Color(0x040507);
const HEADLIGHT_RED = new THREE.Color(0xb1121c);
const FOG_LIGHT_YELLOW = new THREE.Color(0xffd84a);
const DRIVER_HEADLAMP_LENS = 'L_Headlamp_3';
const CLEAR_HEADLAMP_LENS = 'L_Headlamp001_3';
const FRONT_CORNER_LIGHTS = ['L_Headlamp_4', 'L_Headlamp001_4'];
const FRONT_FOG_LAMPS = ['L_Front_Lamp', 'R_Front_Lamp'];
const FRONT_FOG_LENS_MATS = new Set(['l_front_lamp_material.003', 'r_front_lamp_material.002']);
const INTERIOR_GREY = new THREE.Color(0x2b2d31);
const TITANIUM = new THREE.Color(0x8d9298);
const CHROME = new THREE.Color(0xc5c9ce);
const INTERIOR_TRIM = /interior_(second|third|fourth|fifth|sixth|ninth)/;
const DEFAULT_CONFIG_ID = 'black';
const TUNDRA_CONFIGS = {
  black: { id: 'black', label: 'Black', swatch: '#1A1B1F', color: 0x0b0c10 },
  white: { id: 'white', label: 'White', swatch: '#E8E4D9', color: 0xe8e4d9 },
  sand: { id: 'sand', label: 'Sand', swatch: '#C4A36A', color: 0xb08a4e, metallic: true },
  jade: { id: 'jade', label: 'Jade/Green', swatch: '#2A4A3A', color: 0x1f3a2c, metallic: true },
  salsa: { id: 'salsa', label: 'Salsa/Red', swatch: '#8E2430', color: 0x7a1f2b },
  grey: { id: 'grey', label: 'Grey', swatch: '#5C5852', color: 0x45423d, metallic: true },
  blue: { id: 'blue', label: 'Blue', swatch: '#1E326E', color: 0x152454, metallic: true },
  metallic: { id: 'metallic', label: 'Metallic', swatch: '#C3C6C2', color: 0xb0b3af, metallic: true },
};
const LEGACY_PAINT_IDS = { red: 'sand', terminator: 'black', 'terminator-jade': 'jade' };
const TERMINATOR_PAINTS = new Set(['black', 'jade']);
const BED_CHOICES = new Set(['open', 'tonneau', 'bedCap']);
const CUSTOM_PACKAGES = {
  overland: { id: 'overland', bed: 'bedCap', bedCapPaintId: 'black', matte: true, stance: true },
  heritage: { id: 'heritage', matte: true, tonneauPaintId: 'black', bedCapPaintId: 'white' },
  tundranator: { id: 'tundranator', paintId: 'black', bed: 'open', matte: true },
};
// On pre-facelift trucks the Tundranator option is the Trophy edition.
const TROPHY_PACKAGE = { id: 'trophy', paintId: 'white', bed: 'open' };
const LEGACY_CUSTOM_IDS = { freedom: 'heritage' };

const DEFAULT_TRUCK_OPTIONS = {
  bed: 'tonneau',
  tonneau: true,
  bedCap: false,
  trd: false,
  trdColor: 'black',
  v8: false,
  terminator: true,
  custom: null,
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

function terminatorAllowed(paintId, variant = MODEL_FACELIFT) {
  // The pre-facelift Ironman edition is available in every paint.
  if (variant === MODEL_PRE_FACELIFT) return true;
  return TERMINATOR_PAINTS.has(resolvePaintId(paintId));
}

function resolveCustomId(value) {
  if (LEGACY_CUSTOM_IDS[value]) return LEGACY_CUSTOM_IDS[value];
  return CUSTOM_PACKAGES[value] ? value : null;
}

function resolveCustomPackage(options, variant = MODEL_FACELIFT) {
  const id = resolveCustomId(options && options.custom);
  if (id === 'tundranator' && variant === MODEL_PRE_FACELIFT) return TROPHY_PACKAGE;
  return id ? CUSTOM_PACKAGES[id] : null;
}

function resolveBedChoice(options) {
  if (options && BED_CHOICES.has(options.bed)) return options.bed;
  if (options && options.bedCap === true) return 'bedCap';
  if (options && options.tonneau === false) return 'open';
  return DEFAULT_TRUCK_OPTIONS.bed;
}

function resolveTruckOptions(options, paintId, variant = MODEL_FACELIFT) {
  const src = options && typeof options === 'object' ? options : null;
  const rawPaint = paintId || null;
  const migratedTerminator = rawPaint === 'terminator' || rawPaint === 'terminator-jade';
  const firstVisit = !rawPaint && !src;
  let terminator;
  if (src && typeof src.terminator === 'boolean') terminator = src.terminator;
  else if (migratedTerminator || firstVisit) terminator = true;
  else terminator = false;
  const custom = resolveCustomId(src && src.custom);
  const customPaint = custom ? CUSTOM_PACKAGES[custom].paintId || null : null;
  if (terminator && !terminatorAllowed(rawPaint || DEFAULT_CONFIG_ID, variant) && !(customPaint && terminatorAllowed(customPaint, variant))) {
    terminator = false;
  }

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
    custom: resolveCustomId(src && src.custom),
  };
}

function normalizeTruckSetup(paintId, options, variant = MODEL_FACELIFT) {
  return {
    paintId: resolvePaintId(paintId),
    options: resolveTruckOptions(options, paintId, variant),
  };
}

function resolveEffectiveTruckSetup(paintId, options, variant = MODEL_FACELIFT) {
  const setup = normalizeTruckSetup(paintId, options, variant);
  const pack = resolveCustomPackage(setup.options, variant);
  if (!pack) {
    return {
      paintId: setup.paintId,
      options: setup.options,
      matte: false,
      bedCapPaintId: setup.paintId,
      tonneauPaintId: setup.paintId,
      custom: null,
      stance: false,
    };
  }
  const packPaint = pack.paintId || setup.paintId;
  const packBed = BED_CHOICES.has(pack.bed) ? pack.bed : setup.options.bed;
  const effectiveOptions = resolveTruckOptions({ ...setup.options, bed: packBed }, packPaint, variant);
  effectiveOptions.custom = setup.options.custom;
  return {
    paintId: packPaint,
    options: effectiveOptions,
    matte: Boolean(pack.matte),
    bedCapPaintId: pack.bedCapPaintId || packPaint,
    tonneauPaintId: pack.tonneauPaintId || packPaint,
    custom: pack.id,
    stance: Boolean(pack.stance),
  };
}

function applyPaintFinish(mat, color = PAINT_BLACK, metallic = false) {
  mat.color.copy(color);
  mat.metalness = metallic ? 0.62 : 0.22;
  mat.roughness = metallic ? 0.2 : 0.18;
  mat.envMapIntensity = 1;
  mat.transparent = false;
  mat.opacity = 1;
  mat.depthWrite = true;
  if ('transmission' in mat) mat.transmission = 0;
  if ('clearcoat' in mat) {
    mat.clearcoat = 1;
    mat.clearcoatRoughness = metallic ? 0.06 : 0.08;
  }
}

function applyMattePaintFinish(mat, color = PAINT_BLACK) {
  mat.color.copy(color);
  mat.metalness = 0.03;
  mat.roughness = 0.84;
  mat.envMapIntensity = 0.18;
  mat.transparent = false;
  mat.opacity = 1;
  mat.depthWrite = true;
  if ('transmission' in mat) mat.transmission = 0;
  if ('clearcoat' in mat) {
    mat.clearcoat = 0;
    mat.clearcoatRoughness = 1;
  }
}

function applyBodyPaintFinish(mat, color = PAINT_BLACK, metallic = false, matte = false) {
  if (matte) applyMattePaintFinish(mat, color);
  else applyPaintFinish(mat, color, metallic);
}

function applyRoofPaintFinish(mat, color = PAINT_BLACK, metallic = false, matte = false) {
  if (matte) {
    applyMattePaintFinish(mat, color);
    return;
  }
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

function applyChromeFinish(mat) {
  mat.color.copy(CHROME);
  mat.metalness = 1;
  mat.roughness = Math.min(mat.roughness ?? 0.2, 0.18);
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

const V8_BADGE_WIDTH = 0.0704;

function createV8Badge(texture) {
  // Passenger-side grille bar, matching the factory V8 emblem location.
  return createGrilleDecal(texture, {
    name: 'V8_Grille_Badge',
    width: V8_BADGE_WIDTH,
    x: 0.342,
    y: 0.990,
    z: 2.512,
  });
}

function createV8TailgateBadge(texture) {
  // Lower-right tailgate as viewed from behind, using the same V8 grille badge.
  const mesh = createGrilleDecal(texture, {
    name: 'V8_Tailgate_Badge',
    width: V8_BADGE_WIDTH,
    x: -0.608,
    y: 0.862,
    z: -2.4865,
  });
  mesh.rotation.y = Math.PI;
  return mesh;
}

const MILEAGE_CLUB_MILESTONES = [100000, 200000, 300000, 400000, 500000];
// Driver side is +X. Rear glass sits at the back of the cab, raked like the body.
const CAB_REAR_GLASS_RAKE = 0.20;
const CAB_REAR_GLASS_STICKER = {
  size: 0.092,
  x: 0.590,
  y: 1.456,
  z: -0.534,
  step: 0.104,
  rowRise: 0.100,
};
const SHELL_REAR_GLASS_STICKER = {
  size: 0.078,
  x: 0.500,
  y: 1.488,
  z: -2.448,
  step: 0.088,
  rowRise: 0.086,
};

function mileageClubStickerPlacement(layout, milestone, rake) {
  const index = MILEAGE_CLUB_MILESTONES.indexOf(milestone);
  // 100K–400K stay in the lower row. 500K sits above, between 100K and 200K.
  if (milestone === 500000) {
    const rise = layout.rowRise;
    return {
      size: layout.size,
      x: layout.x - layout.step / 2,
      y: layout.y + rise,
      z: layout.z + rake * rise,
    };
  }
  return {
    size: layout.size,
    x: layout.x - index * layout.step,
    y: layout.y,
    z: layout.z,
  };
}

function mileageClubCabStickerName(miles) {
  return `Mileage_Club_Cab_Sticker_${miles}`;
}

function mileageClubShellStickerName(miles) {
  return `Mileage_Club_Shell_Sticker_${miles}`;
}

function mileageClubMilestones(miles) {
  const value = Number(miles);
  if (!Number.isFinite(value)) return [];
  return MILEAGE_CLUB_MILESTONES.filter((milestone) => value >= milestone);
}

function hasMileageClubMiles(miles) {
  return mileageClubMilestones(miles).length > 0;
}

function createRearFacingDecal(texture, { name, size, x, y, z, rake }) {
  const geometry = new THREE.PlaneGeometry(size, size);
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
  mesh.position.set(x, y, z);
  const normal = new THREE.Vector3(0, rake, -1).normalize();
  const up = new THREE.Vector3(0, 1, rake).normalize();
  const right = new THREE.Vector3().crossVectors(up, normal).normalize();
  up.crossVectors(normal, right).normalize();
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
  mesh.visible = false;
  mesh.renderOrder = 2;
  return mesh;
}

function applyMileageClubStickers(scene, miles = scene && scene.userData && scene.userData.mileageClubMiles) {
  if (!scene) return;
  scene.userData.mileageClubMiles = miles;
  const earned = new Set(mileageClubMilestones(miles));
  const options = scene.userData.mileageClubOptions;
  const paintId = scene.userData.mileageClubPaintId;
  const setup = resolveEffectiveTruckSetup(
    paintId,
    options,
    scene.userData.tundraModel || MODEL_FACELIFT
  );
  const bedCap = setup.options.bed === 'bedCap';
  MILEAGE_CLUB_MILESTONES.forEach((milestone) => {
    const cab = scene.getObjectByName(mileageClubCabStickerName(milestone));
    const shell = scene.getObjectByName(mileageClubShellStickerName(milestone));
    const show = earned.has(milestone);
    if (cab) cab.visible = show && !bedCap;
    if (shell) shell.visible = show && bedCap;
  });
}

function addMileageClubStickers(scene, assetBase = '.', onReady) {
  const loader = new THREE.TextureLoader();
  const camper = scene.getObjectByName('Camper_Shell');
  let pending = MILEAGE_CLUB_MILESTONES.length;
  const done = () => {
    pending -= 1;
    if (pending > 0) return;
    applyMileageClubStickers(scene);
    if (onReady) onReady();
  };
  MILEAGE_CLUB_MILESTONES.forEach((milestone) => {
    loader.load(
      resolveAsset(assetBase, `mileage-club-${milestone / 1000}k.png`),
      (texture) => {
        const map = prepareDecalTexture(texture);
        const cab = createRearFacingDecal(map, {
          name: mileageClubCabStickerName(milestone),
          ...mileageClubStickerPlacement(CAB_REAR_GLASS_STICKER, milestone, CAB_REAR_GLASS_RAKE),
          rake: CAB_REAR_GLASS_RAKE,
        });
        scene.add(cab);
        const shell = createRearFacingDecal(map, {
          name: mileageClubShellStickerName(milestone),
          ...mileageClubStickerPlacement(SHELL_REAR_GLASS_STICKER, milestone, REAR_AERO_RAKE),
          rake: REAR_AERO_RAKE,
        });
        if (camper) camper.add(shell);
        else scene.add(shell);
        done();
      },
      undefined,
      done
    );
  });
}

const TOYOTA_TAILGATE_LETTERS = {
  name: 'Toyota_Tailgate_Letters',
  width: 1.08,
  height: 0.198,
  x: 0,
  y: 0.978,
  z: -2.4872,
};
const TOYOTA_TAILGATE_WHITE = [244, 245, 247];
const TOYOTA_TAILGATE_DARK = [18, 19, 22];
const LIGHT_TAILGATE_PAINTS = new Set(['white', 'metallic']);

function toyotaTailgateLetterRgb(paintId, options, showT3Look) {
  if (options && options.trd && !showT3Look) {
    return TRD_DECAL_COLORS[resolveTrdDecalColor(options.trdColor)].fill;
  }
  return LIGHT_TAILGATE_PAINTS.has(resolvePaintId(paintId)) ? TOYOTA_TAILGATE_DARK : TOYOTA_TAILGATE_WHITE;
}

function createToyotaTailgateTexture(rgb) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const drawLetters = (target, scale = 1) => {
    target.setTransform(scale, 0, 0, scale, 0, 0);
    target.clearRect(0, 0, canvas.width, canvas.height);
    target.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    target.textAlign = 'center';
    target.textBaseline = 'middle';
    target.font = '800 292px "Arial Black", "Helvetica Neue", Arial, sans-serif';
    const letters = 'TOYOTA';
    const spacing = 28;
    const widths = [...letters].map((letter) => target.measureText(letter).width);
    const total = widths.reduce((sum, width) => sum + width, 0) + spacing * (letters.length - 1);
    let x = (canvas.width / scale - total) / 2;
    const y = canvas.height / scale / 2 + 6;
    for (let i = 0; i < letters.length; i++) {
      target.fillText(letters[i], x + widths[i] / 2, y);
      x += widths[i] + spacing;
    }
    target.setTransform(1, 0, 0, 1, 0, 0);
  };

  const probe = document.createElement('canvas');
  probe.width = canvas.width;
  probe.height = canvas.height;
  const probeCtx = probe.getContext('2d');
  drawLetters(probeCtx);
  const pixels = probeCtx.getImageData(0, 0, probe.width, probe.height).data;
  let minX = probe.width;
  let minY = probe.height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < probe.height; y++) {
    for (let x = 0; x < probe.width; x++) {
      if (pixels[(y * probe.width + x) * 4 + 3] < 20) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  const glyphW = Math.max(1, maxX - minX + 1);
  const glyphH = Math.max(1, maxY - minY + 1);
  const scale = Math.min((canvas.width * 0.96) / glyphW, (canvas.height * 0.86) / glyphH);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  ctx.drawImage(probe, -((minX + maxX + 1) / 2), -((minY + maxY + 1) / 2));
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.userData.glyphWidth = (glyphW * scale) / canvas.width;
  texture.needsUpdate = true;
  return prepareDecalTexture(texture);
}

function createToyotaTailgateLetters(texture) {
  const geometry = new THREE.PlaneGeometry(TOYOTA_TAILGATE_LETTERS.width, TOYOTA_TAILGATE_LETTERS.height);
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    roughness: 0.62,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = TOYOTA_TAILGATE_LETTERS.name;
  mesh.position.set(TOYOTA_TAILGATE_LETTERS.x, TOYOTA_TAILGATE_LETTERS.y, TOYOTA_TAILGATE_LETTERS.z);
  mesh.rotation.y = Math.PI;
  return mesh;
}

function addToyotaTailgateLetters(scene) {
  if (scene.getObjectByName(TOYOTA_TAILGATE_LETTERS.name)) return;
  const rgb = TOYOTA_TAILGATE_WHITE;
  const texture = createToyotaTailgateTexture(rgb);
  scene.userData.toyotaTailgateTexture = texture;
  scene.userData.toyotaTailgateColor = rgb.join(',');
  scene.add(createToyotaTailgateLetters(texture));
}

function applyToyotaTailgateLetters(scene, paintId, options, showT3Look, visible, forcedRgb = null) {
  addToyotaTailgateLetters(scene);
  const mesh = scene.getObjectByName(TOYOTA_TAILGATE_LETTERS.name);
  if (!mesh || !mesh.material) return;
  mesh.visible = Boolean(visible);
  if (!mesh.visible) return;
  const rgb = forcedRgb || toyotaTailgateLetterRgb(paintId, options, showT3Look);
  const key = rgb.join(',');
  if (scene.userData.toyotaTailgateColor !== key) {
    const texture = createToyotaTailgateTexture(rgb);
    const previous = scene.userData.toyotaTailgateTexture;
    mesh.material.map = texture;
    mesh.material.needsUpdate = true;
    if (previous) previous.dispose();
    scene.userData.toyotaTailgateTexture = texture;
    scene.userData.toyotaTailgateColor = key;
  }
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

const BED_OUTER_HALF_WIDTH = 0.876;
const TONNEAU_HALF_FLAT = 0.825;

function bedOuterHalfWidth(_z) {
  return BED_OUTER_HALF_WIDTH;
}

function tonneauHalfFlat(_z) {
  return TONNEAU_HALF_FLAT;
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
const SHELL_SEAM_RADIUS = 0.038;
const SHELL_FILLET_SEGS = 7;
const SHELL_CORNER_SEGS = 7;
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

function filletOpenPolyline(points, radius, segs) {
  const corners = [];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const u1x = v1x / l1;
    const u1y = v1y / l1;
    const u2x = v2x / l2;
    const u2y = v2y / l2;
    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
    const angle = Math.acos(dot);
    if (angle < 0.04 || angle > Math.PI - 0.04) {
      corners.push(null);
      continue;
    }
    let r = radius;
    let dist = r / Math.tan(angle / 2);
    const maxDist = Math.min(l1, l2) * 0.9;
    if (dist > maxDist) {
      dist = maxDist;
      r = dist * Math.tan(angle / 2);
    }
    corners.push({ curr, u1x, u1y, u2x, u2y, angle, r, dist, l1, l2 });
  }

  for (let i = 0; i < corners.length - 1; i++) {
    const a = corners[i];
    const b = corners[i + 1];
    if (!a || !b) continue;
    const shared = a.l2;
    if (a.dist + b.dist <= shared * 0.96) continue;
    const scale = (shared * 0.96) / (a.dist + b.dist);
    a.dist *= scale;
    b.dist *= scale;
    a.r = a.dist * Math.tan(a.angle / 2);
    b.r = b.dist * Math.tan(b.angle / 2);
  }

  const out = [{ x: points[0].x, y: points[0].y }];
  for (let i = 0; i < corners.length; i++) {
    const corner = corners[i];
    const curr = points[i + 1];
    if (!corner) {
      out.push({ x: curr.x, y: curr.y });
      continue;
    }
    const { u1x, u1y, u2x, u2y, angle, r, dist } = corner;
    const start = { x: curr.x + u1x * dist, y: curr.y + u1y * dist };
    const end = { x: curr.x + u2x * dist, y: curr.y + u2y * dist };
    const bisx = u1x + u2x;
    const bisy = u1y + u2y;
    const bisLen = Math.hypot(bisx, bisy) || 1;
    const cx = curr.x + (bisx / bisLen) * (r / Math.sin(angle / 2));
    const cy = curr.y + (bisy / bisLen) * (r / Math.sin(angle / 2));
    const a0 = Math.atan2(start.y - cy, start.x - cx);
    const a1 = Math.atan2(end.y - cy, end.x - cx);
    let sweep = a1 - a0;
    while (sweep <= -Math.PI) sweep += Math.PI * 2;
    while (sweep > Math.PI) sweep -= Math.PI * 2;
    out.push(start);
    for (let s = 1; s < segs; s++) {
      const a = a0 + sweep * (s / segs);
      out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    out.push(end);
  }
  const last = points[points.length - 1];
  out.push({ x: last.x, y: last.y });
  return out;
}

function offsetOpenProfile(points, inset) {
  if (inset <= 0) return points.map((point) => ({ x: point.x, y: point.y }));
  const cy = (SHELL_Y_BASE + SHELL_Y_ROOF) / 2;
  return points.map((point, i) => {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    let nx = ty;
    let ny = -tx;
    if (nx * point.x + ny * (point.y - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    return { x: point.x - nx * inset, y: point.y - ny * inset };
  });
}

function camperShellProfile(inset = 0) {
  const hwBase = shellBaseHalfWidth(0);
  const hwRoof = shellHalfWidthAtY(0, SHELL_Y_ROOF);
  const sharp = [
    { x: -hwBase, y: SHELL_Y_BASE },
    { x: -hwBase, y: SHELL_Y_RAIL },
    { x: -hwRoof, y: SHELL_Y_ROOF },
    { x: hwRoof, y: SHELL_Y_ROOF },
    { x: hwBase, y: SHELL_Y_RAIL },
    { x: hwBase, y: SHELL_Y_BASE },
  ];
  const insetSharp = offsetOpenProfile(sharp, inset);
  const padded = [insetSharp[insetSharp.length - 1], ...insetSharp, insetSharp[0]];
  const roundedPadded = filletOpenPolyline(padded, SHELL_SEAM_RADIUS, SHELL_CORNER_SEGS);
  return roundedPadded.slice(1, -1);
}

function camperShellStationPoint(profilePoint, station) {
  const r = SHELL_SEAM_RADIUS;
  if (station.kind === 'mid') {
    const zFront = shellFrontZ(profilePoint.y) - r;
    const zRear = shellRearZ(profilePoint.y) + r;
    return {
      x: profilePoint.x,
      y: profilePoint.y,
      z: zFront + station.t * (zRear - zFront),
    };
  }
  const inset = r * Math.sin(station.a);
  const dist = r * Math.cos(station.a);
  const insetProfile = station.insetProfile;
  const point = insetProfile[station.index];
  const z = station.kind === 'front'
    ? shellFrontZ(point.y) - dist
    : shellRearZ(point.y) + dist;
  return { x: point.x, y: point.y, z };
}

function createCamperShellGeometry() {
  const fullProfile = camperShellProfile(0);
  const positions = [];
  const indices = [];
  const grid = [];
  const stations = [];
  const nFillet = SHELL_FILLET_SEGS;
  const nMid = 28;

  for (let k = 0; k <= nFillet; k++) {
    const a = (1 - k / nFillet) * Math.PI * 0.5;
    stations.push({
      kind: 'front',
      a,
      insetProfile: camperShellProfile(SHELL_SEAM_RADIUS * Math.sin(a)),
    });
  }
  for (let i = 1; i < nMid; i++) {
    stations.push({ kind: 'mid', t: i / nMid });
  }
  for (let k = 0; k <= nFillet; k++) {
    const a = (k / nFillet) * Math.PI * 0.5;
    stations.push({
      kind: 'rear',
      a,
      insetProfile: camperShellProfile(SHELL_SEAM_RADIUS * Math.sin(a)),
    });
  }

  for (let i = 0; i < stations.length; i++) {
    const station = stations[i];
    grid[i] = [];
    for (let j = 0; j < fullProfile.length; j++) {
      const source = station.kind === 'mid' ? fullProfile[j] : station.insetProfile[j];
      const p = camperShellStationPoint(source, { ...station, index: j });
      grid[i][j] = positions.length / 3;
      positions.push(p.x, p.y, p.z);
    }
  }

  const nu = fullProfile.length - 1;
  for (let i = 0; i < stations.length - 1; i++) {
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
  const profile = camperShellProfile(SHELL_SEAM_RADIUS);
  const positions = [];
  const indices = [];
  const ring = [];
  for (let j = 0; j < profile.length; j++) {
    const p = profile[j];
    ring.push(positions.length / 3);
    positions.push(p.x, p.y, faceRear ? shellRearZ(p.y) : shellFrontZ(p.y));
  }
  const centerY = (SHELL_Y_BASE + SHELL_Y_ROOF) / 2;
  const center = positions.length / 3;
  positions.push(0, centerY, faceRear ? shellRearZ(centerY) : shellFrontZ(centerY));
  const last = profile.length - 1;
  for (let j = 0; j < last; j++) {
    if (faceRear) indices.push(center, ring[j], ring[j + 1]);
    else indices.push(center, ring[j + 1], ring[j]);
  }
  if (faceRear) indices.push(center, ring[last], ring[0]);
  else indices.push(center, ring[0], ring[last]);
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

function tundraModelForYear(year) {
  const value = String(year ?? '').trim();
  return /^200[0-2]$/.test(value) ? MODEL_PRE_FACELIFT : MODEL_FACELIFT;
}

function isPreFacelift(scene) {
  return Boolean(scene && scene.userData && scene.userData.tundraModel === MODEL_PRE_FACELIFT);
}

// Map the pre-facelift front end onto the part names the configurator expects,
// and turn its chrome trim into paintable surfaces.
function adaptPreFaceliftModel(model) {
  const headlamp = model.getObjectByName('R_Headlamp');
  if (headlamp) {
    headlamp.traverse((obj) => {
      obj.name = obj.name.replace('R_Headlamp', 'L_Headlamp001');
    });
  }

  const bumper = model.getObjectByName('Front_Bumper');
  const bumperPaint = model.getObjectByName('Front_Bumper_1');
  const bumperTrim = model.getObjectByName('Front_Bumper_2');
  const grilleTrim = model.getObjectByName('Grille_1');
  const grilleBack = model.getObjectByName('Grille_2');
  const paintTemplate = bumperPaint && bumperPaint.material;
  const makePaintable = (mesh, name) => {
    if (!mesh || !paintTemplate) return;
    mesh.material = paintTemplate.clone();
    mesh.material.name = name;
  };

  if (grilleTrim && grilleBack) {
    makePaintable(grilleTrim, 'Grille_carpaint_prefacelift');
    grilleTrim.name = 'Grille_2';
    grilleBack.name = 'Grille_1';
  }
  if (bumper && bumperPaint && bumperTrim) {
    makePaintable(bumperTrim, 'Front_Bumper_carpaint_trim');
    bumper.name = 'Front_Bumper_Group';
    bumperPaint.name = 'Front_Bumper';
    bumperTrim.name = PRE_FACELIFT_BUMPER_TRIM;
    // The configurator supplies its own front plate.
    for (const child of [...bumper.children]) {
      if (/licplate/i.test((child.material && child.material.name) || '')) bumper.remove(child);
    }
  }
}

function prepareTundraModel(model, variant = MODEL_FACELIFT) {
  if (variant === MODEL_PRE_FACELIFT) adaptPreFaceliftModel(model);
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
        applyChromeFinish(mat);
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
  if (variant === MODEL_PRE_FACELIFT) model.position.z = FACELIFT_CENTER_OFFSET_Z;
  model.userData.tundraModel = variant;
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

function fitGrilleDecal(scene, mesh) {
  const fit = isPreFacelift(scene) && PRE_FACELIFT_DECALS[mesh.name];
  if (!fit) return mesh;
  mesh.position.set(fit.x, fit.y, fit.z);
  mesh.rotation.x = PRE_FACELIFT_GRILLE_TILT;
  if (fit.yaw) mesh.rotation.y = fit.yaw;
  return mesh;
}

// Inner opening of the pre-facelift grille frame, as [y, half width].
const IRONMAN_SCREEN_ROWS = [
  [0.886, 0.418],
  [0.894, 0.431],
  [0.910, 0.434],
  [0.940, 0.430],
  [0.980, 0.425],
  [1.020, 0.418],
  [1.050, 0.410],
  [1.072, 0.401],
  [1.082, 0.380],
];
const IRONMAN_SCREEN_CELL = 0.0135;

function createHoneycombTexture(width, height) {
  const scale = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2c2e32';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const radius = IRONMAN_SCREEN_CELL * scale;
  const stepX = radius * 1.5;
  const stepY = radius * Math.sqrt(3);
  const hex = (cx, cy, r) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i;
      ctx.lineTo(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
    }
    ctx.closePath();
    ctx.fill();
  };
  for (let col = -1; col * stepX < canvas.width + radius; col++) {
    for (let row = -1; row * stepY < canvas.height + stepY; row++) {
      const cx = col * stepX;
      const cy = row * stepY + (col % 2 ? stepY / 2 : 0);
      ctx.fillStyle = '#16171a';
      hex(cx, cy, radius * 0.88);
      ctx.fillStyle = '#000000';
      hex(cx, cy + radius * 0.06, radius * 0.76);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function addIronmanGrilleScreen(scene) {
  if (scene.getObjectByName('Ironman_Grille_Screen')) return;
  const rows = IRONMAN_SCREEN_ROWS;
  const cols = 32;
  const yMin = rows[0][0];
  const height = rows[rows.length - 1][0] - yMin;
  const width = 0.88;
  const positions = [];
  const uvs = [];
  const indices = [];
  rows.forEach(([y, half], r) => {
    for (let c = 0; c <= cols; c++) {
      const x = half * ((c / cols) * 2 - 1);
      // Follows the grille's rake and curve, just ahead of the slats.
      const z = 2.512 - 0.2 * (y - 0.97) - 0.1 * x * x;
      positions.push(x, y, z);
      uvs.push(x / width + 0.5, (y - yMin) / height);
      if (r > 0 && c > 0) {
        const i = r * (cols + 1) + c;
        indices.push(i - cols - 2, i - cols - 1, i, i - cols - 2, i, i - 1);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const texture = createHoneycombTexture(width, height);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    map: texture,
    bumpMap: texture,
    bumpScale: 1.5,
    roughness: 0.5,
    metalness: 0.35,
    side: THREE.DoubleSide,
  }));
  mesh.name = 'Ironman_Grille_Screen';
  mesh.visible = false;
  scene.add(mesh);
}

function addIronmanBedDecals(scene, assetBase = '.', onReady) {
  new THREE.TextureLoader().load(
    resolveAsset(assetBase, 'ironman-bed-decal.png'),
    (texture) => {
      const map = prepareDecalTexture(texture);
      [1, -1].forEach((side) => {
        const mesh = createBedsideDecal(side, map, {
          name: 'Ironman_Bed_Decal',
          height: 0.15,
          y: 1.09,
          z: -2.04,
        });
        mesh.visible = false;
        scene.add(mesh);
      });
      if (onReady) onReady();
    },
    undefined,
    () => {
      if (onReady) onReady();
    }
  );
}

function addIronmanGrilleBadge(scene, assetBase = '.', onReady) {
  new THREE.TextureLoader().load(
    resolveAsset(assetBase, 'trd-grille-badge.png'),
    (texture) => {
      const mesh = fitGrilleDecal(scene, createGrilleDecal(prepareDecalTexture(texture), {
        name: 'Ironman_Grille_Badge',
        width: 0.19,
        ...PRE_FACELIFT_DECALS.Ironman_Grille_Badge,
      }));
      mesh.visible = false;
      scene.add(mesh);
      if (onReady) onReady();
    },
    undefined,
    () => {
      if (onReady) onReady();
    }
  );
}

// White BFGoodrich sidewall lettering, painted into the tire material so it
// follows the tire when the Overland stance resizes it.
function addIronmanTireLetters(scene, assetBase = '.', onReady) {
  const finish = () => { if (onReady) onReady(); };
  const cache = overlandCache(scene);
  const tire = scene.getObjectByName('Tire');
  const stock = cache && cache.geometries.Tire;
  if (!stock || !tire.material || Array.isArray(tire.material)) {
    finish();
    return;
  }
  new THREE.TextureLoader().load(
    resolveAsset(assetBase, 'ironman-tire-letters.png'),
    (texture) => {
      texture.anisotropy = 8;
      const pos = stock.attributes.position;
      const coords = new Float32Array(pos.count * 3);
      const point = new THREE.Vector3();
      tire.updateMatrixWorld(true);
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i).applyMatrix4(tire.matrixWorld);
        const wheel = nearestWheel(cache.wheels, point);
        const side = wheel.center.x >= 0 ? 1 : -1;
        const span = wheel.radius * 2;
        // Text reads left to right from outside the truck on both sides.
        coords[i * 3] = 0.5 - (side * (point.z - wheel.center.z)) / span;
        coords[i * 3 + 1] = 0.5 + (point.y - wheel.center.y) / span;
        coords[i * 3 + 2] = side * (point.x - wheel.center.x);
      }
      const attribute = new THREE.BufferAttribute(coords, 3);
      stock.setAttribute('tireLetters', attribute);
      if (tire.geometry !== stock) tire.geometry.setAttribute('tireLetters', attribute.clone());

      const mat = tire.material;
      const strength = { value: 0 };
      scene.userData.ironmanTireLetters = strength;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTireLetters = { value: texture };
        shader.uniforms.uTireLettersOn = strength;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 tireLetters;\nvarying vec3 vTireLetters;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTireLetters = tireLetters;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uTireLetters;\nuniform float uTireLettersOn;\nvarying vec3 vTireLetters;')
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
float tireInk = texture2D(uTireLetters, vTireLetters.xy).r * uTireLettersOn * step(0.1, vTireLetters.z);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92), tireInk);`
          )
          .replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.3) * tireInk;'
          );
      };
      mat.customProgramCacheKey = () => 'ironman-tire-letters';
      mat.needsUpdate = true;
      finish();
    },
    undefined,
    finish
  );
}

function addGrilleBadge(scene, assetBase = '.', onReady) {
  new THREE.TextureLoader().load(
    resolveAsset(assetBase, 't3-grille-badge.png'),
    (texture) => {
      scene.add(fitGrilleDecal(scene, createGrilleBadge(prepareDecalTexture(texture))));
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
        const mesh = fitGrilleDecal(scene, createMesh(prepareDecalTexture(texture)));
        mesh.visible = false;
        scene.add(mesh);
        done();
      },
      undefined,
      done
    );
  };
  loadDecal('toyota-grille-emblem.png', createToyotaEmblem);
  loader.load(
    resolveAsset(assetBase, 'v8-grille-badge.png'),
    (texture) => {
      const map = prepareDecalTexture(texture);
      const grille = fitGrilleDecal(scene, createV8Badge(map));
      const tailgate = createV8TailgateBadge(map);
      grille.visible = false;
      tailgate.visible = false;
      scene.add(grille, tailgate);
      done();
    },
    undefined,
    done
  );
}

function loadTundraModel({ assetBase = '.', dracoPath = './vendor/draco/', variant = MODEL_FACELIFT } = {}) {
  return new Promise((resolve, reject) => {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoPath);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.load(
      resolveAsset(assetBase, variant === MODEL_PRE_FACELIFT ? PRE_FACELIFT_MODEL_FILE : 't3-tundra.glb'),
      (gltf) => {
        const model = gltf.scene;
        const size = prepareTundraModel(model, variant);
        resolve({ model, size, dracoLoader });
      },
      undefined,
      reject
    );
  });
}

function applyT800Chrome(figure) {
  figure.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    const chromed = materials.map((mat) => {
      const next = mat ? mat.clone() : new THREE.MeshStandardMaterial();
      applyChromeFinish(next);
      next.metalness = 0.94;
      next.roughness = 0.2;
      next.envMapIntensity = 1.2;
      next.needsUpdate = true;
      return next;
    });
    obj.material = Array.isArray(obj.material) ? chromed : chromed[0];
  });
}

function loadT800Endoskeleton({ assetBase = '.', dracoPath = './vendor/draco/' } = {}) {
  return new Promise((resolve, reject) => {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoPath);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.load(
      resolveAsset(assetBase, 't800-endoskeleton.glb'),
      (gltf) => {
        const figure = gltf.scene;
        figure.name = T800_MODEL_NAME;
        figure.position.set(T800_BED_POSITION.x, T800_BED_POSITION.y, T800_BED_POSITION.z);
        figure.rotation.y = T800_BED_YAW;
        figure.visible = false;
        applyT800Chrome(figure);
        resolve({ figure, dracoLoader });
      },
      undefined,
      reject
    );
  });
}

function applyT800Visibility(scene, visible) {
  const figure = scene.getObjectByName(T800_MODEL_NAME);
  if (figure) figure.visible = Boolean(visible);
}

const OVERLAND_RIM_SCALE = 1.08;
const OVERLAND_TIRE_WIDTH_SCALE = 1.28;
const OVERLAND_TIRE_RADIUS_SCALE = 1.16;
const OVERLAND_LIFT_RATIO = 0.068;
const OVERLAND_WHEEL_MESHES = ['Tire', 'Wheel_1', 'Wheel_2', 'Wheel_3'];
const OVERLAND_ACCESSORY_NAMES = new Set([
  'TRD_Exhaust',
  'Tonneau_Cover',
  'Camper_Shell',
  'Toyota_Grille_Emblem',
  'V8_Grille_Badge',
  'V8_Tailgate_Badge',
  'TRD_Bed_Decal',
  'T3_Bed_Decal',
  'T3_Grille_Badge',
  'Ironman_Grille_Badge',
  'Ironman_Grille_Screen',
  'Ironman_Bed_Decal',
  'Toyota_Tailgate_Letters',
  'Front_License_Plate',
  'Rear_License_Plate',
  'Windshield_Crack',
  'Mileage_Club_Cab_Sticker_100000',
  'Mileage_Club_Cab_Sticker_200000',
  'Mileage_Club_Cab_Sticker_300000',
  'Mileage_Club_Cab_Sticker_400000',
  'Mileage_Club_Cab_Sticker_500000',
]);

const WINDSHIELD_CRACK_NAME = 'Windshield_Crack';

const LICENSE_PLATE_KEY = 'tundra.identity.v1';
const LICENSE_PLATE_WIDTH = 0.286;
const LICENSE_PLATE_HEIGHT = 0.122;
const FRONT_LICENSE_PLATE = { x: 0, y: 0.745, z: 2.618 };
const REAR_LICENSE_PLATE = { x: 0, y: 0.700, z: -2.509 };

function normalizeLicensePlate(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 8);
}

function readSavedTruckYear() {
  try {
    const stored = JSON.parse(localStorage.getItem(LICENSE_PLATE_KEY) || 'null');
    return (stored && stored.year) || '';
  } catch (err) {
    return '';
  }
}

function readSavedLicensePlate() {
  try {
    const stored = JSON.parse(localStorage.getItem(LICENSE_PLATE_KEY) || 'null');
    return normalizeLicensePlate(stored && stored.plate);
  } catch (err) {
    return '';
  }
}

function createLicensePlateTexture(plate) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111214';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#E8C547';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const text = normalizeLicensePlate(plate);
  const plateFont = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
  let size = text.length > 7 ? 248 : text.length > 6 ? 272 : 296;
  ctx.font = `600 ${size}px ${plateFont}`;
  while (size > 140 && ctx.measureText(text).width > 920) {
    size -= 8;
    ctx.font = `600 ${size}px ${plateFont}`;
  }
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(1, 1.72);
  ctx.fillText(text, 0, 0);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function createLicensePlateMesh(name, placement, rear) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(placement.x, placement.y, placement.z);
  if (rear) group.rotation.y = Math.PI;

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(LICENSE_PLATE_WIDTH + 0.01, LICENSE_PLATE_HEIGHT + 0.01, 0.008),
    new THREE.MeshStandardMaterial({
      color: 0x1a1b1e,
      roughness: 0.55,
      metalness: 0.18,
    })
  );
  frame.position.z = -0.003;
  group.add(frame);

  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(LICENSE_PLATE_WIDTH, LICENSE_PLATE_HEIGHT),
    new THREE.MeshStandardMaterial({
      roughness: 0.42,
      metalness: 0.06,
    })
  );
  plate.name = `${name}_Face`;
  plate.position.z = 0.002;
  group.add(plate);
  group.visible = false;
  return group;
}

function ensureLicensePlates(scene) {
  if (!scene.getObjectByName('Front_License_Plate')) {
    scene.add(createLicensePlateMesh(
      'Front_License_Plate',
      isPreFacelift(scene) ? PRE_FACELIFT_FRONT_PLATE : FRONT_LICENSE_PLATE,
      false
    ));
  }
  if (!scene.getObjectByName('Rear_License_Plate')) {
    scene.add(createLicensePlateMesh('Rear_License_Plate', REAR_LICENSE_PLATE, true));
  }
  const cache = scene.userData.overlandStance;
  if (cache && cache.applied) {
    ['Front_License_Plate', 'Rear_License_Plate'].forEach((name) => {
      const obj = scene.getObjectByName(name);
      if (!obj || cache.positions.has(obj.uuid)) return;
      rememberLiftTarget(cache, obj);
      obj.position.y = cache.positions.get(obj.uuid) + cache.lift;
    });
  }
}

function applyLicensePlate(scene, plate) {
  if (!scene) return '';
  const text = normalizeLicensePlate(plate);
  syncTundraModelVariant(scene);
  ensureLicensePlates(scene);
  const previous = scene.userData.licensePlateTexture;
  const texture = text ? createLicensePlateTexture(text) : null;
  ['Front_License_Plate', 'Rear_License_Plate'].forEach((name) => {
    const group = scene.getObjectByName(name);
    if (!group) return;
    group.visible = Boolean(text);
    const face = group.getObjectByName(`${name}_Face`);
    if (face && face.material) {
      face.material.map = texture;
      face.material.needsUpdate = true;
    }
  });
  if (previous && previous !== texture) previous.dispose();
  scene.userData.licensePlateTexture = texture;
  scene.userData.licensePlate = text;
  return text;
}

function meshWorldPoint(mesh, x, y, z, target) {
  target.set(x, y, z);
  return mesh.localToWorld(target);
}

function collectWheelCenters(tire) {
  const clusters = {
    fl: { min: new THREE.Vector3(Infinity, Infinity, Infinity), max: new THREE.Vector3(-Infinity, -Infinity, -Infinity) },
    fr: { min: new THREE.Vector3(Infinity, Infinity, Infinity), max: new THREE.Vector3(-Infinity, -Infinity, -Infinity) },
    rl: { min: new THREE.Vector3(Infinity, Infinity, Infinity), max: new THREE.Vector3(-Infinity, -Infinity, -Infinity) },
    rr: { min: new THREE.Vector3(Infinity, Infinity, Infinity), max: new THREE.Vector3(-Infinity, -Infinity, -Infinity) },
  };
  const pos = tire.geometry.attributes.position;
  const point = new THREE.Vector3();
  tire.updateMatrixWorld(true);
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(tire, pos.getX(i), pos.getY(i), pos.getZ(i), point);
    const key = `${point.x >= 0 ? 'r' : 'l'}${point.z >= 0 ? 'f' : 'r'}`;
    const cluster = clusters[key === 'rf' ? 'fr' : key === 'rr' ? 'rr' : key === 'lf' ? 'fl' : 'rl'];
    cluster.min.min(point);
    cluster.max.max(point);
  }
  return Object.values(clusters).map((cluster) => ({
    center: cluster.min.clone().add(cluster.max).multiplyScalar(0.5),
    radius: (cluster.max.y - cluster.min.y) / 2,
    minY: cluster.min.y,
  }));
}

function nearestWheel(wheels, point) {
  let best = wheels[0];
  let bestDist = Infinity;
  for (const wheel of wheels) {
    const dx = point.x - wheel.center.x;
    const dz = point.z - wheel.center.z;
    const dist = dx * dx + dz * dz;
    if (dist < bestDist) {
      best = wheel;
      bestDist = dist;
    }
  }
  return best;
}

function nearestWheelIndex(wheels, point) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < wheels.length; i++) {
    const dx = point.x - wheels[i].center.x;
    const dz = point.z - wheels[i].center.z;
    const dist = dx * dx + dz * dz;
    if (dist < bestDist) {
      best = i;
      bestDist = dist;
    }
  }
  return best;
}

function scaledWheelGeometry(mesh, wheels, radialScale, widthScale) {
  const geometry = mesh.geometry.clone();
  const pos = geometry.attributes.position;
  const world = new THREE.Vector3();
  const local = new THREE.Vector3();
  mesh.updateMatrixWorld(true);
  const inverse = mesh.matrixWorld.clone().invert();
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(mesh, pos.getX(i), pos.getY(i), pos.getZ(i), world);
    const wheel = nearestWheel(wheels, world);
    world.sub(wheel.center);
    world.x *= widthScale;
    world.y *= radialScale;
    world.z *= radialScale;
    world.add(wheel.center);
    world.y += wheel.radius * (OVERLAND_TIRE_RADIUS_SCALE - 1);
    local.copy(world).applyMatrix4(inverse);
    pos.setXYZ(i, local.x, local.y, local.z);
  }
  pos.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function modelHeight(model) {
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
  return box.max.y - box.min.y;
}

function overlandCache(scene) {
  if (scene.userData.overlandStance) return scene.userData.overlandStance;
  const tire = scene.getObjectByName('Tire');
  if (!tire || !tire.parent) return null;
  const root = tire.parent;
  const geometries = {};
  for (const name of OVERLAND_WHEEL_MESHES) {
    const mesh = scene.getObjectByName(name);
    if (mesh && mesh.geometry) geometries[name] = mesh.geometry;
  }
  scene.userData.overlandStance = {
    root,
    wheels: collectWheelCenters(tire),
    lift: modelHeight(root) * OVERLAND_LIFT_RATIO,
    geometries,
    scaled: {},
    positions: new Map(),
    applied: false,
  };
  return scene.userData.overlandStance;
}

function rememberLiftTarget(cache, obj) {
  if (!cache.positions.has(obj.uuid)) cache.positions.set(obj.uuid, obj.position.y);
}

function restoreOverlandStance(scene, cache) {
  for (const name of OVERLAND_WHEEL_MESHES) {
    const mesh = scene.getObjectByName(name);
    if (mesh && cache.geometries[name]) mesh.geometry = cache.geometries[name];
    if (cache.scaled[name]) {
      cache.scaled[name].dispose();
      delete cache.scaled[name];
    }
  }
  const restoreY = (obj) => {
    if (cache.positions.has(obj.uuid)) obj.position.y = cache.positions.get(obj.uuid);
  };
  cache.root.children.forEach(restoreY);
  scene.children.forEach((obj) => {
    if (OVERLAND_ACCESSORY_NAMES.has(obj.name)) restoreY(obj);
  });
  cache.applied = false;
}

function applyOverlandStance(scene, enabled) {
  const cache = overlandCache(scene);
  if (!cache) return;
  restoreOverlandStance(scene, cache);
  if (!enabled) return;

  for (const name of OVERLAND_WHEEL_MESHES) {
    const mesh = scene.getObjectByName(name);
    if (!mesh || !cache.geometries[name]) continue;
    mesh.geometry = cache.geometries[name];
    const isTire = name === 'Tire';
    const scaled = scaledWheelGeometry(
      mesh,
      cache.wheels,
      isTire ? OVERLAND_TIRE_RADIUS_SCALE : OVERLAND_RIM_SCALE,
      isTire ? OVERLAND_TIRE_WIDTH_SCALE : OVERLAND_RIM_SCALE
    );
    cache.scaled[name] = scaled;
    mesh.geometry = scaled;
  }
  plantOverlandTires(scene, cache);
  flattenOverlandTireContacts(scene);

  const lift = (obj) => {
    rememberLiftTarget(cache, obj);
    obj.position.y = cache.positions.get(obj.uuid) + cache.lift;
  };
  cache.root.children.forEach((obj) => {
    if (obj.name === 'Wheel' || obj.name === 'Tire') return;
    lift(obj);
  });
  scene.children.forEach((obj) => {
    if (OVERLAND_ACCESSORY_NAMES.has(obj.name)) lift(obj);
  });
  cache.applied = true;
}

function meshMinY(mesh) {
  mesh.updateMatrixWorld(true);
  const pos = mesh.geometry.attributes.position;
  const point = new THREE.Vector3();
  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(mesh, pos.getX(i), pos.getY(i), pos.getZ(i), point);
    if (point.y < minY) minY = point.y;
  }
  return minY;
}

function shiftMeshWorldY(mesh, dy) {
  const pos = mesh.geometry.attributes.position;
  const world = new THREE.Vector3();
  const local = new THREE.Vector3();
  mesh.updateMatrixWorld(true);
  const inverse = mesh.matrixWorld.clone().invert();
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(mesh, pos.getX(i), pos.getY(i), pos.getZ(i), world);
    world.y += dy;
    local.copy(world).applyMatrix4(inverse);
    pos.setXYZ(i, local.x, local.y, local.z);
  }
  pos.needsUpdate = true;
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
}

function plantOverlandTires(scene, cache) {
  const tire = scene.getObjectByName('Tire');
  if (!tire) return;
  const stockMinY = Math.min(...cache.wheels.map((wheel) => wheel.minY));
  const dy = stockMinY - meshMinY(tire);
  if (Math.abs(dy) < 1e-5) return;
  for (const name of OVERLAND_WHEEL_MESHES) {
    const mesh = scene.getObjectByName(name);
    if (!mesh || !cache.scaled[name]) continue;
    shiftMeshWorldY(mesh, dy);
  }
}

function flattenOverlandTireContacts(scene) {
  const tire = scene.getObjectByName('Tire');
  if (!tire || !tire.geometry) return;
  const wheels = collectWheelCenters(tire);
  const pos = tire.geometry.attributes.position;
  const world = new THREE.Vector3();
  const local = new THREE.Vector3();
  tire.updateMatrixWorld(true);
  const inverse = tire.matrixWorld.clone().invert();
  const bins = 12;
  const points = [];
  const ranges = wheels.map(() => ({ minX: Infinity, maxX: -Infinity }));
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(tire, pos.getX(i), pos.getY(i), pos.getZ(i), world);
    const wheelIndex = nearestWheelIndex(wheels, world);
    points.push({ i, x: world.x, y: world.y, z: world.z, wheelIndex });
    ranges[wheelIndex].minX = Math.min(ranges[wheelIndex].minX, world.x);
    ranges[wheelIndex].maxX = Math.max(ranges[wheelIndex].maxX, world.x);
  }
  const sliceMin = wheels.map(() => new Array(bins).fill(Infinity));
  for (const point of points) {
    const range = ranges[point.wheelIndex];
    const t = (point.x - range.minX) / Math.max(1e-6, range.maxX - range.minX);
    point.bin = Math.min(bins - 1, Math.max(0, Math.floor(t * bins)));
    sliceMin[point.wheelIndex][point.bin] = Math.min(sliceMin[point.wheelIndex][point.bin], point.y);
  }
  for (const point of points) {
    const wheel = wheels[point.wheelIndex];
    const ground = wheel.minY;
    const axle = wheel.center.y;
    const sliceBottom = sliceMin[point.wheelIndex][point.bin];
    if (point.y >= axle || sliceBottom - ground < 1e-4) continue;
    const weight = Math.min(1, Math.max(0, (axle - point.y) / Math.max(1e-6, axle - sliceBottom)));
    const smooth = weight * weight * (3 - 2 * weight);
    world.set(point.x, point.y - (sliceBottom - ground) * smooth, point.z);
    local.copy(world).applyMatrix4(inverse);
    pos.setXYZ(point.i, local.x, local.y, local.z);
  }
  pos.needsUpdate = true;
  tire.geometry.computeBoundingBox();
  tire.geometry.computeBoundingSphere();
}

const FENDER_FLARE_MESHES = ['L_Fender', 'R_Fender', 'L_Quarter_Panel_1', 'R_Quarter_Panel_1'];
const OVERLAND_BLACK_BUMPERS = ['Front_Bumper', PRE_FACELIFT_BUMPER_TRIM, 'Rear_Bumper_1', 'Rear_Bumper_2'];
// The pre-facelift truck came with a chrome grille and lower bumper.
const BASE_CHROME_TRIM_MESHES = ['L_Door_Mirror_1', 'R_Door_Mirror_1', 'Rear_Bumper_3', PRE_FACELIFT_BUMPER_TRIM];
const FLARE_ANGLE_BINS = 48;

function meshWorldXYZ(mesh, x, y, z) {
  const e = mesh.matrixWorld.elements;
  return [
    e[0] * x + e[4] * y + e[8] * z + e[12],
    e[1] * x + e[5] * y + e[9] * z + e[13],
    e[2] * x + e[6] * y + e[10] * z + e[14],
  ];
}

function flareAngleBin(angle) {
  return Math.min(FLARE_ANGLE_BINS - 1, Math.max(0, Math.floor(((angle + Math.PI) / (Math.PI * 2)) * FLARE_ANGLE_BINS)));
}

function buildFlareSeam(faces, wheel) {
  const seam = new Array(FLARE_ANGLE_BINS).fill(null);
  const peakX = new Array(FLARE_ANGLE_BINS).fill(0);
  for (let bin = 0; bin < FLARE_ANGLE_BINS; bin++) {
    const start = -Math.PI + bin * ((Math.PI * 2) / FLARE_ANGLE_BINS);
    const end = start + (Math.PI * 2) / FLARE_ANGLE_BINS;
    const samples = faces.filter((face) => face.ang >= start && face.ang < end && face.r >= 0.4 && face.r <= 0.78 && face.absX > 0.8);
    if (samples.length < 4) continue;
    let peak = 0;
    let peakR = 0.5;
    for (let radius = 0.42; radius <= 0.62; radius += 0.015) {
      let maxAbsX = 0;
      for (const sample of samples) {
        if (sample.r >= radius && sample.r < radius + 0.03 && sample.absX > maxAbsX) maxAbsX = sample.absX;
      }
      if (maxAbsX > peak) {
        peak = maxAbsX;
        peakR = radius;
      }
    }
    peakX[bin] = peak;
    if (peak < 0.9) {
      seam[bin] = peakR + 0.07;
      continue;
    }
    let seamR = peakR + 0.11;
    for (let radius = peakR + 0.03; radius <= 0.74; radius += 0.015) {
      let maxAbsX = 0;
      let count = 0;
      for (const sample of samples) {
        if (sample.r >= radius && sample.r < radius + 0.03) {
          count += 1;
          if (sample.absX > maxAbsX) maxAbsX = sample.absX;
        }
      }
      if (count && peak - maxAbsX >= 0.014) {
        seamR = radius + 0.012;
        break;
      }
    }
    seam[bin] = seamR;
  }
  for (let bin = 0; bin < FLARE_ANGLE_BINS; bin++) {
    if (seam[bin] != null) continue;
    let prev = null;
    let next = null;
    for (let step = 1; step < FLARE_ANGLE_BINS; step++) {
      const value = seam[(bin - step + FLARE_ANGLE_BINS) % FLARE_ANGLE_BINS];
      if (value != null) {
        prev = value;
        break;
      }
    }
    for (let step = 1; step < FLARE_ANGLE_BINS; step++) {
      const value = seam[(bin + step) % FLARE_ANGLE_BINS];
      if (value != null) {
        next = value;
        break;
      }
    }
    seam[bin] = prev != null && next != null ? (prev + next) / 2 : prev ?? next ?? 0.58;
  }
  return {
    wheel,
    peakX,
    seam: seam.map((value, bin) => (seam[(bin - 1 + FLARE_ANGLE_BINS) % FLARE_ANGLE_BINS] + value + seam[(bin + 1) % FLARE_ANGLE_BINS]) / 3),
  };
}

function isFlareFace(face, seamInfo) {
  const bin = flareAngleBin(face.ang);
  const peak = seamInfo.peakX[bin] || 0.93;
  const onLip = face.absX >= Math.max(0.84, peak - 0.06) || (face.r <= seamInfo.wheel.radius + 0.11 && face.absX >= 0.78);
  return face.r <= seamInfo.seam[bin] && face.r >= seamInfo.wheel.radius - 0.02 && onLip && face.absX >= 0.78;
}

function copyGeometryAttribute(src, order) {
  const itemSize = src.itemSize;
  const array = new src.array.constructor(order.length * itemSize);
  for (let i = 0; i < order.length; i++) {
    const srcIndex = order[i];
    array[i * itemSize] = src.getX(srcIndex);
    if (itemSize > 1) array[i * itemSize + 1] = src.getY(srcIndex);
    if (itemSize > 2) array[i * itemSize + 2] = src.getZ(srcIndex);
    if (itemSize > 3) array[i * itemSize + 3] = src.getW(srcIndex);
  }
  return new THREE.BufferAttribute(array, itemSize, src.normalized);
}

function splitFenderFlareMesh(mesh, wheels) {
  if (!mesh || mesh.userData.flareSplit || !mesh.geometry) return;
  mesh.updateMatrixWorld(true);
  const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const position = source.attributes.position;
  const faces = [];
  for (let i = 0; i < position.count; i += 3) {
    const points = [0, 1, 2].map((offset) =>
      meshWorldXYZ(mesh, position.getX(i + offset), position.getY(i + offset), position.getZ(i + offset))
    );
    const centroid = [
      (points[0][0] + points[1][0] + points[2][0]) / 3,
      (points[0][1] + points[1][1] + points[2][1]) / 3,
      (points[0][2] + points[1][2] + points[2][2]) / 3,
    ];
    const wheel = nearestWheel(wheels, new THREE.Vector3(centroid[0], centroid[1], centroid[2]));
    faces.push({
      i,
      wheel,
      r: Math.hypot(centroid[1] - wheel.center.y, centroid[2] - wheel.center.z),
      ang: Math.atan2(centroid[1] - wheel.center.y, centroid[2] - wheel.center.z),
      absX: Math.abs(centroid[0]),
    });
  }
  source.computeBoundingBox();
  const meshCenter = source.boundingBox.getCenter(new THREE.Vector3());
  mesh.localToWorld(meshCenter);
  const seamInfo = buildFlareSeam(faces, nearestWheel(wheels, meshCenter));
  const body = [];
  const flare = [];
  for (const face of faces) {
    const target = isFlareFace(face, seamInfo) ? flare : body;
    target.push(face.i, face.i + 1, face.i + 2);
  }
  const order = body.concat(flare);
  const geometry = new THREE.BufferGeometry();
  for (const name of Object.keys(source.attributes)) {
    geometry.setAttribute(name, copyGeometryAttribute(source.attributes[name], order));
  }
  geometry.clearGroups();
  geometry.addGroup(0, body.length, 0);
  geometry.addGroup(body.length, flare.length, 1);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const bodyMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const flareMat = bodyMat.clone();
  flareMat.name = `${bodyMat.name || 'carpaint'}_flare`;
  mesh.geometry = geometry;
  mesh.material = [bodyMat, flareMat];
  mesh.userData.flareSplit = true;
}

function prepareFenderFlares(scene) {
  if (scene.userData.fenderFlaresReady) return;
  const tire = scene.getObjectByName('Tire');
  if (!tire) return;
  const wheels = collectWheelCenters(tire);
  for (const name of FENDER_FLARE_MESHES) {
    splitFenderFlareMesh(scene.getObjectByName(name), wheels);
  }
  scene.userData.fenderFlaresReady = true;
}

function grilleVertexKey(position, index) {
  return `${position.getX(index).toFixed(5)},${position.getY(index).toFixed(5)},${position.getZ(index).toFixed(5)}`;
}

function splitGrilleFrameAndLouvers(mesh) {
  if (!mesh || mesh.userData.grilleSplit || !mesh.geometry) return;
  const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const position = source.attributes.position;
  const triCount = position.count / 3;
  const parent = Array.from({ length: triCount }, (_, i) => i);
  const find = (value) => (parent[value] === value ? value : (parent[value] = find(parent[value])));
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent[b] = a;
  };
  const vertexFaces = new Map();
  for (let tri = 0; tri < triCount; tri++) {
    for (let offset = 0; offset < 3; offset++) {
      const key = grilleVertexKey(position, tri * 3 + offset);
      if (!vertexFaces.has(key)) vertexFaces.set(key, []);
      vertexFaces.get(key).push(tri);
    }
  }
  for (const faces of vertexFaces.values()) {
    for (let i = 1; i < faces.length; i++) union(faces[0], faces[i]);
  }
  const components = new Map();
  for (let tri = 0; tri < triCount; tri++) {
    const root = find(tri);
    if (!components.has(root)) components.set(root, []);
    components.get(root).push(tri);
  }
  const ranked = [...components.values()].sort((a, b) => b.length - a.length);
  if (ranked.length < 2) return;
  const frameTris = new Set(ranked[0]);
  const frame = [];
  const louvers = [];
  for (let tri = 0; tri < triCount; tri++) {
    const target = frameTris.has(tri) ? frame : louvers;
    target.push(tri * 3, tri * 3 + 1, tri * 3 + 2);
  }
  const order = frame.concat(louvers);
  const geometry = new THREE.BufferGeometry();
  for (const name of Object.keys(source.attributes)) {
    geometry.setAttribute(name, copyGeometryAttribute(source.attributes[name], order));
  }
  geometry.clearGroups();
  geometry.addGroup(0, frame.length, 0);
  geometry.addGroup(frame.length, louvers.length, 1);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const frameMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const louverMat = frameMat.clone();
  louverMat.name = `${frameMat.name || 'carpaint'}_louver`;
  mesh.geometry = geometry;
  mesh.material = [frameMat, louverMat];
  mesh.userData.grilleSplit = true;
}

function prepareGrilleSplit(scene) {
  if (scene.userData.grilleSplitReady) return;
  splitGrilleFrameAndLouvers(scene.getObjectByName('Grille_2'));
  scene.userData.grilleSplitReady = true;
}

function snapshotTrimMaterial(mat) {
  return {
    color: mat.color.clone(),
    metalness: mat.metalness,
    roughness: mat.roughness,
  };
}

function restoreTrimMaterial(mat, base) {
  mat.color.copy(base.color);
  mat.metalness = base.metalness;
  mat.roughness = base.roughness;
}

function applyBaseChromeTrim(scene, enabled, keepTrimChrome = enabled) {
  for (const name of BASE_CHROME_TRIM_MESHES) {
    const mesh = scene.getObjectByName(name);
    if (!mesh || !mesh.material) continue;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of materials) {
      if (!mat) continue;
      if (!mesh.userData.baseTrimReady) {
        mesh.userData.baseTrimReady = true;
        mesh.userData.baseTrimBase = snapshotTrimMaterial(mat);
      }
      if (keepTrimChrome) applyChromeFinish(mat);
      else if (name === 'Rear_Bumper_3' && mesh.userData.baseTrimBase) {
        restoreTrimMaterial(mat, mesh.userData.baseTrimBase);
      }
      mat.needsUpdate = true;
    }
  }
  const grille = scene.getObjectByName('Grille_2');
  if (enabled && grille && isPreFacelift(scene) && Array.isArray(grille.material)) {
    applyChromeFinish(grille.material[0]);
    grille.material[0].needsUpdate = true;
  }
  const louverMat = grille && Array.isArray(grille.material) ? grille.material[1] : null;
  if (louverMat) {
    if (enabled) applyChromeFinish(louverMat);
    louverMat.needsUpdate = true;
  }
}

function applyOverlandTrim(scene, enabled) {
  for (const name of OVERLAND_BLACK_BUMPERS) {
    const mesh = scene.getObjectByName(name);
    if (!mesh || !mesh.material) continue;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of materials) {
      if (!mat) continue;
      if (enabled) applyMattePaintFinish(mat, PAINT_BLACK);
      else if (name === 'Rear_Bumper_2') applyChromeFinish(mat);
      mat.needsUpdate = true;
    }
  }
}

function driverHeadlampLens(scene) {
  const mesh = scene.getObjectByName(DRIVER_HEADLAMP_LENS);
  if (!mesh || !mesh.material) return null;
  if (!mesh.userData.driverLensReady) {
    mesh.material = mesh.material.clone();
    mesh.userData.driverLensReady = true;
    mesh.userData.driverLensBase = {
      color: mesh.material.color.clone(),
      metalness: mesh.material.metalness,
      roughness: mesh.material.roughness,
      opacity: mesh.material.opacity,
      transparent: mesh.material.transparent,
      transmission: mesh.material.transmission,
    };
  }
  return mesh;
}

function applyDriverHeadlampTint(scene, enabled) {
  const mesh = driverHeadlampLens(scene);
  if (!mesh) return;
  const mat = mesh.material;
  const base = mesh.userData.driverLensBase;
  if (enabled) {
    mat.color.copy(HEADLIGHT_RED);
    mat.transparent = true;
    mat.opacity = 0.62;
    mat.metalness = 0.04;
    mat.roughness = 0.08;
    if ('transmission' in mat) mat.transmission = 0.18;
  } else {
    mat.color.copy(base.color);
    mat.metalness = base.metalness;
    mat.roughness = base.roughness;
    mat.opacity = base.opacity;
    mat.transparent = base.transparent;
    if ('transmission' in mat) mat.transmission = base.transmission;
  }
  mat.needsUpdate = true;
}

function snapshotLensMaterial(mat) {
  return {
    color: mat.color.clone(),
    metalness: mat.metalness,
    roughness: mat.roughness,
    opacity: mat.opacity,
    transparent: mat.transparent,
    transmission: mat.transmission,
  };
}

function restoreLensMaterial(mat, base) {
  mat.color.copy(base.color);
  mat.metalness = base.metalness;
  mat.roughness = base.roughness;
  mat.opacity = base.opacity;
  mat.transparent = base.transparent;
  if ('transmission' in mat) mat.transmission = base.transmission;
  mat.needsUpdate = true;
}

function prepareFrontCornerLights(scene) {
  for (const name of FRONT_CORNER_LIGHTS) {
    const mesh = scene.getObjectByName(name);
    if (!mesh || !mesh.material || mesh.userData.cornerLightReady) continue;
    mesh.material = mesh.material.clone();
    mesh.userData.cornerLightReady = true;
    mesh.userData.cornerLightBase = snapshotLensMaterial(mesh.material);
  }
}

function applyFrontCornerLights(scene, enabled) {
  prepareFrontCornerLights(scene);
  const clearMesh = scene.getObjectByName(CLEAR_HEADLAMP_LENS);
  const clearMat = clearMesh && (Array.isArray(clearMesh.material) ? clearMesh.material[0] : clearMesh.material);
  for (const name of FRONT_CORNER_LIGHTS) {
    const mesh = scene.getObjectByName(name);
    if (!mesh || !mesh.material || !mesh.userData.cornerLightBase) continue;
    const mat = mesh.material;
    if (enabled && clearMat) {
      mat.color.copy(clearMat.color);
      mat.metalness = clearMat.metalness;
      mat.roughness = clearMat.roughness;
      mat.opacity = clearMat.opacity;
      mat.transparent = clearMat.transparent;
      if ('transmission' in mat) mat.transmission = clearMat.transmission;
      mat.needsUpdate = true;
    } else {
      restoreLensMaterial(mat, mesh.userData.cornerLightBase);
    }
  }
}

function frontFogLensMeshes(scene) {
  const meshes = [];
  for (const name of FRONT_FOG_LAMPS) {
    const group = scene.getObjectByName(name);
    if (!group) continue;
    group.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const matName = ((mat && mat.name) || '').toLowerCase();
      if (FRONT_FOG_LENS_MATS.has(matName)) meshes.push(obj);
      else if (isPreFacelift(scene) && /front_lamp_(chrome|clearglass)/.test(matName)) meshes.push(obj);
    });
  }
  return meshes;
}

function prepareFrontFogLights(scene) {
  for (const mesh of frontFogLensMeshes(scene)) {
    if (mesh.userData.fogLightReady) continue;
    mesh.material = mesh.material.clone();
    mesh.userData.fogLightReady = true;
    mesh.userData.fogLightBase = snapshotLensMaterial(mesh.material);
  }
}

function applyFrontFogLights(scene, enabled) {
  prepareFrontFogLights(scene);
  for (const mesh of frontFogLensMeshes(scene)) {
    if (!mesh.material || !mesh.userData.fogLightBase) continue;
    const mat = mesh.material;
    if (enabled) {
      mat.color.copy(FOG_LIGHT_YELLOW);
      if (isPreFacelift(scene) && mat.transparent) mat.opacity = 0.7;
      mat.needsUpdate = true;
    } else {
      restoreLensMaterial(mat, mesh.userData.fogLightBase);
    }
  }
}

const HOOD_POD_NAMES = ['L_Hood_Pod', 'R_Hood_Pod'];
const HOOD_POD_SIZE = 0.072;
const HOOD_POD_DEPTH = 0.05;
const HOOD_POD_MOUNT_H = 0.01;
const HOOD_POD_X = 0.688;
const HOOD_POD_Z = 1.468;

function hoodTopY(hood, x, z) {
  hood.updateMatrixWorld(true);
  const pos = hood.geometry.attributes.position;
  const world = new THREE.Vector3();
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(hood, pos.getX(i), pos.getY(i), pos.getZ(i), world);
    if (Math.hypot(world.x - x, world.z - z) > 0.07) continue;
    if (world.y > maxY) maxY = world.y;
  }
  return Number.isFinite(maxY) ? maxY : 1.275;
}

function createHoodPodLight(name) {
  const group = new THREE.Group();
  group.name = name;
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c10,
    metalness: 0.22,
    roughness: 0.58,
  });
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(HOOD_POD_SIZE, HOOD_POD_SIZE, HOOD_POD_DEPTH),
    housingMat
  );
  housing.name = `${name}_Housing`;
  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(HOOD_POD_SIZE * 0.86, HOOD_POD_SIZE * 0.86, 0.008),
    housingMat
  );
  bezel.position.z = HOOD_POD_DEPTH / 2 + 0.002;
  const lens = new THREE.Mesh(
    new THREE.BoxGeometry(HOOD_POD_SIZE * 0.7, HOOD_POD_SIZE * 0.7, 0.01),
    new THREE.MeshPhysicalMaterial({
      color: FOG_LIGHT_YELLOW,
      emissive: FOG_LIGHT_YELLOW,
      emissiveIntensity: 0.42,
      metalness: 0.04,
      roughness: 0.16,
      clearcoat: 0.55,
      clearcoatRoughness: 0.12,
    })
  );
  lens.name = `${name}_Lens`;
  lens.position.z = HOOD_POD_DEPTH / 2 + 0.008;
  const mount = new THREE.Mesh(
    new THREE.BoxGeometry(HOOD_POD_SIZE * 0.42, HOOD_POD_MOUNT_H, HOOD_POD_DEPTH * 0.62),
    housingMat
  );
  mount.position.y = -(HOOD_POD_SIZE / 2 + HOOD_POD_MOUNT_H / 2);
  group.add(housing, bezel, lens, mount);
  group.visible = false;
  return group;
}

function addHoodPodLights(scene) {
  if (scene.getObjectByName('L_Hood_Pod')) return;
  const hood = scene.getObjectByName('Hood_1');
  const root = hood && hood.parent && hood.parent.parent;
  if (!hood || !root) return;
  root.updateMatrixWorld(true);
  for (const name of HOOD_POD_NAMES) {
    const pod = createHoodPodLight(name);
    const x = name.startsWith('L_') ? HOOD_POD_X : -HOOD_POD_X;
    const surfaceY = hoodTopY(hood, x, HOOD_POD_Z);
    const world = new THREE.Vector3(
      x,
      surfaceY + HOOD_POD_MOUNT_H + HOOD_POD_SIZE / 2,
      HOOD_POD_Z
    );
    root.worldToLocal(world);
    pod.position.copy(world);
    root.add(pod);
  }
}

function applyHoodPodLights(scene, enabled) {
  for (const name of HOOD_POD_NAMES) {
    const pod = scene.getObjectByName(name);
    if (pod) pod.visible = Boolean(enabled);
  }
}

function meshWorldBounds(mesh) {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position;
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const world = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(mesh, pos.getX(i), pos.getY(i), pos.getZ(i), world);
    min.min(world);
    max.max(world);
  }
  return { min, max };
}

function passengerBodyOuterPoint(meshes, y, z, yTol = 0.042, zTol = 0.055) {
  const world = new THREE.Vector3();
  let best = null;
  for (const mesh of meshes) {
    if (!mesh || !mesh.geometry || !mesh.geometry.attributes.position) continue;
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      meshWorldPoint(mesh, pos.getX(i), pos.getY(i), pos.getZ(i), world);
      if (world.x > -0.48) continue;
      if (Math.abs(world.y - y) > yTol || Math.abs(world.z - z) > zTol) continue;
      if (!best || world.x < best.x) best = world.clone();
    }
  }
  return best;
}

function passengerFenderTopY(fender, z, zTol = 0.05) {
  const world = new THREE.Vector3();
  fender.updateWorldMatrix(true, false);
  const pos = fender.geometry.attributes.position;
  let topY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(fender, pos.getX(i), pos.getY(i), pos.getZ(i), world);
    if (world.x > -0.48 || Math.abs(world.z - z) > zTol) continue;
    if (world.y > topY) topY = world.y;
  }
  return Number.isFinite(topY) ? topY : null;
}

function passengerFenderSidePoint(fender, z) {
  const topY = passengerFenderTopY(fender, z);
  if (topY == null) return null;
  const y = topY - 0.108;
  const hit = passengerBodyOuterPoint([fender], y, z, 0.05, 0.06);
  if (!hit) return null;
  return { x: hit.x, y, z };
}

function samplePassengerAPillar(meshes, y) {
  const world = new THREE.Vector3();
  const candidates = [];
  for (const mesh of meshes) {
    if (!mesh || !mesh.geometry || !mesh.geometry.attributes.position) continue;
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      meshWorldPoint(mesh, pos.getX(i), pos.getY(i), pos.getZ(i), world);
      if (world.x > -0.5 || Math.abs(world.y - y) > 0.028) continue;
      if (world.z < 0.68 || world.z > 1.32) continue;
      candidates.push(world.clone());
    }
  }
  if (!candidates.length) return null;
  let minX = Infinity;
  for (const point of candidates) minX = Math.min(minX, point.x);
  const outer = candidates.filter((point) => point.x <= minX + 0.038);
  outer.sort((a, b) => b.z - a.z);
  return outer[0];
}

function snorkelPathFrames(points) {
  const frames = [];
  const fallbackUp = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tangent = new THREE.Vector3().subVectors(next, prev);
    if (tangent.lengthSq() < 1e-8) tangent.set(0, 1, 0);
    tangent.normalize();
    const outboard = new THREE.Vector3(-1, 0, 0);
    outboard.addScaledVector(tangent, -outboard.dot(tangent));
    if (outboard.lengthSq() < 1e-6) outboard.crossVectors(tangent, fallbackUp);
    outboard.normalize();
    if (outboard.x > 0) outboard.negate();
    const side = new THREE.Vector3().crossVectors(tangent, outboard).normalize();
    if (side.y < 0) side.negate();
    outboard.crossVectors(side, tangent).normalize();
    if (outboard.x > 0) {
      outboard.negate();
      side.negate();
    }
    frames.push({ tangent, outboard, side });
  }
  return frames;
}

function snorkelProfile() {
  const profile = [[0, -0.5], [0, 0.5]];
  const steps = 16;
  for (let i = 1; i < steps; i++) {
    const angle = Math.PI * 0.5 - (i / steps) * Math.PI;
    profile.push([
      0.16 + 0.84 * (0.5 + 0.5 * Math.cos(angle)),
      0.5 * Math.sin(angle),
    ]);
  }
  return profile;
}

function smoothSnorkelAxis(points, key, passes = 2) {
  let current = points.map((point) => point.clone());
  for (let pass = 0; pass < passes; pass++) {
    const next = current.map((point) => point.clone());
    for (let i = 1; i < current.length - 1; i++) {
      next[i][key] = current[i - 1][key] * 0.25 + current[i][key] * 0.5 + current[i + 1][key] * 0.25;
    }
    current = next;
  }
  return current;
}

function densifySnorkelKeys(keys, spacing = 0.026) {
  const points = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const start = keys[i];
    const end = keys[i + 1];
    const steps = Math.max(1, Math.round(start.distanceTo(end) / spacing));
    for (let step = 0; step < steps; step++) {
      points.push(start.clone().lerp(end, step / steps));
    }
  }
  points.push(keys[keys.length - 1].clone());
  return points;
}

function createSnorkelSweep(points, width, thickness, material) {
  const profile = snorkelProfile();
  const frames = snorkelPathFrames(points);
  const ring = profile.length;
  const positions = [];
  const indices = [];
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const frame = frames[i];
    for (const [u, v] of profile) {
      positions.push(
        point.x + frame.outboard.x * (u * thickness) + frame.side.x * (v * width),
        point.y + frame.outboard.y * (u * thickness) + frame.side.y * (v * width),
        point.z + frame.outboard.z * (u * thickness) + frame.side.z * (v * width)
      );
    }
  }
  for (let i = 0; i < points.length - 1; i++) {
    for (let j = 0; j < ring; j++) {
      const a = i * ring + j;
      const b = i * ring + ((j + 1) % ring);
      const c = (i + 1) * ring + j;
      const d = (i + 1) * ring + ((j + 1) % ring);
      indices.push(a, c, b, b, c, d);
    }
  }
  const startCenter = positions.length / 3;
  positions.push(points[0].x, points[0].y, points[0].z);
  const endCenter = positions.length / 3;
  const last = points[points.length - 1];
  positions.push(last.x, last.y, last.z);
  const lastRing = (points.length - 1) * ring;
  for (let j = 0; j < ring; j++) {
    const next = (j + 1) % ring;
    indices.push(startCenter, next, j);
    indices.push(endCenter, lastRing + j, lastRing + next);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Passenger_Snorkel_Body';
  return mesh;
}

function createPassengerSnorkel(scene) {
  const headlamp = scene.getObjectByName('L_Headlamp001_1');
  const fender = scene.getObjectByName('R_Fender');
  const door = scene.getObjectByName('R_Front_Door_1');
  const doorSkin = scene.getObjectByName('R_Front_Door_3');
  const windshield = scene.getObjectByName('Windshield');
  if (!headlamp || !fender || !door || !windshield) return null;

  scene.updateMatrixWorld(true);
  const lamp = meshWorldBounds(headlamp);
  const glass = meshWorldBounds(windshield);
  const pillarMeshes = [door, doorSkin, windshield].filter(Boolean);
  const topY = glass.max.y - 0.008;
  const entryZ = lamp.min.z - 0.10;
  const entryHit = passengerFenderSidePoint(fender, entryZ)
    || passengerFenderSidePoint(fender, lamp.min.z - 0.04);
  if (!entryHit) return null;

  const flush = 0.005;
  const keys = [new THREE.Vector3(entryHit.x - flush, entryHit.y, entryZ)];
  for (const z of [1.86, 1.74, 1.62, 1.50, 1.40]) {
    const hit = passengerFenderSidePoint(fender, z);
    if (hit) keys.push(new THREE.Vector3(hit.x - flush, hit.y, z));
  }
  const riseY = Math.max(entryHit.y + 0.16, glass.min.y + 0.02);
  for (const y of [riseY, riseY + 0.12, riseY + 0.24, riseY + 0.36]) {
    if (y >= topY - 0.02) break;
    const hit = samplePassengerAPillar(pillarMeshes, y);
    if (hit) keys.push(new THREE.Vector3(hit.x - flush, y, hit.z));
  }
  const pillarTop = samplePassengerAPillar(pillarMeshes, topY) || samplePassengerAPillar(pillarMeshes, glass.max.y - 0.04);
  if (pillarTop) keys.push(new THREE.Vector3(pillarTop.x - flush, topY, pillarTop.z));
  if (keys.length < 5) return null;

  let path = densifySnorkelKeys(keys);
  path = smoothSnorkelAxis(path, 'x', 3);
  path = smoothSnorkelAxis(path, 'y', 2);
  path = smoothSnorkelAxis(path, 'z', 2);
  path[0].copy(keys[0]);
  path[path.length - 1].copy(keys[keys.length - 1]);
  const fenderY = entryHit.y;
  for (let i = 1; i < path.length - 1; i++) {
    if (path[i].z >= 1.44) path[i].y = THREE.MathUtils.lerp(path[i].y, fenderY, 0.8);
  }
  path = smoothSnorkelAxis(path, 'y', 1);
  path[0].copy(keys[0]);
  path[path.length - 1].copy(keys[keys.length - 1]);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x111214,
    metalness: 0.05,
    roughness: 0.88,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x050608,
    metalness: 0.04,
    roughness: 0.94,
  });
  const tube = createSnorkelSweep(path, 0.086, 0.03, bodyMat);

  const tip = path[path.length - 1];
  const head = new THREE.Group();
  head.name = 'Passenger_Snorkel_Head';
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.08, 0.094), bodyMat);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.016, 0.07), bodyMat);
  crown.position.set(0, 0.043, -0.006);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.086, 0.012), bodyMat);
  lip.position.z = 0.048;
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.054, 0.018), darkMat);
  mouth.position.z = 0.056;
  const slatA = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.006, 0.011), bodyMat);
  slatA.position.set(0, 0.013, 0.063);
  const slatB = slatA.clone();
  slatB.position.y = 0;
  const slatC = slatA.clone();
  slatC.position.y = -0.013;
  head.add(housing, crown, lip, mouth, slatA, slatB, slatC);
  head.position.set(tip.x - 0.02, topY + 0.004, tip.z + 0.03);
  head.rotation.y = -0.12;
  head.rotation.x = -0.03;

  const boot = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.084, 0.084), bodyMat);
  boot.name = 'Passenger_Snorkel_Boot';
  boot.position.set(entryHit.x - 0.002, entryHit.y - 0.004, entryZ);

  const group = new THREE.Group();
  group.name = 'Passenger_Snorkel';
  group.add(tube, head, boot);
  group.visible = false;
  return group;
}

function addPassengerSnorkel(scene) {
  if (scene.getObjectByName('Passenger_Snorkel')) return;
  const fender = scene.getObjectByName('R_Fender');
  const root = fender && fender.parent;
  const snorkel = createPassengerSnorkel(scene);
  if (!root || !snorkel) return;
  root.updateMatrixWorld(true);
  root.add(snorkel);
  root.updateMatrixWorld(true);
  snorkel.applyMatrix4(root.matrixWorld.clone().invert());
}

function applyPassengerSnorkel(scene, enabled) {
  const snorkel = scene.getObjectByName('Passenger_Snorkel');
  if (snorkel) snorkel.visible = Boolean(enabled);
}

function collectWindshieldPoints(mesh) {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position;
  const world = new THREE.Vector3();
  const points = [];
  for (let i = 0; i < pos.count; i++) {
    meshWorldPoint(mesh, pos.getX(i), pos.getY(i), pos.getZ(i), world);
    points.push(world.clone());
  }
  return points;
}

function nearestWindshieldOuterPoint(points, x, y) {
  let best = null;
  let bestScore = Infinity;
  for (const point of points) {
    const dx = point.x - x;
    const dy = point.y - y;
    const score = dx * dx + dy * dy - point.z * 0.00002;
    if (score < bestScore) {
      bestScore = score;
      best = point;
    }
  }
  return best;
}

function windshieldSurfacePoint(mesh, points, x, y) {
  const raycaster = new THREE.Raycaster();
  raycaster.set(new THREE.Vector3(x, y, 3.2), new THREE.Vector3(0, 0, -1));
  const hit = raycaster.intersectObject(mesh, false)[0];
  if (hit) return hit.point;
  return nearestWindshieldOuterPoint(points, x, y);
}

function crackNoise(i, seed) {
  const n = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

function buildWindshieldCrackPath(mesh, points, start, end, steps, seed, wobble) {
  const path = [];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const fade = Math.sin(t * Math.PI);
    const jitter = (crackNoise(i, seed) - 0.5) * wobble * fade;
    const hit = windshieldSurfacePoint(
      mesh,
      points,
      THREE.MathUtils.lerp(start.x, end.x, t) + nx * jitter,
      THREE.MathUtils.lerp(start.y, end.y, t) + ny * jitter
    );
    if (!hit) continue;
    path.push(new THREE.Vector3(hit.x, hit.y, hit.z + 0.0045));
  }
  return path;
}

function createWindshieldCrackMesh(path, radius, color, opacity) {
  if (path.length < 2) return null;
  const curve = new THREE.CatmullRomCurve3(path, false, 'catmullrom', 0.12);
  const geometry = new THREE.TubeGeometry(curve, Math.max(28, path.length * 3), radius, 5, false);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 5;
  return mesh;
}

function addWindshieldCrack(scene) {
  if (scene.getObjectByName(WINDSHIELD_CRACK_NAME)) return;
  const windshield = scene.getObjectByName('Windshield');
  if (!windshield || !windshield.geometry) return;
  const samples = collectWindshieldPoints(windshield);
  if (!samples.length) return;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of samples) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  // Passenger side is -X. Crack runs from glass center to the upper passenger corner.
  const start = { x: (minX + maxX) * 0.5, y: minY + (maxY - minY) * 0.52 };
  let corner = null;
  let cornerScore = -Infinity;
  for (const point of samples) {
    if (point.x > -0.35) continue;
    const score = point.y * 1.6 - point.x;
    if (score > cornerScore) {
      cornerScore = score;
      corner = point;
    }
  }
  const end = corner
    ? { x: corner.x + 0.012, y: corner.y - 0.004 }
    : { x: minX + 0.04, y: maxY - 0.008 };
  const group = new THREE.Group();
  group.name = WINDSHIELD_CRACK_NAME;
  group.visible = false;

  const mainPath = buildWindshieldCrackPath(windshield, samples, start, end, 36, 1.7, 0.011);
  const shade = createWindshieldCrackMesh(mainPath, 0.0036, 0x101614, 0.55);
  const crack = createWindshieldCrackMesh(mainPath, 0.00205, 0xf7fbfc, 1);
  if (shade) group.add(shade);
  if (crack) group.add(crack);

  const chips = [
    { x: start.x - 0.055, y: start.y + 0.022 },
    { x: start.x + 0.04, y: start.y - 0.03 },
  ];
  chips.forEach((chip, index) => {
    const chipPath = buildWindshieldCrackPath(windshield, samples, start, chip, 7, 2.4 + index, 0.005);
    const chipMesh = createWindshieldCrackMesh(chipPath, 0.0011, 0xe4ecef, 0.86);
    if (chipMesh) group.add(chipMesh);
  });

  scene.add(group);
}

function applyWindshieldCrackVisibility(scene, visible) {
  const crack = scene.getObjectByName(WINDSHIELD_CRACK_NAME);
  if (crack) crack.visible = Boolean(visible);
}

const HERITAGE_SEAM_MESHES = new Set([
  'Hood_1',
  'L_Fender',
  'R_Fender',
  'Grille_2',
  'L_Front_Door_1',
  'R_Front_Door_1',
  'L_Rear_Door_2',
  'R_Rear_Door_2',
  'L_Quarter_Panel_1',
  'R_Quarter_Panel_1',
  'Roof_1',
  'Pickup_Box_1',
  'Tailgate_1',
  'Front_Bumper',
  PRE_FACELIFT_BUMPER_TRIM,
  'Rear_Bumper_1',
]);
const HERITAGE_COVER_MESHES = new Set(['Tonneau_Cover', 'Camper_Shell_Body']);
const HERITAGE_SEAM_CELL = 0.03;
const HERITAGE_SEAM_MAX_DIST = 0.048;
const HERITAGE_SEAM_SEARCH = 2;

function collectHeritageSeamMeshes(scene) {
  const meshes = [];
  scene.traverse((obj) => {
    if (obj.isMesh && HERITAGE_SEAM_MESHES.has(obj.name) && obj.geometry && obj.geometry.attributes.position) {
      meshes.push(obj);
    }
  });
  return meshes;
}

function collectHeritageCoverMeshes(scene) {
  const meshes = [];
  scene.traverse((obj) => {
    if (obj.isMesh && HERITAGE_COVER_MESHES.has(obj.name) && obj.geometry && obj.geometry.attributes.position) {
      meshes.push(obj);
    }
  });
  return meshes;
}

function heritageSeamHashKey(ix, iy, iz) {
  return `${ix},${iy},${iz}`;
}

function bakeHeritageSeamDistances(scene) {
  const meshes = collectHeritageSeamMeshes(scene);
  scene.updateMatrixWorld(true);
  const hash = new Map();
  const world = new THREE.Vector3();
  meshes.forEach((mesh, meshIndex) => {
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const key = heritageSeamHashKey(
        Math.floor(world.x / HERITAGE_SEAM_CELL),
        Math.floor(world.y / HERITAGE_SEAM_CELL),
        Math.floor(world.z / HERITAGE_SEAM_CELL)
      );
      let bucket = hash.get(key);
      if (!bucket) {
        bucket = [];
        hash.set(key, bucket);
      }
      bucket.push(world.x, world.y, world.z, meshIndex);
    }
  });

  const maxDistSq = HERITAGE_SEAM_MAX_DIST * HERITAGE_SEAM_MAX_DIST;
  meshes.forEach((mesh, meshIndex) => {
    const position = mesh.geometry.attributes.position;
    const seamDist = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) {
      world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const ix = Math.floor(world.x / HERITAGE_SEAM_CELL);
      const iy = Math.floor(world.y / HERITAGE_SEAM_CELL);
      const iz = Math.floor(world.z / HERITAGE_SEAM_CELL);
      let best = maxDistSq;
      for (let dx = -HERITAGE_SEAM_SEARCH; dx <= HERITAGE_SEAM_SEARCH; dx++) {
        for (let dy = -HERITAGE_SEAM_SEARCH; dy <= HERITAGE_SEAM_SEARCH; dy++) {
          for (let dz = -HERITAGE_SEAM_SEARCH; dz <= HERITAGE_SEAM_SEARCH; dz++) {
            const bucket = hash.get(heritageSeamHashKey(ix + dx, iy + dy, iz + dz));
            if (!bucket) continue;
            for (let b = 0; b < bucket.length; b += 4) {
              if (bucket[b + 3] === meshIndex) continue;
              const ddx = bucket[b] - world.x;
              const ddy = bucket[b + 1] - world.y;
              const ddz = bucket[b + 2] - world.z;
              const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
              if (distSq < best) best = distSq;
            }
          }
        }
      }
      seamDist[i] = Math.sqrt(best);
    }
    mesh.geometry.setAttribute('seamDist', new THREE.BufferAttribute(seamDist, 1));
  });
}

function bakeHeritageCoverSeamDistances(scene) {
  const bodyMeshes = collectHeritageSeamMeshes(scene);
  const coverMeshes = collectHeritageCoverMeshes(scene);
  if (!coverMeshes.length) return;
  scene.updateMatrixWorld(true);
  const hash = new Map();
  const world = new THREE.Vector3();
  const sources = bodyMeshes.concat(coverMeshes);
  sources.forEach((mesh, meshIndex) => {
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const key = heritageSeamHashKey(
        Math.floor(world.x / HERITAGE_SEAM_CELL),
        Math.floor(world.y / HERITAGE_SEAM_CELL),
        Math.floor(world.z / HERITAGE_SEAM_CELL)
      );
      let bucket = hash.get(key);
      if (!bucket) {
        bucket = [];
        hash.set(key, bucket);
      }
      bucket.push(world.x, world.y, world.z, meshIndex);
    }
  });

  const maxDistSq = HERITAGE_SEAM_MAX_DIST * HERITAGE_SEAM_MAX_DIST;
  coverMeshes.forEach((mesh) => {
    const meshIndex = sources.indexOf(mesh);
    const position = mesh.geometry.attributes.position;
    const seamDist = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) {
      world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const ix = Math.floor(world.x / HERITAGE_SEAM_CELL);
      const iy = Math.floor(world.y / HERITAGE_SEAM_CELL);
      const iz = Math.floor(world.z / HERITAGE_SEAM_CELL);
      let best = maxDistSq;
      for (let dx = -HERITAGE_SEAM_SEARCH; dx <= HERITAGE_SEAM_SEARCH; dx++) {
        for (let dy = -HERITAGE_SEAM_SEARCH; dy <= HERITAGE_SEAM_SEARCH; dy++) {
          for (let dz = -HERITAGE_SEAM_SEARCH; dz <= HERITAGE_SEAM_SEARCH; dz++) {
            const bucket = hash.get(heritageSeamHashKey(ix + dx, iy + dy, iz + dz));
            if (!bucket) continue;
            for (let b = 0; b < bucket.length; b += 4) {
              if (bucket[b + 3] === meshIndex) continue;
              const ddx = bucket[b] - world.x;
              const ddy = bucket[b + 1] - world.y;
              const ddz = bucket[b + 2] - world.z;
              const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
              if (distSq < best) best = distSq;
            }
          }
        }
      }
      seamDist[i] = Math.sqrt(best);
    }
    mesh.geometry.setAttribute('seamDist', new THREE.BufferAttribute(seamDist, 1));
  });
}

function patchHeritageSeamMaterial(mat, cover = false) {
  if (!mat || mat.userData.heritageSeamPatched) return;
  mat.userData.heritageSeamPatched = true;
  mat.userData.heritageWear = { value: 0 };
  mat.userData.heritageCover = { value: cover ? 1 : 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeritageWear = mat.userData.heritageWear;
    shader.uniforms.uHeritageCover = mat.userData.heritageCover;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float seamDist;
varying float vSeamDist;
varying vec3 vWearWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vSeamDist = seamDist;
vWearWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uHeritageWear;
uniform float uHeritageCover;
varying float vSeamDist;
varying vec3 vWearWorldPos;
float heritageHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float heritageNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = heritageHash(i);
  float n100 = heritageHash(i + vec3(1.0, 0.0, 0.0));
  float n010 = heritageHash(i + vec3(0.0, 1.0, 0.0));
  float n110 = heritageHash(i + vec3(1.0, 1.0, 0.0));
  float n001 = heritageHash(i + vec3(0.0, 0.0, 1.0));
  float n101 = heritageHash(i + vec3(1.0, 0.0, 1.0));
  float n011 = heritageHash(i + vec3(0.0, 1.0, 1.0));
  float n111 = heritageHash(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}
float heritageFbm(vec3 p) {
  return heritageNoise(p) * 0.57 + heritageNoise(p * 2.13) * 0.29 + heritageNoise(p * 4.27) * 0.14;
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float heritageSeam = 0.0;
float heritageRust = 0.0;
float heritageWear = 0.0;
if (uHeritageWear > 0.001) {
  float blotch = heritageFbm(vWearWorldPos * 8.5);
  float speck = heritageFbm(vWearWorldPos * 36.0 + 7.3);
  float drip = heritageFbm(vec3(vWearWorldPos.x * 18.0, vWearWorldPos.y * 6.5, vWearWorldPos.z * 18.0));
  float low = smoothstep(1.42, 0.52, vWearWorldPos.y);
  float seamBand = 1.0 - smoothstep(0.002, 0.028, vSeamDist);
  float wearBand = 1.0 - smoothstep(0.004, 0.058, vSeamDist);
  float rustPatch = smoothstep(0.38, 0.70, blotch * 0.62 + speck * 0.38);
  float streak = smoothstep(0.36, 0.74, drip + low * 0.16);
  heritageSeam = seamBand * uHeritageWear;
  heritageRust = seamBand * rustPatch * (0.70 + 0.30 * streak) * (0.80 + 0.20 * low) * uHeritageWear;
  heritageWear = wearBand * (0.50 + 0.50 * blotch) * (1.0 - heritageRust * 0.30) * uHeritageWear;
  vec3 rustDark = vec3(0.17, 0.06, 0.03);
  vec3 rustMid = vec3(0.52, 0.23, 0.08);
  vec3 rustLite = vec3(0.68, 0.37, 0.16);
  vec3 rustColor = mix(rustDark, rustMid, blotch);
  rustColor = mix(rustColor, rustLite, speck * 0.5);
  vec3 wornPaint = mix(diffuseColor.rgb, vec3(0.26, 0.21, 0.16), 0.58);
  wornPaint *= 0.80 + blotch * 0.16;
  diffuseColor.rgb = mix(diffuseColor.rgb, wornPaint, clamp(heritageWear, 0.0, 0.92));
  diffuseColor.rgb = mix(diffuseColor.rgb, rustColor, clamp(heritageRust * 1.08, 0.0, 0.96));
  diffuseColor.rgb *= 1.0 - heritageSeam * 0.22;
  if (uHeritageCover > 0.001) {
    float coverBlotch = heritageFbm(vWearWorldPos * 5.4 + 2.1);
    float coverSpeck = heritageFbm(vWearWorldPos * 22.0 + 11.7);
    float coverDust = heritageFbm(vec3(vWearWorldPos.x * 9.0, vWearWorldPos.y * 3.2, vWearWorldPos.z * 9.0));
    float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    float lightCover = smoothstep(0.18, 0.62, luma);
    vec3 fadedDark = diffuseColor.rgb * 0.78 + vec3(0.035, 0.032, 0.028);
    vec3 fadedLight = vec3(0.70, 0.66, 0.56);
    vec3 faded = mix(fadedDark, fadedLight, lightCover);
    float chalk = smoothstep(0.42, 0.78, coverBlotch * 0.55 + coverSpeck * 0.45);
    float grime = smoothstep(0.50, 0.82, coverDust);
    float coverAmount = mix(0.10 + 0.18 * chalk + 0.12 * grime, 0.22 + 0.38 * chalk + 0.22 * grime, lightCover) * uHeritageCover * uHeritageWear;
    float coverMax = mix(0.34, 0.72, lightCover);
    diffuseColor.rgb = mix(diffuseColor.rgb, faded, clamp(coverAmount, 0.0, coverMax));
    heritageWear = max(heritageWear, coverAmount);
  }
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.94, max(heritageWear, heritageRust));
roughnessFactor = mix(roughnessFactor, 0.9, heritageSeam * 0.35);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.06, heritageRust);
metalnessFactor = mix(metalnessFactor, 0.04, heritageWear * 0.7);`
      );
  };
  mat.customProgramCacheKey = () => 'heritage-seam-wear';
  mat.needsUpdate = true;
}

function prepareHeritageSeamWear(scene) {
  if (!scene.userData.heritageSeamReady) {
    bakeHeritageSeamDistances(scene);
    for (const mesh of collectHeritageSeamMeshes(scene)) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of materials) patchHeritageSeamMaterial(mat);
    }
    scene.userData.heritageSeamReady = true;
  }
  if (scene.userData.heritageCoverReady) return;
  const covers = collectHeritageCoverMeshes(scene);
  if (!covers.length) return;
  bakeHeritageCoverSeamDistances(scene);
  for (const mesh of covers) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of materials) patchHeritageSeamMaterial(mat, true);
  }
  scene.userData.heritageCoverReady = true;
}

function applyHeritageSeamWear(scene, enabled) {
  prepareHeritageSeamWear(scene);
  const value = enabled ? 1 : 0;
  for (const mesh of collectHeritageSeamMeshes(scene).concat(collectHeritageCoverMeshes(scene))) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of materials) {
      if (mat && mat.userData.heritageWear) mat.userData.heritageWear.value = value;
    }
  }
}

// Trophy livery, painted into the body material so it follows every panel.
// Stripe edges are z positions at midY; the stripes lean rearward as they rise.
const TROPHY_LIVERY = {
  midY: 0.88,
  slope: 0.62,
  yellowEdge: -0.4,
  orangeEdge: -0.72,
  redEdge: -1.08,
  pinstripe: 0.005,
  beltline: 1.29,
  yellow: 0xf5a800,
  orange: 0xe83c00,
  red: 0xc00610,
  letters: { z: 0.68, y: 0.95, width: 0.7 },
  // Hood bars run from front to back, each given as [front z, rear z].
  hood: {
    halfWidth: 0.45,
    cornerRadius: 0.06,
    yellow: [2.39, 2.28],
    orange: [2.25, 2.06],
    red: [2.03, 1.55],
  },
};
const TROPHY_CAB_MESHES = ['L_Front_Door_1', 'R_Front_Door_1', 'L_Rear_Door_2', 'R_Rear_Door_2', 'Tundra_Interior_2'];
const TROPHY_BEDSIDE_MESHES = ['L_Quarter_Panel_1', 'R_Quarter_Panel_1'];
// The inside of the bed and the tailgate are solid red.
const TROPHY_BED_MESHES = [
  'L_Taillight_1',
  'R_Taillight_1',
  'Pickup_Box_1',
  'Tailgate_1',
  'Rear_Bumper_1',
];

function glslColor(color) {
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

function trophyHoodGlsl() {
  const L = TROPHY_LIVERY;
  const H = L.hood;
  const f = (value) => value.toFixed(4);
  const bar = (name, radius = 0) => {
    const [front, rear] = H[name];
    return `  trophyBar = trophyBehind(trophyBarDist(vTrophyPos.xz, ${f((front + rear) / 2)}, ${f((front - rear) / 2)}, ${f(radius)}), 0.0, trophyAA);
  livery = mix(livery, ${glslColor(L[name])}, trophyBar);
  trophyCover = max(trophyCover, trophyBar);`;
  };
  return `#include <color_fragment>
float trophyAA = max(length(fwidth(vTrophyPos.xz)) * 0.6, 0.0005);
float trophyCover = 0.0;
vec3 trophyGlow = vec3(0.0);
if (uTrophyOn > 0.5) {
  vec3 livery = vec3(0.0);
  float trophyBar;
${bar('yellow', H.cornerRadius)}
${bar('orange')}
${bar('red')}
  // The hood faces the overhead lights, so the bars are toned down to match the sides.
  diffuseColor.rgb = mix(diffuseColor.rgb, livery * 0.5, trophyCover);
  trophyGlow = livery * trophyCover * 0.28;
}`;
}

function patchTrophyLiveryMaterial(mat, uniforms, lettersSize, part) {
  if (!mat || mat.userData.trophyLiveryPatched) return;
  mat.userData.trophyLiveryPatched = true;
  const L = TROPHY_LIVERY;
  const f = (value) => value.toFixed(4);
  const ink = new THREE.Color().setRGB(...TOYOTA_TAILGATE_DARK.map((v) => v / 255), THREE.SRGBColorSpace);
  const previousCompile = mat.onBeforeCompile;
  const previousKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTrophyPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrophyPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTrophyOn;
uniform sampler2D uTrophyLetters;
varying vec3 vTrophyPos;
float trophyBehind(float s, float edge, float aa) {
  return 1.0 - smoothstep(edge - aa, edge + aa, s);
}
float trophyPinstripe(float s, float edge, float aa) {
  return 1.0 - smoothstep(${f(L.pinstripe)} - aa, ${f(L.pinstripe)} + aa, abs(s - edge));
}
// Signed distance to a hood bar; only its front corners are rounded.
float trophyBarDist(vec2 p, float centerZ, float halfLength, float radius) {
  vec2 q = vec2(abs(p.x), p.y - centerZ);
  float r = q.y > 0.0 ? radius : 0.0;
  vec2 d = abs(q) - vec2(${f(L.hood.halfWidth)}, halfLength) + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}`
      )
      .replace(
        '#include <color_fragment>',
        part === 'hood' ? trophyHoodGlsl() : `#include <color_fragment>
float trophyS = ${part === 'bed' ? '-10.0' : `vTrophyPos.z + ${f(L.slope)} * (vTrophyPos.y - ${f(L.midY)})`};
float trophyAA = max(fwidth(trophyS) * 0.75, 0.0005);
// Lettering reads left to right from outside the truck on both sides.
float trophySide = vTrophyPos.x >= 0.0 ? 1.0 : -1.0;
vec2 trophyUv = vec2(
  0.5 - trophySide * (vTrophyPos.z - ${f(L.letters.z)}) / ${f(lettersSize.x)},
  0.5 + (vTrophyPos.y - ${f(L.letters.y)}) / ${f(lettersSize.y)}
);
float trophyInk = texture2D(uTrophyLetters, trophyUv).a;
float trophyCover = 0.0;
if (uTrophyOn > 0.5) {
  vec3 base = diffuseColor.rgb;
  trophyCover = trophyBehind(trophyS, ${f(L.yellowEdge)}, trophyAA);
  vec3 livery = ${glslColor(L.yellow)};
  livery = mix(livery, ${glslColor(L.orange)}, trophyBehind(trophyS, ${f(L.orangeEdge)}, trophyAA));
  livery = mix(livery, ${glslColor(L.red)}, trophyBehind(trophyS, ${f(L.redEdge)}, trophyAA));
  float pin = max(trophyPinstripe(trophyS, ${f(L.orangeEdge)}, trophyAA), trophyPinstripe(trophyS, ${f(L.redEdge)}, trophyAA));
  trophyCover *= 1.0 - pin;
  ${part !== 'cab' ? '' : `// On the cab the stripes stop at the window line and stay off the back wall.
  trophyCover *= 1.0 - smoothstep(${f(L.beltline - 0.004)}, ${f(L.beltline + 0.004)}, vTrophyPos.y);
  trophyCover *= max(step(0.76, abs(vTrophyPos.x)), step(vTrophyPos.z, -1.0));`}
  float onDoor = step(0.82, abs(vTrophyPos.x)) * step(abs(trophyUv.x - 0.5), 0.5) * step(abs(trophyUv.y - 0.5), 0.5);
  diffuseColor.rgb = mix(mix(base, livery, trophyCover), ${glslColor(ink)}, trophyInk * onDoor);
}`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor *= 1.0 - trophyCover;`
      );
    if (part === 'hood') {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += trophyGlow;'
        )
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
material.specularColor *= 1.0 - 0.9 * trophyCover;
material.specularF90 *= 1.0 - 0.9 * trophyCover;
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - 0.9 * trophyCover;
#endif`
        );
    }
  };
  mat.customProgramCacheKey = () => `${previousKey}|trophy-livery-${part}`;
  mat.needsUpdate = true;
}

function applyTrophyLivery(scene, enabled) {
  let uniforms = scene.userData.trophyLivery;
  if (!uniforms) {
    if (!enabled) return;
    // The livery chains onto the Heritage shader, so that patch goes first.
    prepareHeritageSeamWear(scene);
    const letters = createToyotaTailgateTexture(TOYOTA_TAILGATE_DARK);
    const width = TROPHY_LIVERY.letters.width / letters.userData.glyphWidth;
    const size = new THREE.Vector2(width, width * (letters.image.height / letters.image.width));
    uniforms = { uTrophyOn: { value: 0 }, uTrophyLetters: { value: letters } };
    const parts = { cab: TROPHY_CAB_MESHES, bedside: TROPHY_BEDSIDE_MESHES, bed: TROPHY_BED_MESHES, hood: ['Hood_1'] };
    for (const [part, names] of Object.entries(parts)) {
      for (const name of names) {
        const mesh = scene.getObjectByName(name);
        if (!mesh || !mesh.material) continue;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of materials) patchTrophyLiveryMaterial(mat, uniforms, size, part);
      }
    }
    scene.userData.trophyLivery = uniforms;
  }
  uniforms.uTrophyOn.value = enabled ? 1 : 0;
}

function syncTundraModelVariant(scene) {
  const model = scene.children.find((child) => child.userData && child.userData.tundraModel);
  if (model) scene.userData.tundraModel = model.userData.tundraModel;
}

function applyTundraConfig(scene, configId = DEFAULT_CONFIG_ID, options) {
  syncTundraModelVariant(scene);
  applyOverlandStance(scene, false);
  prepareFenderFlares(scene);
  prepareGrilleSplit(scene);
  const setup = resolveEffectiveTruckSetup(configId, options, scene.userData.tundraModel || MODEL_FACELIFT);
  const config = resolveTundraConfig(setup.paintId);
  const opts = setup.options;
  scene.userData.mileageClubPaintId = setup.paintId;
  scene.userData.mileageClubOptions = opts;
  const color = new THREE.Color(config.color);
  const metallic = Boolean(config.metallic) && !setup.matte;
  const matte = Boolean(setup.matte);
  const bedCapConfig = resolveTundraConfig(setup.bedCapPaintId);
  const bedCapColor = new THREE.Color(bedCapConfig.color);
  const bedCapMetallic = Boolean(bedCapConfig.metallic) && !matte;
  const tonneauConfig = resolveTundraConfig(setup.tonneauPaintId);
  const tonneauColor = new THREE.Color(tonneauConfig.color);
  const tonneauMetallic = Boolean(tonneauConfig.metallic) && !matte;
  // Like Tundranator, the Trophy edition replaces the selected trim.
  const showTrophy = setup.custom === 'trophy';
  const showT3 = Boolean(opts.terminator) && !showTrophy;
  const showT3Look = showT3 || setup.custom === 'tundranator';
  // On pre-facelift trucks the Terminator option is the Ironman edition.
  const showIronman = showT3 && isPreFacelift(scene) && setup.custom !== 'tundranator';
  const showTonneau = opts.bed === 'tonneau';
  const showExhaust = showT3 || (opts.trd && !showTrophy);
  const showTrdDecals = opts.trd && !showT3Look && !showTrophy;
  if (scene.userData.ironmanTireLetters) scene.userData.ironmanTireLetters.value = showIronman || showTrophy ? 1 : 0;
  applyTrdDecalColor(scene, opts.trdColor);
  // Trophy's tailgate is red, so its lettering is always white.
  applyToyotaTailgateLetters(
    scene,
    setup.paintId,
    opts,
    showT3Look,
    setup.custom === 'heritage' || showTrophy,
    showTrophy ? TOYOTA_TAILGATE_WHITE : null
  );
  scene.traverse((obj) => {
    if (obj.name === 'T3_Bed_Decal' || obj.name === 'T3_Grille_Badge') {
      obj.visible = showT3Look && !showIronman;
      return;
    }
    // Trophy shares the Ironman grille screen without its badge.
    if (obj.name === 'Ironman_Grille_Screen') {
      obj.visible = showIronman || showTrophy;
      return;
    }
    if (obj.name.startsWith('Ironman_')) {
      obj.visible = showIronman;
      return;
    }
    if (obj.name === 'Toyota_Grille_Emblem') {
      obj.visible = !showT3Look && !showTrophy;
      return;
    }
    if (obj.name === 'V8_Grille_Badge' || obj.name === 'V8_Tailgate_Badge') {
      obj.visible = !showT3Look && !showTrophy && opts.v8;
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
        applyBodyPaintFinish(obj.material, tonneauColor, tonneauMetallic, matte);
        obj.material.needsUpdate = true;
      }
      return;
    }
    if (obj.name === 'Camper_Shell_Body' && obj.material) {
      applyBodyPaintFinish(obj.material, bedCapColor, bedCapMetallic, matte);
      obj.material.needsUpdate = true;
      return;
    }
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (!mat) continue;
      const name = (mat.name || '').toLowerCase();
      if (isBodyPaintName(name)) {
        applyBodyPaintFinish(mat, color, metallic, matte);
        mat.needsUpdate = true;
      } else if (name.includes('roof_glass')) {
        applyRoofPaintFinish(mat, color, metallic, matte);
        mat.needsUpdate = true;
      }
    }
  });
  const stockLook = !showT3Look && !setup.custom;
  const baseChrome = stockLook && !opts.trd;
  // Pre-facelift trucks keep chrome bumpers and mirror caps with TRD or Heritage.
  const preFaceliftChrome = isPreFacelift(scene) && !showT3Look && (!setup.custom || setup.custom === 'heritage');
  applyBaseChromeTrim(scene, baseChrome, baseChrome || preFaceliftChrome);
  applyOverlandTrim(scene, setup.custom === 'overland');
  applyFrontFogLights(scene, setup.custom === 'overland');
  applyHoodPodLights(scene, setup.custom === 'overland');
  applyPassengerSnorkel(scene, setup.custom === 'overland');
  applyDriverHeadlampTint(scene, setup.custom === 'tundranator');
  applyFrontCornerLights(scene, setup.custom === 'tundranator');
  applyT800Visibility(scene, setup.custom === 'tundranator');
  applyHeritageSeamWear(scene, setup.custom === 'heritage');
  applyTrophyLivery(scene, showTrophy);
  applyWindshieldCrackVisibility(scene, setup.custom === 'heritage');
  applyOverlandStance(scene, Boolean(setup.stance));
  applyMileageClubStickers(scene);
  return config;
}

function dressTundraScene(scene, assetBase = '.') {
  syncTundraModelVariant(scene);
  addTrdExhaustTips(scene);
  addTonneauCover(scene);
  addCamperShell(scene);
  addHoodPodLights(scene);
  addPassengerSnorkel(scene);
  addWindshieldCrack(scene);
  addToyotaTailgateLetters(scene);
  return new Promise((resolve) => {
    const preFacelift = isPreFacelift(scene);
    let pending = preFacelift ? 8 : 5;
    const done = () => {
      pending -= 1;
      if (pending <= 0) resolve();
    };
    addTrdBedDecals(scene, assetBase, done);
    addBedDecals(scene, assetBase, done);
    addGrilleBadge(scene, assetBase, done);
    if (preFacelift) {
      addIronmanGrilleScreen(scene);
      addIronmanGrilleBadge(scene, assetBase, done);
      addIronmanBedDecals(scene, assetBase, done);
      addIronmanTireLetters(scene, assetBase, done);
    }
    addFactoryGrilleBadges(scene, assetBase, done);
    addMileageClubStickers(scene, assetBase, done);
  });
}

export {
  MODEL_URL,
  T800_MODEL_URL,
  T800_MODEL_NAME,
  DRACO_DECODER_PATH,
  DEFAULT_CONFIG_ID,
  DEFAULT_TRUCK_OPTIONS,
  TUNDRA_CONFIGS,
  CUSTOM_PACKAGES,
  resolvePaintId,
  resolveTundraConfig,
  resolveTruckOptions,
  resolveCustomId,
  resolveEffectiveTruckSetup,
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
  tundraModelForYear,
  readSavedTruckYear,
  loadT800Endoskeleton,
  dressTundraScene,
  applyTundraConfig,
  applyMileageClubStickers,
  mileageClubMilestones,
  hasMileageClubMiles,
  applyLicensePlate,
  normalizeLicensePlate,
  readSavedLicensePlate,
};
