import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  Group,
} from 'three';
import { SkinObject } from 'skinview3d/libs/model.js';
import { loadSkinToCanvas } from 'skinview-utils';
import type { Pose } from '@/lib/knr-id';

// Original neutral KNR uniform for players without a linked texture.
function uniform(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const ink = '#102239',
    blue = '#295073',
    silver = '#d2edff',
    ice = '#65deff',
    amber = '#ffac5b';
  function rect(x: number, y: number, w: number, h: number, color: string) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  rect(0, 0, 32, 16, ink);
  rect(0, 0, 32, 10, blue);
  rect(0, 10, 32, 1, silver);
  rect(8, 11, 8, 3, ice);
  rect(9, 12, 6, 2, ink);
  rect(10, 12, 1, 1, silver);
  rect(13, 12, 1, 1, silver);
  for (const x of [5, 16]) rect(x, 11, 3, 2, amber);
  rect(0, 16, 56, 16, ink);
  rect(0, 48, 48, 16, ink);
  rect(16, 16, 24, 14, blue);
  rect(20, 20, 8, 1, ink);
  rect(22, 21, 4, 1, ink);
  rect(23, 22, 1, 7, silver);
  rect(25, 23, 2, 2, amber);
  rect(16, 29, 24, 2, ink);
  rect(23, 29, 2, 2, amber);
  rect(33, 23, 6, 1, ice);
  rect(34, 24, 4, 1, ice);
  for (const [x, y] of [
    [40, 16],
    [32, 48],
  ]) {
    rect(x, y, 16, 11, blue);
    rect(x, y + 5, 16, 2, amber);
    rect(x, y + 10, 16, 2, silver);
  }
  for (const [x, y] of [
    [0, 16],
    [16, 48],
  ]) {
    rect(x, y + 4, 16, 8, '#1c3954');
    rect(x, y + 10, 16, 1, ink);
    rect(x, y + 14, 16, 1, blue);
  }
}

const tau = 2 * Math.PI;
function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

// The figure is 32 model units high. Feet rest on y = -16. Each pose is a pure
// function of normalized time so seeking and the saved passport frame agree.
function animate(s: SkinObject, pose: Pose, t: number, yaw: number) {
  const a = t * tau,
    wave = Math.sin(a),
    beat = Math.cos(a);
  const ra = s.rightArm,
    la = s.leftArm,
    rl = s.rightLeg,
    ll = s.leftLeg;
  s.resetJoints();
  s.head.position.z = 0; // resetJoints leaves the bow offset in place.
  s.rotation.set(0, 0, 0);
  s.position.set(0, 8, 0);
  ra.rotation.z = -0.07;
  la.rotation.z = 0.07;
  const lift = smooth(t * 4) * smooth((1 - t) * 4);
  switch (pose.motion) {
    case 'idle':
      ra.rotation.z -= 0.025 * wave;
      la.rotation.z += 0.025 * wave;
      s.head.rotation.x = 0.044 * wave;
      s.head.rotation.y = 0.09 * beat;
      break;
    case 'watch':
      ra.rotation.x = 0.34;
      la.rotation.x = 0.34;
      rl.rotation.z = -0.11;
      ll.rotation.z = 0.11;
      s.head.rotation.y = 0.53 * wave;
      break;
    case 'wave':
      ra.rotation.z = -0.1 - lift * (2.03 + 0.23 * Math.sin(a * 3));
      ra.rotation.x = -0.48 * lift;
      s.head.rotation.z = 0.13 * lift;
      s.head.rotation.y = -0.14 * lift;
      break;
    case 'march':
    case 'run': {
      const run = pose.motion === 'run';
      const step = wave * (run ? 0.92 : 0.56);
      rl.rotation.x = step;
      ll.rotation.x = -step;
      la.rotation.x = step * 1.14;
      ra.rotation.x = -step * 1.14;
      s.head.rotation.x = run ? -0.12 : 0;
      s.position.y -= (1 - Math.cos(step)) * (run ? 3.3 : 7);
      if (run) {
        s.position.y += Math.abs(wave) * 1.9;
        s.rotation.x = 0.12;
      }
      break;
    }
    case 'jump': {
      const v = Math.max(0, Math.min(1, (t - 0.2) / 0.6));
      const airborne = 4 * v * (1 - v);
      const bend = Math.sin(Math.PI * Math.min(1, Math.min(t, 1 - t) * 5));
      s.position.y += airborne * 4.1 - 1.2 * bend;
      s.head.rotation.x = 0.23 * bend - 0.16 * airborne;
      rl.rotation.x = 0.45 * bend + 0.5 * airborne;
      ll.rotation.x = 0.45 * bend - 0.55 * airborne;
      ra.rotation.z = -0.08 - 1.75 * airborne;
      la.rotation.z = -ra.rotation.z;
      ra.rotation.x = la.rotation.x = 0.51 * bend - 0.28 * airborne;
      break;
    }
    case 'bow': {
      // Tilt the upper body about the waist while keeping the boots planted.
      const angle = 0.75 * lift;
      s.body.rotation.x = angle;
      s.body.position.set(0, -12 + 6 * Math.cos(angle), 6 * Math.sin(angle));
      s.head.position.set(0, -12 + 12 * Math.cos(angle), 12 * Math.sin(angle));
      s.head.rotation.x = angle + 0.14 * lift;
      for (const arm of [ra, la]) {
        arm.position.y = -12 + 10 * Math.cos(angle);
        arm.position.z = 10 * Math.sin(angle);
        arm.rotation.x = angle * 0.47;
      }
      break;
    }
    case 'cheer':
      ra.rotation.z = -0.1 - 2.2 * lift;
      la.rotation.z = -ra.rotation.z;
      s.head.rotation.x = -0.24 * lift;
      rl.rotation.z = -0.2 * lift;
      ll.rotation.z = 0.2 * lift;
      break;
    case 'guard':
      ra.rotation.x = -1.26 + 0.15 * wave;
      la.rotation.x = -1.65 + 0.08 * beat;
      ra.rotation.z = -0.17;
      la.rotation.z = 0.23;
      rl.rotation.x = -0.35;
      ll.rotation.x = 0.36;
      s.rotation.y = -0.35;
      s.head.rotation.y = 0.32;
      s.position.y -= 0.55;
      break;
    case 'dance':
      ra.rotation.z = -1.5 + wave;
      la.rotation.z = 1.5 + wave;
      s.head.rotation.z = -0.22 * wave;
      rl.rotation.x = 0.54 * Math.min(0, wave);
      ll.rotation.x = -0.54 * Math.max(0, wave);
      s.position.x = wave * 1.25;
      s.rotation.z = -0.075 * wave;
      break;
    case 'point':
      ra.rotation.z = -0.07 - 1.52 * lift;
      ra.rotation.x = -0.21 * lift;
      s.head.rotation.y = -0.7 * lift;
      break;
    case 'nod':
      s.head.rotation.x = lift * (0.22 - 0.27 * beat);
      s.head.position.z = 0.45 * lift;
      break;
    case 'relax':
      s.rotation.y = 0.48;
      s.head.rotation.y = -0.42 + 0.08 * wave;
      s.head.rotation.z = 0.07;
      ra.rotation.x = 0.24 + 0.03 * beat;
      la.rotation.x = -0.12;
      ll.rotation.x = -0.24;
      rl.rotation.z = -0.12;
      break;
    case 'stretch':
      ra.rotation.z = -0.1 - 2.38 * lift;
      la.rotation.z = 0.1 + 2.38 * lift;
      s.head.rotation.x = -0.23 * lift;
      rl.rotation.z = -0.12;
      ll.rotation.z = 0.12;
      break;
    case 'balance':
      ra.rotation.z = -1.47 + 0.12 * wave;
      la.rotation.z = 1.47 + 0.12 * wave;
      rl.rotation.x = 0.68 + 0.1 * beat;
      ll.rotation.z = 0.09;
      s.head.rotation.z = -0.12 * wave;
      break;
  }
  if (pose.look) s.head.rotation.y += Math.asin(Math.sin(-yaw)) * 0.5;
}

export function createScene(canvas: HTMLCanvasElement, image: HTMLImageElement | null, slim: boolean) {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
    preserveDrawingBuffer: true,
  });
  const surface = document.createElement('canvas');
  if (image) loadSkinToCanvas(surface, image);
  else uniform(surface);
  const map = new CanvasTexture(surface);
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  map.colorSpace = SRGBColorSpace;
  const scene = new Scene(),
    rig = new Group(),
    model = new SkinObject();
  model.map = map;
  model.modelType = slim ? 'slim' : 'default';
  scene.add(rig);
  rig.add(model);
  const camera = new OrthographicCamera(-17, 17, 20, -20, 0.1, 220);
  camera.position.set(0, 12, 92);
  camera.lookAt(0, 0, 0);
  const key = new DirectionalLight(0xfff5eb, 2.1);
  key.position.set(-6, 9, 8);
  const rim = new DirectionalLight(0xa1eaff, 2.3);
  rim.position.set(5, 4, -6);
  scene.add(new AmbientLight(0xebf1ff, 1.85), key, rim);
  return {
    draw(pose: Pose, t: number, yaw: number, previewSize?: number) {
      const w = previewSize ?? canvas.clientWidth,
        h = previewSize ?? canvas.clientHeight;
      if (!w || !h) return;
      const ratio = previewSize ? 1 : Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
        renderer.setSize(w * ratio, h * ratio, false);
      }
      const jump = pose.motion === 'jump',
        wide = ['balance', 'stretch', 'dance', 'point', 'jump', 'cheer'].includes(pose.motion);
      const half = Math.max(jump ? 21 : 18.3, ((wide ? 17.5 : 12) * h) / w);
      camera.right = (half * w) / h;
      camera.left = -camera.right;
      camera.top = half;
      camera.bottom = -half;
      camera.updateProjectionMatrix();
      rig.rotation.y = yaw;
      rig.position.y = jump ? -1.5 : 0;
      animate(model, pose, t, yaw);
      renderer.render(scene, camera);
    },
    dispose() {
      model.traverse((child) => {
        if (child instanceof Mesh) {
          child.geometry.dispose();
          child.material.dispose();
        }
      });
      map.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
