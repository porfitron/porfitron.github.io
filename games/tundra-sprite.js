import * as THREE from 'three';
import {
  DRACO_DECODER_PATH,
  buildStudioEnvironment,
  loadTundraModel,
  dressTundraScene,
} from '../tundra/tundra-kit.js';

const ASSET_BASE = '../tundra';
const DRACO_PATH = `../tundra/${DRACO_DECODER_PATH.replace(/^\.\//, '')}`;
const SPRITE_WIDTH = 256;
const SPRITE_HEIGHT = 512;

function cropTransparent(source) {
  const ctx = source.getContext('2d');
  const { width, height } = source;
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return source;

  const pad = 8;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const cropped = document.createElement('canvas');
  cropped.width = cropW;
  cropped.height = cropH;
  cropped.getContext('2d').drawImage(source, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  return cropped;
}

function frameTopDownCamera(camera, size) {
  const length = Math.max(size.z, size.x) * 1.12;
  const width = Math.min(size.z, size.x) * 1.28;
  const aspect = SPRITE_WIDTH / SPRITE_HEIGHT;
  let viewH = length;
  let viewW = viewH * aspect;
  if (viewW < width) {
    viewW = width;
    viewH = viewW / aspect;
  }
  camera.left = -viewW / 2;
  camera.right = viewW / 2;
  camera.top = viewH / 2;
  camera.bottom = -viewH / 2;
  camera.near = 0.1;
  camera.far = 40;
  camera.position.set(0, 12, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0.4, 0);
  camera.updateProjectionMatrix();
}

async function bakeTundraSprite() {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(SPRITE_WIDTH, SPRITE_HEIGHT, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.environment = buildStudioEnvironment(renderer);
  scene.environmentIntensity = 0.62;
  scene.background = null;

  scene.add(new THREE.HemisphereLight(0xd8e4ff, 0x161820, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(2.4, 8.5, 3.2);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd0ff, 0.7);
  fill.position.set(-4.2, 5.4, 1.6);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xe6f0ff, 0.95);
  rim.position.set(-1.6, 4.8, -5.2);
  scene.add(rim);

  const { model, size } = await loadTundraModel({
    assetBase: ASSET_BASE,
    dracoPath: DRACO_PATH,
  });
  scene.add(model);
  await dressTundraScene(scene, ASSET_BASE);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  frameTopDownCamera(camera, size);
  renderer.render(scene, camera);

  const baked = document.createElement('canvas');
  baked.width = SPRITE_WIDTH;
  baked.height = SPRITE_HEIGHT;
  baked.getContext('2d').drawImage(renderer.domElement, 0, 0);

  renderer.dispose();
  renderer.forceContextLoss();

  const cropped = cropTransparent(baked);
  const oriented = document.createElement('canvas');
  oriented.width = cropped.width;
  oriented.height = cropped.height;
  const octx = oriented.getContext('2d');
  octx.translate(cropped.width, cropped.height);
  octx.rotate(Math.PI);
  octx.drawImage(cropped, 0, 0);
  return oriented;
}

bakeTundraSprite()
  .then((sprite) => {
    window.TundranatorSprite = {
      ready: true,
      image: sprite,
    };
    window.dispatchEvent(new Event('tundranator-sprite-ready'));
  })
  .catch((err) => {
    console.warn('Tundranator sprite failed to load:', err);
    window.TundranatorSprite = { ready: false, image: null, failed: true };
    window.dispatchEvent(new Event('tundranator-sprite-ready'));
  });
