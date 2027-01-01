import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import {
  DRACO_DECODER_PATH,
  DEFAULT_CONFIG_ID,
  DEFAULT_TRUCK_OPTIONS,
  buildStudioEnvironment,
  loadTundraModel,
  tundraModelForYear,
  readSavedTruckYear,
  loadT800Endoskeleton,
  dressTundraScene,
  applyTundraConfig,
  applyMileageClubStickers,
  applyLicensePlate,
  readSavedLicensePlate,
  normalizeTruckSetup,
} from './tundra-kit.js?v=155';

const PAINT_KEY = 'tundra.paint.v1';
const OPTIONS_KEY = 'tundra.truck-options.v1';
const ODO_KEY = 'tundra.odometer.v1';

function readSavedMiles() {
  try {
    const stored = localStorage.getItem(ODO_KEY);
    return stored && /^\d+$/.test(stored) ? Number(stored) : null;
  } catch (err) {
    return null;
  }
}

function readSavedSetup(variant) {
  try {
    return normalizeTruckSetup(
      localStorage.getItem(PAINT_KEY),
      JSON.parse(localStorage.getItem(OPTIONS_KEY) || 'null'),
      variant
    );
  } catch (err) {
    return normalizeTruckSetup(DEFAULT_CONFIG_ID, { ...DEFAULT_TRUCK_OPTIONS }, variant);
  }
}

const SHADOW_PLANE = { width: 4.8, length: 8.4 };
const TIRE_CONTACTS = [
  [0.756, 1.761],
  [-0.755, 1.759],
  [0.757, -1.39],
  [-0.755, -1.393],
];

/**
 * Create a soft radial contact shadow + subtle showroom floor sheen texture
 */
function createFloorTextures() {
  const sc = document.createElement('canvas');
  sc.width = 512;
  sc.height = 1024;
  const sctx = sc.getContext('2d');
  sctx.clearRect(0, 0, sc.width, sc.height);

  const toCanvas = (x, z) => ({
    x: ((x + SHADOW_PLANE.width / 2) / SHADOW_PLANE.width) * sc.width,
    y: ((SHADOW_PLANE.length / 2 - z) / SHADOW_PLANE.length) * sc.height,
  });

  const drawBlob = (x, z, radiusX, radiusZ, alpha) => {
    const center = toCanvas(x, z);
    const scaleX = (radiusX / SHADOW_PLANE.width) * sc.width;
    const scaleY = (radiusZ / SHADOW_PLANE.length) * sc.height;
    sctx.save();
    sctx.translate(center.x, center.y);
    sctx.scale(scaleX, scaleY);
    const gradient = sctx.createRadialGradient(0, 0, 0.02, 0, 0, 1);
    gradient.addColorStop(0, `rgba(0,0,0,${alpha})`);
    gradient.addColorStop(0.28, `rgba(0,0,0,${alpha * 0.78})`);
    gradient.addColorStop(0.52, `rgba(0,0,0,${alpha * 0.46})`);
    gradient.addColorStop(0.74, `rgba(0,0,0,${alpha * 0.2})`);
    gradient.addColorStop(0.9, `rgba(0,0,0,${alpha * 0.06})`);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = gradient;
    sctx.beginPath();
    sctx.arc(0, 0, 1, 0, Math.PI * 2);
    sctx.fill();
    sctx.restore();
  };

  // Wide soft wash so the truck sits in shade, then a chassis core and tire contacts.
  drawBlob(0, 0.02, 1.78, 3.24, 0.62);
  drawBlob(0, 0.05, 1.32, 2.78, 0.7);
  drawBlob(0, 0.08, 0.9, 2.28, 0.64);
  for (const [x, z] of TIRE_CONTACTS) {
    drawBlob(x, z, 0.48, 0.54, 0.88);
  }

  const shadowTex = new THREE.CanvasTexture(sc);
  shadowTex.needsUpdate = true;

  // Subtle dark showroom floor pool fading smoothly into #000
  const fc = document.createElement('canvas');
  fc.width = 512;
  fc.height = 512;
  const fctx = fc.getContext('2d');
  const fg = fctx.createRadialGradient(256, 256, 18, 256, 256, 250);
  fg.addColorStop(0.0, 'rgba(16,18,22,0.92)');
  fg.addColorStop(0.45, 'rgba(9,10,13,0.7)');
  fg.addColorStop(0.78, 'rgba(4,5,6,0.28)');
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
    this.defaultDistance = 0;
    this.activePointers = new Set();
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.clock = new THREE.Clock();
    this.model = null;
    this.truck = null;
    this.trucks = new Map();
    this.pendingTrucks = new Set();
    this.figure = null;
    this.variant = tundraModelForYear(readSavedTruckYear());
    const savedSetup = readSavedSetup(this.variant);
    this.configId = savedSetup.paintId;
    this.options = savedSetup.options;
    this.plate = readSavedLicensePlate();
    this.miles = readSavedMiles();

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
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.24;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = false;

      const canvas = renderer.domElement;
      canvas.className = 'hero-canvas';
      canvas.setAttribute('aria-label', 'Interactive 3D view of a Toyota Tundra');
      this.bindCanvasGestures(canvas);

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.stopLoop();
        if (this.host) {
          this.host.classList.remove('has-3d');
          this.host.setAttribute('aria-busy', 'true');
        }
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
      controls.enableZoom = true;
      controls.zoomSpeed = 0.9;
      controls.enablePan = false;
      controls.minPolarAngle = Math.PI * 0.24;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.rotateSpeed = 0.72;
      controls.autoRotate = !this.reduceMotion.matches;
      controls.autoRotateSpeed = 0.52;
      controls.update();
      this.defaultDistance = camera.position.distanceTo(controls.target);
      controls.minDistance = Math.max(4.15, this.defaultDistance * 0.56);
      controls.maxDistance = this.defaultDistance * 1.16;
      canvas.style.touchAction = 'pan-y';
      this.syncTouchAction();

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

      // Grounded dark showroom disc + soft contact shadow
      const { shadowTex, floorTex } = createFloorTextures();
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(11, 11),
        new THREE.MeshStandardMaterial({
          map: floorTex,
          color: 0x16181c,
          transparent: true,
          roughness: 0.9,
          metalness: 0.04,
          envMapIntensity: 0.28,
          depthWrite: false,
        })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.003;
      floor.receiveShadow = true;
      scene.add(floor);
      this.floor = floor;

      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(SHADOW_PLANE.width, SHADOW_PLANE.length),
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 1,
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
      this.markLoadFailed();
    }
  }

  loadModel() {
    if (this.failed || !this.scene) return;
    const variant = this.variant;
    if (this.truck && this.truck.userData.tundraModel === variant) return;

    const cached = this.trucks.get(variant);
    if (cached) {
      this.showTruck(cached);
      return;
    }
    if (this.pendingTrucks.has(variant)) return;
    this.pendingTrucks.add(variant);
    this.loading = true;
    loadTundraModel({ assetBase: '.', dracoPath: DRACO_DECODER_PATH, variant })
      .then(({ model }) => {
        // Each body style keeps its own accessories and configurator state.
        const truck = new THREE.Group();
        truck.add(model);
        applyLicensePlate(truck, this.plate);
        dressTundraScene(truck, '.').then(() => {
          if (this.truck !== truck) return;
          this.applyConfig(this.configId);
          this.applyPlate(this.plate);
          this.applyMiles(this.miles);
          this.renderOnce();
        });
        this.trucks.set(variant, truck);
        this.settleLoad(variant);
        if (this.variant !== variant) return;
        this.showTruck(truck);
      })
      .catch((err) => {
        console.warn('TundraHero3D model failed to load:', err);
        this.settleLoad(variant);
        // Keep showing the previous truck if a swap fails.
        if (!this.truck && this.variant === variant) {
          this.failed = true;
          this.markLoadFailed();
        }
      });
  }

  settleLoad(variant) {
    this.pendingTrucks.delete(variant);
    this.loading = this.pendingTrucks.size > 0;
  }

  showTruck(truck) {
    if (this.truck) this.scene.remove(this.truck);
    this.truck = truck;
    this.model = truck.children[0];
    this.scene.add(truck);
    if (this.figure) truck.add(this.figure);
    this.applyPlate(this.plate);
    this.applyConfig(this.configId);
    this.applyMiles(this.miles);
    const firstLoad = !this.loaded;
    this.loaded = true;
    this.resize();
    this.renderOnce();
    if (this.host) {
      this.host.classList.add('has-3d');
      this.host.classList.remove('hero-load-failed');
      this.host.setAttribute('aria-busy', 'false');
    }
    this.syncLoop();
    if (!firstLoad) return;
    loadT800Endoskeleton({ assetBase: '.', dracoPath: DRACO_DECODER_PATH })
      .then(({ figure }) => {
        if (!this.scene) return;
        this.figure = figure;
        this.truck.add(figure);
        this.applyConfig(this.configId);
        this.renderOnce();
      })
      .catch((err) => {
        console.warn('TundraHero3D T-800 model failed to load:', err);
      });
  }

  applyYear(year) {
    const variant = tundraModelForYear(year);
    if (variant !== this.variant) {
      this.variant = variant;
      // Trim availability depends on the body style, so re-read the saved look.
      const savedSetup = readSavedSetup(variant);
      this.configId = savedSetup.paintId;
      this.options = savedSetup.options;
    }
    this.loadModel();
    return this.variant;
  }

  markLoadFailed() {
    if (!this.host) return;
    this.host.classList.add('hero-load-failed');
    this.host.setAttribute('aria-busy', 'false');
  }

  mount(heroEl) {
    if (!heroEl || this.failed) {
      if (heroEl && this.failed) {
        this.host = heroEl;
        this.markLoadFailed();
      }
      return;
    }
    this.initEngine();
    if (this.failed || !this.canvas) {
      this.host = heroEl;
      this.markLoadFailed();
      return;
    }

    this.host = heroEl;
    if (this.canvas.parentElement !== heroEl) {
      // Insert canvas before the shade so shade & copy stay on top
      const shade = heroEl.querySelector('.hero-shade');
      if (shade) heroEl.insertBefore(this.canvas, shade);
      else heroEl.prepend(this.canvas);
    }

    if (this.loaded) {
      heroEl.classList.add('has-3d');
      heroEl.classList.remove('hero-load-failed');
      heroEl.setAttribute('aria-busy', 'false');
    } else {
      heroEl.setAttribute('aria-busy', 'true');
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
    this.syncTouchAction();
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

  viewportLocked() {
    return document.documentElement.classList.contains('hero-fs');
  }

  syncTouchAction() {
    if (!this.canvas) return;
    const locked = this.viewportLocked() || this.activePointers.size >= 2;
    this.canvas.style.touchAction = locked ? 'none' : 'pan-y';
  }

  bindCanvasGestures(canvas) {
    const releasePointer = (event) => {
      this.activePointers.delete(event.pointerId);
      this.syncTouchAction();
    };

    canvas.addEventListener('pointerdown', (event) => {
      this.activePointers.add(event.pointerId);
      this.syncTouchAction();
    });
    canvas.addEventListener('pointerup', releasePointer);
    canvas.addEventListener('pointercancel', releasePointer);
    canvas.addEventListener('lostpointercapture', releasePointer);

    // Keep one-finger / mouse-wheel page scroll; pinch still arrives as ctrl+wheel or two pointers.
    canvas.addEventListener('wheel', (event) => {
      if (!event.ctrlKey && !this.viewportLocked()) event.stopImmediatePropagation();
    }, { capture: true, passive: true });

    canvas.addEventListener('gesturestart', (event) => event.preventDefault(), { passive: false });
  }

  frameCameraAtDistance(distance) {
    if (!this.camera || !this.controls || !distance) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (offset.lengthSq() < 1e-8) return;
    offset.setLength(distance);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  resize() {
    if (!this.renderer || !this.camera || !this.host) return;
    const rect = this.host.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Slight FOV pull-back on very narrow mobile screens so full bumper-to-bed fits comfortably
    let fov = w < 400 ? 37 : w < 480 ? 34 : 31;
    if (aspect < 1.5) {
      // Tall viewports, including fullscreen, otherwise crop the truck in side profile.
      const targetHFov = 54 * Math.PI / 180;
      const neededV = 2 * Math.atan(Math.tan(targetHFov / 2) / aspect) * 180 / Math.PI;
      fov = Math.max(fov, Math.min(58, neededV));
    }
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  applyConfig(configId, options) {
    const setup = normalizeTruckSetup(configId, options || this.options, this.variant);
    this.configId = setup.paintId;
    this.options = setup.options;
    if (this.truck) applyTundraConfig(this.truck, this.configId, this.options);
    this.renderOnce();
    return this.configId;
  }

  applyPlate(plate) {
    this.plate = plate || '';
    if (this.truck) applyLicensePlate(this.truck, this.plate);
    this.renderOnce();
    return this.plate;
  }

  applyMiles(miles) {
    this.miles = miles == null || miles === '' ? null : Number(miles);
    if (this.truck) applyMileageClubStickers(this.truck, this.miles);
    this.trucks.forEach((truck) => {
      if (truck !== this.truck) applyMileageClubStickers(truck, this.miles);
    });
    this.renderOnce();
    return this.miles;
  }

  renderOnce() {
    if (!this.renderer || !this.scene || !this.camera) return;
    if (this.controls) this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  captureFrame(width, height) {
    if (!this.renderer || !this.scene || !this.camera || !this.loaded) return null;

    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevSize = this.renderer.getSize(new THREE.Vector2());
    const prevAspect = this.camera.aspect;
    const prevFov = this.camera.fov;
    const prevPos = this.camera.position.clone();
    const prevTarget = this.controls ? this.controls.target.clone() : null;
    const wasAutoRotate = this.controls ? this.controls.autoRotate : false;
    let copy = null;
    try {
      if (this.controls) this.controls.autoRotate = false;

      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.frameCameraAtDistance(this.defaultDistance);
      if (this.floor) this.floor.visible = false;
      if (this.controls) this.controls.update();
      this.renderer.render(this.scene, this.camera);

      copy = document.createElement('canvas');
      copy.width = w;
      copy.height = h;
      const ctx = copy.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(this.renderer.domElement, 0, 0);
      return copy;
    } catch (err) {
      console.warn('TundraHero3D capture failed:', err);
      return null;
    } finally {
      if (this.floor) this.floor.visible = true;
      this.renderer.setPixelRatio(prevPixelRatio);
      this.camera.position.copy(prevPos);
      if (this.controls && prevTarget) this.controls.target.copy(prevTarget);
      if (this.host) {
        this.resize();
      } else {
        this.renderer.setSize(Math.max(1, prevSize.x || 1), Math.max(1, prevSize.y || 1), false);
        this.camera.aspect = prevAspect;
        this.camera.fov = prevFov;
        this.camera.updateProjectionMatrix();
      }
      if (this.controls) this.controls.autoRotate = wasAutoRotate;
      this.renderOnce();
    }
  }

  shouldRun() {
    if (!this.loaded || !this.host || !this.host.isConnected) return false;
    if (document.hidden || !this.visible) return false;
    const sheet = document.getElementById('sheet');
    if (sheet && sheet.open && sheet.dataset.keep3d !== '1') return false;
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
const existingHero = document.querySelector('#main .hero:not(.hero-pending)');
if (existingHero) {
  instance.mount(existingHero);
}
