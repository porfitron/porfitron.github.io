import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { DRACOLoader } from './vendor/loaders/DRACOLoader.js';
import { OrbitControls } from './vendor/controls/OrbitControls.js';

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

function addBedDecals(scene, onReady) {
  new THREE.TextureLoader().load('./t3-bed-decal.png', (texture) => {
    const map = prepareDecalTexture(texture);
    scene.add(createBedDecal(1, map), createBedDecal(-1, map));
    if (onReady) onReady();
  });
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

/**
 * Create a soft radial contact shadow + subtle showroom floor sheen texture
 */
function createFloorTextures() {
  // Ground shadow blob directly beneath the tires & chassis
  const sc = document.createElement('canvas');
  sc.width = 256;
  sc.height = 512;
  const sctx = sc.getContext('2d');
  sctx.clearRect(0, 0, 256, 512);
  const g = sctx.createRadialGradient(128, 256, 20, 128, 256, 128);
  g.addColorStop(0.0, 'rgba(0,0,0,0.92)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.82, 'rgba(0,0,0,0.22)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  sctx.save();
  sctx.scale(1, 2.0);
  sctx.fillStyle = g;
  sctx.fillRect(0, 0, 256, 256);
  sctx.restore();
  const shadowTex = new THREE.CanvasTexture(sc);

  // Subtle dark showroom floor pool fading smoothly into #000
  const fc = document.createElement('canvas');
  fc.width = 512;
  fc.height = 512;
  const fctx = fc.getContext('2d');
  const fg = fctx.createRadialGradient(256, 256, 18, 256, 256, 250);
  fg.addColorStop(0.0, 'rgba(38,42,50,0.95)');
  fg.addColorStop(0.45, 'rgba(20,22,27,0.75)');
  fg.addColorStop(0.78, 'rgba(8,9,11,0.32)');
  fg.addColorStop(1.0, 'rgba(0,0,0,0)');
  fctx.fillStyle = fg;
  fctx.fillRect(0, 0, 512, 512);
  const floorTex = new THREE.CanvasTexture(fc);

  return { shadowTex, floorTex };
}

class TundraHero3D {
  constructor() {
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.canvas = null;
    this.host = null;
    this.loaded = false;
    this.loading = false;
    this.failed = false;
    this.rafId = 0;
    this.visible = true;
    this.interacting = false;
    this.interactedOnce = false;
    this.resumeTimer = 0;
    this.io = null;
    this.ro = null;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.clock = new THREE.Clock();

    document.addEventListener('visibilitychange', () => this.syncLoop());
    if (this.reduceMotion.addEventListener) {
      this.reduceMotion.addEventListener('change', () => {
        if (this.controls) this.controls.autoRotate = !this.reduceMotion.matches && !this.interacting;
      });
    }
  }

  initEngine() {
    if (this.renderer || this.failed) return;
    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.24;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = false;

      const canvas = renderer.domElement;
      canvas.className = 'hero-canvas';
      canvas.setAttribute('aria-label', 'Interactive 3D view of 2003 Toyota Tundra T3');
      canvas.style.touchAction = 'pan-y';

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.stopLoop();
        if (this.host) this.host.classList.remove('has-3d');
      });

      const scene = new THREE.Scene();
      scene.environment = buildStudioEnvironment(renderer);
      scene.environmentIntensity = 1.18;

      // Subtle atmospheric dark vignette gradient background
      scene.background = null;

      // Camera framed to match the classic front-left 3/4 Tundra hero angle,
      // pulled back slightly so all 360° angles clear the viewport edges & odometer text.
      const camera = new THREE.PerspectiveCamera(31, 560 / 300, 0.1, 60);
      camera.position.set(4.75, 1.58, 5.65);

      const controls = new OrbitControls(camera, canvas);
      controls.target.set(0.0, 0.50, 0.05);
      controls.enableDamping = true;
      controls.dampingFactor = 0.065;
      controls.enableZoom = false;
      controls.enablePan = false;
      controls.minPolarAngle = Math.PI * 0.24;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.rotateSpeed = 0.72;
      controls.autoRotate = !this.reduceMotion.matches;
      controls.autoRotateSpeed = 0.52;
      controls.update();

      controls.addEventListener('start', () => {
        this.interacting = true;
        controls.autoRotate = false;
        clearTimeout(this.resumeTimer);
        if (!this.interactedOnce) {
          this.interactedOnce = true;
          const hint = this.host && this.host.querySelector('.hero-hint');
          if (hint) hint.classList.add('is-hidden');
        }
      });
      controls.addEventListener('end', () => {
        this.interacting = false;
        if (!this.reduceMotion.matches) {
          clearTimeout(this.resumeTimer);
          this.resumeTimer = setTimeout(() => {
            if (!this.interacting && this.controls) this.controls.autoRotate = true;
          }, 3500);
        }
      });

      // Studio lighting rig
      const hemi = new THREE.HemisphereLight(0xd8e4ff, 0x161820, 0.65);
      scene.add(hemi);

      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(5.2, 6.8, 5.5);
      scene.add(key);

      const fill = new THREE.DirectionalLight(0xbcd0ff, 0.95);
      fill.position.set(-5.5, 3.2, 3.8);
      scene.add(fill);

      const rim = new THREE.DirectionalLight(0xe6f0ff, 1.75);
      rim.position.set(-3.8, 4.0, -5.8);
      scene.add(rim);

          // Subtle red rim accent on the dark floor/body rear
      const redAccent = new THREE.PointLight(0xeb0a1e, 1.8, 9, 1.6);
      redAccent.position.set(-2.6, 0.9, -4.0);
      scene.add(redAccent);

      this.dracoLoader = new DRACOLoader();
      this.dracoLoader.setDecoderPath(DRACO_DECODER_PATH);

      // Grounded dark showroom disc + soft contact shadow
      const { shadowTex, floorTex } = createFloorTextures();
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(11, 11),
        new THREE.MeshStandardMaterial({
          map: floorTex,
          transparent: true,
          roughness: 0.72,
          metalness: 0.15,
          depthWrite: false,
        })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.003;
      floor.receiveShadow = true;
      scene.add(floor);

      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(2.65, 6.2),
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = 0.002;
      scene.add(shadowPlane);

      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.controls = controls;
      this.canvas = canvas;

      this.loadModel();
    } catch (err) {
      console.warn('TundraHero3D WebGL unavailable:', err);
      this.failed = true;
    }
  }

  prepareModel(model) {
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

  loadModel() {
    if (this.loading || this.loaded || this.failed) return;
    this.loading = true;
    const loader = new GLTFLoader();
    if (this.dracoLoader) loader.setDRACOLoader(this.dracoLoader);
    loader.load(
      MODEL_URL,
      (gltf) => {
        const model = gltf.scene;
        this.prepareModel(model);
        this.scene.add(model);
        addTrdExhaustTips(this.scene);
        addBedDecals(this.scene, () => this.renderOnce());
        this.loaded = true;
        this.loading = false;
        this.resize();
        this.renderOnce();
        if (this.host) {
          this.host.classList.add('has-3d');
        }
        this.syncLoop();
      },
      undefined,
      (err) => {
        console.warn('TundraHero3D model failed to load:', err);
        this.loading = false;
        this.failed = true;
      }
    );
  }

  mount(heroEl) {
    if (!heroEl || this.failed) return;
    this.initEngine();
    if (this.failed || !this.canvas) return;

    this.host = heroEl;
    if (this.canvas.parentElement !== heroEl) {
      // Insert canvas right after the fallback poster image so shade & copy stay on top
      const shade = heroEl.querySelector('.hero-shade');
      if (shade) heroEl.insertBefore(this.canvas, shade);
      else heroEl.prepend(this.canvas);
    }

    if (this.loaded) {
      heroEl.classList.add('has-3d');
    }
    if (this.interactedOnce) {
      const hint = heroEl.querySelector('.hero-hint');
      if (hint) hint.classList.add('is-hidden');
    }

    // Observe resize & viewport visibility
    if (this.ro) this.ro.disconnect();
    if ('ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(heroEl);
    }
    if (this.io) this.io.disconnect();
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver(
        (entries) => {
          this.visible = entries[0] ? entries[0].isIntersecting : true;
          this.syncLoop();
        },
        { threshold: 0.02 }
      );
      this.io.observe(heroEl);
    } else {
      this.visible = true;
    }

    this.resize();
    this.renderOnce();
    this.syncLoop();
  }

  unmount() {
    this.stopLoop();
    if (this.io) { this.io.disconnect(); this.io = null; }
    if (this.ro) { this.ro.disconnect(); this.ro = null; }
    if (this.canvas && this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
    this.host = null;
  }

  resize() {
    if (!this.renderer || !this.camera || !this.host) return;
    const rect = this.host.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.camera.aspect = w / h;
    // Slight FOV pull-back on very narrow mobile screens so full bumper-to-bed fits comfortably
    this.camera.fov = w < 400 ? 37 : w < 480 ? 34 : 31;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  renderOnce() {
    if (!this.renderer || !this.scene || !this.camera) return;
    if (this.controls) this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  shouldRun() {
    if (!this.loaded || !this.host || !this.host.isConnected) return false;
    if (document.hidden || !this.visible) return false;
    const sheet = document.getElementById('sheet');
    if (sheet && sheet.open) return false;
    return true;
  }

  syncLoop() {
    if (this.shouldRun()) {
      if (!this.rafId) {
        this.clock.getDelta();
        const tick = () => {
          if (!this.shouldRun()) {
            this.rafId = 0;
            return;
          }
          this.rafId = requestAnimationFrame(tick);
          this.controls.update();
          this.renderer.render(this.scene, this.camera);
        };
        this.rafId = requestAnimationFrame(tick);
      }
    } else {
      this.stopLoop();
    }
  }

  stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }
}

const instance = new TundraHero3D();
window.TundraHero3D = instance;

// If the Home hero is already mounted before this module finishes loading, attach immediately
const existingHero = document.querySelector('#main .hero');
if (existingHero) {
  instance.mount(existingHero);
}
