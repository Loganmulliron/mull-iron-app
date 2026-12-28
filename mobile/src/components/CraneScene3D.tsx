import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import type * as THREE from 'three';
import type { LiftPlanCalcs, LiftPlanConfig, LiftPhase } from '../../../shared/liftPlan';
import { theme } from '@/lib/theme';

export type CameraPreset = 'iso' | 'crane' | 'roof' | 'top' | 'side' | 'operator';
export type LiftSnapshots = Partial<Record<'iso' | 'top' | 'side' | 'roof', string>>;

type Props = {
  config: LiftPlanConfig;
  calcs: LiftPlanCalcs;
  camera: CameraPreset;
  onCamera: (camera: CameraPreset) => void;
  onPhase?: (phase: LiftPhase) => void;
  captureRef?: { current: null | (() => LiftSnapshots) };
};

const CAMERAS: { id: CameraPreset; label: string }[] = [
  { id: 'iso', label: 'Iso' },
  { id: 'crane', label: 'Crane' },
  { id: 'roof', label: 'Roof' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
  { id: 'operator', label: 'Operator' },
];

const PHASES: { id: LiftPhase; label: string }[] = [
  { id: 'pick', label: 'Pick' },
  { id: 'swing', label: 'Swing' },
  { id: 'set', label: 'Set' },
];

type ThreeNS = typeof import('three');

function canvasTexture(THREE: ThreeNS, draw: (ctx: CanvasRenderingContext2D, size: number) => void, size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function makeTextures(THREE: ThreeNS) {
  const ground = canvasTexture(THREE, (ctx, size) => {
    ctx.fillStyle = '#5c574e';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 1800; i += 1) {
      const shade = 90 + Math.floor(Math.random() * 50);
      ctx.fillStyle = `rgba(${shade},${shade - 8},${shade - 18},0.35)`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    ctx.strokeStyle = 'rgba(236, 232, 220, 0.28)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= size; i += size / 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(size * 0.18, size * 0.62, size * 0.22, size * 0.16);
  }, 1024);
  ground.repeat.set(8, 8);

  const mats = canvasTexture(THREE, (ctx, size) => {
    ctx.fillStyle = '#8a5a32';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 18) {
      ctx.fillStyle = y % 36 === 0 ? '#7a4e2b' : '#94643a';
      ctx.fillRect(0, y, size, 16);
      ctx.strokeStyle = 'rgba(60, 32, 16, 0.45)';
      ctx.beginPath();
      ctx.moveTo(0, y + 8);
      ctx.bezierCurveTo(size * 0.3, y + 4, size * 0.6, y + 14, size, y + 7);
      ctx.stroke();
    }
    ctx.fillStyle = '#cbd5e1';
    for (const [x, y] of [[28, 28], [size - 28, 28], [28, size - 28], [size - 28, size - 28]]) {
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 256);

  const facade = canvasTexture(THREE, (ctx, size) => {
    ctx.fillStyle = '#b7c0c8';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#8b969f';
    for (let y = 0; y < size; y += 64) {
      ctx.strokeRect(0, y, size, 64);
    }
    for (let y = 10; y < size; y += 64) {
      for (let x = 12; x < size; x += 72) {
        ctx.fillStyle = '#1e3a4c';
        ctx.fillRect(x, y, 48, 36);
        ctx.fillStyle = 'rgba(186, 230, 253, 0.35)';
        ctx.fillRect(x + 4, y + 4, 18, 28);
      }
    }
  }, 512);
  facade.repeat.set(3, 2);

  const roof = canvasTexture(THREE, (ctx, size) => {
    ctx.fillStyle = '#d6d3cd';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i += 1) {
      ctx.fillStyle = `rgba(120,116,108,${0.15 + Math.random() * 0.25})`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
  }, 256);

  const hazard = canvasTexture(THREE, (ctx, size) => {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#111827';
    for (let x = -size; x < size * 2; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 14, 0);
      ctx.lineTo(x + 14 - size, size);
      ctx.lineTo(x - size, size);
      ctx.fill();
    }
  }, 128);
  hazard.repeat.set(2, 1);

  return { ground, mats, facade, roof, hazard };
}

export function CraneScene3D({ config, calcs, camera, onCamera, onPhase, captureRef }: Props) {
  const hostRef = useRef<ComponentRef<typeof View>>(null);
  const apiRef = useRef<{
    setCamera: (preset: CameraPreset, animate?: boolean) => void;
    setFlags: (overlays: boolean, shadows: boolean) => void;
    capture: () => LiftSnapshots;
    dispose: () => void;
  } | null>(null);
  const [fallback, setFallback] = useState(Platform.OS !== 'web');
  const [overlays, setOverlays] = useState(true);
  const [shadows, setShadows] = useState(true);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setFallback(true);
      return;
    }
    const host = hostRef.current as unknown as HTMLElement | null;
    if (!host) return;
    let disposed = false;
    let frame = 0;
    void Promise.all([
      import('three'),
      import('three/examples/jsm/environments/RoomEnvironment.js'),
    ]).then(([THREE, room]) => {
      if (disposed) return;
      try {
        const width = host.clientWidth || 720;
        const height = 460;
        const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        host.innerHTML = '';
        host.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2('#d5e2ee', 0.0016);
        const view = new THREE.PerspectiveCamera(42, width / height, 0.2, 900);
        const textures = makeTextures(THREE);
        const pmrem = new THREE.PMREMGenerator(renderer);
        const env = pmrem.fromScene(new room.RoomEnvironment(), 0.04).texture;
        scene.environment = env;

        const sky = new THREE.Mesh(
          new THREE.SphereGeometry(420, 32, 16),
          new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthWrite: false,
            uniforms: {
              top: { value: new THREE.Color('#6ea8d8') },
              horizon: { value: new THREE.Color('#e7eef5') },
              sunDir: { value: new THREE.Vector3(0.45, 0.72, 0.28).normalize() },
            },
            vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
            fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; varying vec3 vPos; void main(){ float h = clamp(normalize(vPos).y, 0.0, 1.0); vec3 col = mix(horizon, top, pow(h, 0.65)); float glow = pow(max(dot(normalize(vPos), sunDir), 0.0), 24.0); col += vec3(1.0, 0.92, 0.75) * glow * 0.55; gl_FragColor = vec4(col, 1.0); }',
          }),
        );
        scene.add(sky);

        const hemi = new THREE.HemisphereLight('#dbeafe', '#8a7355', 0.72);
        scene.add(hemi);
        const sun = new THREE.DirectionalLight('#fff4dd', 2.1);
        sun.position.set(70, 110, 40);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.camera.near = 10;
        sun.shadow.camera.far = 280;
        sun.shadow.camera.left = -90;
        sun.shadow.camera.right = 120;
        sun.shadow.camera.top = 90;
        sun.shadow.camera.bottom = -70;
        sun.shadow.bias = -0.00025;
        sun.shadow.normalBias = 0.035;
        scene.add(sun);
        const fill = new THREE.DirectionalLight('#c7dcff', 0.45);
        fill.position.set(-60, 40, -50);
        scene.add(fill);

        const root = new THREE.Group();
        scene.add(root);
        const overlayGroup = new THREE.Group();
        scene.add(overlayGroup);

        const paint = (color: string, extras: ConstructorParameters<typeof THREE.MeshStandardMaterial>[0] = {}) =>
          new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.28, envMapIntensity: 0.9, ...extras });
        const steel = paint('#9aa3ad', { metalness: 0.82, roughness: 0.28 });
        const chrome = paint('#e5e7eb', { metalness: 1, roughness: 0.12 });
        const rubber = paint('#1f2933', { metalness: 0.05, roughness: 0.86 });
        const glass = paint('#7dd3fc', { metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.38 });
        const yellow = paint('#eab308', { map: textures.hazard, roughness: 0.38, metalness: 0.22 });
        const body = paint('#f5c518', { roughness: 0.36, metalness: 0.25 });

        const add = (parent: THREE.Object3D, mesh: THREE.Mesh) => {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          parent.add(mesh);
          return mesh;
        };
        const box = (parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
          mesh.position.set(x, y, z);
          return add(parent, mesh);
        };
        const cyl = (parent: THREE.Object3D, rTop: number, rBot: number, h: number, material: THREE.Material, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y') => {
          const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 18), material);
          mesh.position.set(x, y, z);
          if (axis === 'x') mesh.rotation.z = Math.PI / 2;
          if (axis === 'z') mesh.rotation.x = Math.PI / 2;
          return add(parent, mesh);
        };

        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(280, 280),
          new THREE.MeshStandardMaterial({ map: textures.ground, roughness: 0.92, metalness: 0.02 }),
        );
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        root.add(ground);

        const buildingX = config.setbackFt + config.buildingDepthFt / 2;
        const facadeMat = new THREE.MeshStandardMaterial({ map: textures.facade, roughness: 0.7, metalness: 0.08 });
        box(root, config.buildingDepthFt, config.roofHeightFt, config.buildingWidthFt, facadeMat, buildingX, config.roofHeightFt / 2, 0);
        const roofMesh = box(root, config.buildingDepthFt - 1, 0.4, config.buildingWidthFt - 1, new THREE.MeshStandardMaterial({ map: textures.roof, roughness: 0.85 }), buildingX, config.roofHeightFt + 0.2, 0);
        roofMesh.castShadow = false;
        box(root, config.buildingDepthFt + 0.8, config.parapetHeightFt, config.buildingWidthFt + 0.8, steel, buildingX, config.roofHeightFt + config.parapetHeightFt / 2, 0);
        box(root, 8, 4, 6, paint('#64748b'), buildingX - 6, config.roofHeightFt + 2.4, -8);
        box(root, 5, 3, 4, paint('#475569'), buildingX + 8, config.roofHeightFt + 1.8, 10);
        box(root, 10, 0.3, 0.3, steel, buildingX, config.roofHeightFt + config.parapetHeightFt + 0.4, config.buildingWidthFt / 2 - 1);

        const carrier = new THREE.Group();
        root.add(carrier);
        box(carrier, 7.2, 1.1, 28, paint('#1e293b', { metalness: 0.55, roughness: 0.4 }), 0, 2.3, 0);
        box(carrier, 6.4, 3.4, 6.2, body, 0, 4.4, 10.2);
        box(carrier, 5.6, 1.8, 0.2, glass, 0, 5.1, 13.2);
        box(carrier, 0.2, 1.4, 3.2, glass, 3.2, 4.8, 10.2);
        box(carrier, 0.2, 1.4, 3.2, glass, -3.2, 4.8, 10.2);
        box(carrier, 6.6, 0.5, 1.1, yellow, 0, 2.5, 14.2);
        box(carrier, 0.3, 0.3, 0.3, paint('#fef08a', { emissive: '#fde68a', emissiveIntensity: 0.6 }), 2.2, 3.3, 13.3);
        box(carrier, 0.3, 0.3, 0.3, paint('#fef08a', { emissive: '#fde68a', emissiveIntensity: 0.6 }), -2.2, 3.3, 13.3);
        box(carrier, 0.15, 0.7, 0.4, steel, 3.5, 5.2, 11.4);
        box(carrier, 0.15, 0.7, 0.4, steel, -3.5, 5.2, 11.4);
        box(carrier, 1.2, 0.15, 0.8, steel, 3.6, 2.6, 8.4);
        box(carrier, 6.2, 2.2, 8, paint('#334155'), 0, 4.2, -8);
        cyl(carrier, 0.28, 0.28, 3.2, steel, 2.4, 6.2, -10);
        box(carrier, 6.4, 0.12, 7.2, paint('#94a3b8', { metalness: 0.7, roughness: 0.35 }), 0, 5.4, -8);
        for (const z of [9.2, 4.6, 0, -4.6, -9.2]) {
          for (const x of [-3.3, 3.3]) {
            cyl(carrier, 1.15, 1.15, 0.7, rubber, x, 1.15, z, 'x');
            cyl(carrier, 0.55, 0.55, 0.76, steel, x, 1.15, z, 'x');
            box(carrier, 1.6, 0.7, 2.4, paint('#0f172a'), x, 2.3, z);
          }
        }

        const pad = Math.max(2.2, Math.sqrt(config.padAreaSqFt));
        const ox = config.outriggerLengthFt / 2;
        const oz = config.outriggerWidthFt / 2;
        for (const [x, z] of [[ox, oz], [ox, -oz], [-ox, oz], [-ox, -oz]] as const) {
          const beam = box(root, Math.hypot(x, z), 0.5, 0.7, yellow, x / 2, 2.15, z / 2);
          beam.rotation.y = -Math.atan2(z, x);
          cyl(root, 0.28, 0.28, 2.2, chrome, x, 1.3, z);
          box(root, 1.5, 0.25, 1.5, steel, x, 0.28, z);
          const mat = box(root, pad, 0.45, pad, new THREE.MeshStandardMaterial({ map: textures.mats, roughness: 0.8 }), x, 0.22, z);
          mat.receiveShadow = true;
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(pad * 0.55, pad * 0.72, 28),
            new THREE.MeshBasicMaterial({ color: calcs.groundBearingPsf > 4000 ? '#dc2626' : '#16a34a', side: THREE.DoubleSide, transparent: true, opacity: 0.7 }),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(x, 0.48, z);
          overlayGroup.add(ring);
        }

        const turret = new THREE.Group();
        turret.position.y = 5.6;
        root.add(turret);
        cyl(turret, 2.4, 2.6, 0.45, steel, 0, 0.1, 0);
        box(turret, 7.2, 3.2, 6.4, body, -0.4, 1.9, 0);
        box(turret, 3.2, 2.8, 3.4, body, 2.4, 2.2, 2.3);
        box(turret, 2.6, 1.8, 0.15, glass, 2.4, 2.5, 4.05);
        box(turret, 0.15, 1.6, 2.6, glass, 4.05, 2.4, 2.3);
        box(turret, 0.8, 0.7, 0.8, paint('#111827'), 2.2, 1.5, 2.2);
        box(turret, 1.6, 0.15, 0.8, steel, 2.4, 1.15, 2.3);
        for (let i = 0; i < 4; i += 1) box(turret, 0.15, 0.7, 4.2, paint('#0f172a'), -3.2, 1.6 + i * 0.15, 0);
        for (let i = 0; i < 3; i += 1) box(turret, 2.2, 0.7, 5.4, paint('#1f2937', { metalness: 0.6 }), -5.2, 1.2 + i * 0.75, 0);
        box(turret, 2.3, 0.25, 5.5, yellow, -5.2, 3.4, 0);
        cyl(turret, 0.7, 0.7, 1.6, steel, -2.2, 2.2, -2.4, 'x');
        box(turret, 0.2, 1.4, 0.2, steel, 3.6, 3.4, 1.2);

        const boom = new THREE.Group();
        turret.add(boom);
        const sections = 4;
        for (let i = 0; i < sections; i += 1) {
          const length = config.boomLengthFt / sections;
          const thick = 1.7 - i * 0.22;
          const section = box(boom, length * 0.96, thick, thick, body, length * (i + 0.5), 0, 0);
          section.castShadow = true;
          box(boom, 0.35, thick + 0.15, thick + 0.15, steel, length * i + 0.2, 0, 0);
        }
        const cylBody = cyl(turret, 0.32, 0.38, 9, paint('#475569', { metalness: 0.6 }), 3.2, 1.2, 1.6);
        cylBody.rotation.z = Math.PI / 2.6;
        const rod = cyl(turret, 0.16, 0.16, 6, chrome, 6.4, 2.4, 1.6);
        rod.rotation.z = Math.PI / 2.6;
        box(boom, 1.6, 1.8, 2.2, steel, config.boomLengthFt + 0.4, 0, 0);
        for (const z of [-0.55, 0, 0.55]) cyl(boom, 0.42, 0.42, 0.28, steel, config.boomLengthFt + 0.4, 0, z, 'z');
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), paint('#ef4444', { emissive: '#ef4444', emissiveIntensity: 0.8 }));
        beacon.position.set(config.boomLengthFt + 1.1, 1.1, 0);
        boom.add(beacon);
        box(boom, config.boomLengthFt * 0.42, 0.35, 0.35, paint('#ca8a04'), config.boomLengthFt * 0.28, -1.3, 1.15);

        const hoist = new THREE.Group();
        turret.add(hoist);
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 8), paint('#d6d3d1', { metalness: 0.7, roughness: 0.35 }));
        hoist.add(rope);
        const hookBlock = new THREE.Group();
        hoist.add(hookBlock);
        box(hookBlock, 2.2, 2.4, 1.8, yellow, 0, 0, 0);
        cyl(hookBlock, 0.28, 0.28, 0.9, steel, 0, -0.2, 0, 'z');
        const hook = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.1, 8, 16, Math.PI * 1.4), steel);
        hook.position.set(0, -1.15, 0);
        hook.rotation.z = Math.PI;
        hookBlock.add(hook);
        const load = new THREE.Group();
        root.add(load);
        const beamSteel = paint('#8b95a1', { metalness: 0.62, roughness: 0.38 });
        box(load, 14, 0.28, 2.2, beamSteel, 0, 0.55, 0);
        box(load, 14, 1.5, 0.28, beamSteel, 0, -0.2, 0);
        box(load, 14, 0.28, 2.2, beamSteel, 0, -0.95, 0);
        box(load, 0.22, 1.8, 2.3, steel, 6.8, -0.2, 0);
        box(load, 0.22, 1.8, 2.3, steel, -6.8, -0.2, 0);
        const slingL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), paint('#7c2d12', { roughness: 0.7 }));
        const slingR = slingL.clone();
        hoist.add(slingL, slingR);

        const pickSlew = ((config.liftPhase === 'pick' ? config.slewDeg : 10) * Math.PI) / 180;
        const truck = new THREE.Group();
        truck.position.set(
          Math.cos(pickSlew) * config.radiusFt + Math.sin(pickSlew) * 4,
          0,
          -Math.sin(pickSlew) * config.radiusFt + Math.cos(pickSlew) * 4,
        );
        truck.rotation.y = pickSlew;
        root.add(truck);
        box(truck, 6, 3.2, 5.2, paint('#1d4ed8'), 0, 3.2, 8);
        box(truck, 5.4, 1.5, 0.15, glass, 0, 3.8, 10.6);
        box(truck, 7, 0.5, 22, paint('#78716c'), 0, 2.2, -4);
        for (let i = 0; i < 8; i += 1) box(truck, 6.6, 0.12, 2.2, new THREE.MeshStandardMaterial({ map: textures.mats, roughness: 0.85 }), 0, 2.5, -12 + i * 2.4);
        for (const z of [7, -2, -10]) {
          cyl(truck, 1, 1, 0.6, rubber, 3.2, 1, z, 'x');
          cyl(truck, 1, 1, 0.6, rubber, -3.2, 1, z, 'x');
        }

        const coneMat = paint('#f97316', { roughness: 0.5 });
        for (let i = 0; i < 12; i += 1) {
          const a = (i / 12) * Math.PI * 2;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4, 10), coneMat);
          cone.position.set(Math.cos(a) * (config.radiusFt + 4), 0.7, Math.sin(a) * (config.radiusFt + 4));
          cone.castShadow = true;
          root.add(cone);
        }

        const dashed = (radius: number, color: string) => {
          const pts: THREE.Vector3[] = [];
          for (let i = 0; i <= 96; i += 1) {
            if (i % 2 === 0) continue;
            const a = (i / 96) * Math.PI * 2;
            pts.push(new THREE.Vector3(Math.cos(a) * radius, 0.08, Math.sin(a) * radius));
          }
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          overlayGroup.add(new THREE.LineSegments(geo, new THREE.LineDashedMaterial({ color, dashSize: 1.4, gapSize: 0.8 })));
        };
        dashed(config.radiusFt, '#ea580c');
        dashed(12, '#334155');
        const tape = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(buildingX, 0.1, 0)]),
          new THREE.LineBasicMaterial({ color: '#0f766e' }),
        );
        overlayGroup.add(tape);
        const compass = canvasTexture(THREE, (ctx, size) => {
          ctx.clearRect(0, 0, size, size);
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(size / 2, size / 2, size * 0.38, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 42px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('N', size / 2, 48);
          ctx.fillText('S', size / 2, size - 24);
          ctx.fillText('E', size - 36, size / 2 + 12);
          ctx.fillText('W', 36, size / 2 + 12);
        }, 256);
        const rose = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ map: compass, transparent: true }));
        rose.rotation.x = -Math.PI / 2;
        rose.position.set(-28, 0.06, -22);
        overlayGroup.add(rose);

        const orbit = { theta: 0.85, phi: 1.02, radius: 118, target: new THREE.Vector3(buildingX * 0.35, 14, 0) };
        const goal = { ...orbit, target: orbit.target.clone() };
        let animating = false;

        function applyCamera() {
          view.position.set(
            orbit.target.x + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta),
            orbit.target.y + orbit.radius * Math.cos(orbit.phi),
            orbit.target.z + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta),
          );
          view.lookAt(orbit.target);
        }

        const tipHeight = 8 + config.boomLengthFt * Math.sin((calcs.boomAngleDeg * Math.PI) / 180);
        const frameRadius = Math.max(150, tipHeight * 2.4, config.boomLengthFt * 2.1, buildingX + config.buildingDepthFt);

        function presetPose(preset: CameraPreset) {
          const target = new THREE.Vector3(buildingX * 0.22, Math.max(16, tipHeight * 0.38), 0);
          if (preset === 'iso') return { theta: 0.95 + Math.PI, phi: 1.05, radius: frameRadius * 1.05, target };
          if (preset === 'crane') return { theta: Math.PI + 0.55, phi: 1.12, radius: Math.max(140, tipHeight * 2.15), target: new THREE.Vector3(0, tipHeight * 0.38, 0) };
          if (preset === 'roof') return { theta: 1.2 + Math.PI, phi: 0.95, radius: Math.max(160, tipHeight * 2.3), target: new THREE.Vector3(buildingX * 0.4, tipHeight * 0.35, 0) };
          if (preset === 'top') return { theta: 0.2, phi: 0.1, radius: frameRadius * 1.15, target: new THREE.Vector3(buildingX * 0.3, 0, 0) };
          if (preset === 'side') return { theta: Math.PI / 2 + Math.PI, phi: 1.22, radius: frameRadius * 1.05, target };
          return { theta: (config.slewDeg * Math.PI) / 180 + 0.4, phi: 1.22, radius: 22, target: new THREE.Vector3(2, 10, 0) };
        }

        function setCamera(preset: CameraPreset, animate = true) {
          const pose = presetPose(preset);
          goal.theta = pose.theta;
          goal.phi = pose.phi;
          goal.radius = pose.radius;
          goal.target.copy(pose.target);
          if (!animate) {
            orbit.theta = goal.theta;
            orbit.phi = goal.phi;
            orbit.radius = goal.radius;
            orbit.target.copy(goal.target);
            animating = false;
            applyCamera();
            renderer.render(scene, view);
          } else animating = true;
        }

        function poseRig() {
          const angle = (calcs.boomAngleDeg * Math.PI) / 180;
          turret.rotation.y = (config.slewDeg * Math.PI) / 180;
          boom.rotation.z = angle;
          boom.position.set(1.5, 2.2, 0);
          const tip = new THREE.Vector3(
            1.5 + Math.cos(angle) * (config.boomLengthFt + 0.6),
            2.2 + Math.sin(angle) * (config.boomLengthFt + 0.6),
            0,
          );
          const hookY = Math.max(3, config.loadHeightFt);
          const drop = Math.max(2, tip.y - hookY);
          rope.scale.y = drop;
          rope.position.set(tip.x, tip.y - drop / 2, 0);
          hookBlock.position.set(tip.x, hookY + 1.2, 0);
          if (config.liftPhase === 'pick') {
            load.position.set(
              truck.position.x - Math.sin(truck.rotation.y) * 4,
              3.7,
              truck.position.z - Math.cos(truck.rotation.y) * 4,
            );
            load.rotation.y = truck.rotation.y;
          } else {
            const worldTip = tip.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turret.rotation.y);
            load.position.set(worldTip.x, hookY - 2.1, worldTip.z);
            load.rotation.y = turret.rotation.y;
          }
          const slingLen = 4.2;
          const half = Math.cos((config.slingAngleDeg * Math.PI) / 180) * slingLen;
          slingL.scale.y = slingLen;
          slingR.scale.y = slingLen;
          slingL.position.set(tip.x, hookY - 0.2, -half / 2);
          slingR.position.set(tip.x, hookY - 0.2, half / 2);
          slingL.rotation.x = 0.35;
          slingR.rotation.x = -0.35;
        }

        poseRig();
        setCamera(camera, false);

        const canvas = renderer.domElement;
        canvas.style.width = '100%';
        canvas.style.height = `${height}px`;
        canvas.style.touchAction = 'none';
        canvas.style.display = 'block';
        let dragging = false;
        let lastX = 0;
        let lastY = 0;
        canvas.onpointerdown = (event) => {
          dragging = true;
          animating = false;
          lastX = event.clientX;
          lastY = event.clientY;
        };
        canvas.onpointerup = () => {
          dragging = false;
        };
        canvas.onpointermove = (event) => {
          if (!dragging) return;
          orbit.theta -= (event.clientX - lastX) * 0.008;
          orbit.phi = Math.min(1.48, Math.max(0.08, orbit.phi + (event.clientY - lastY) * 0.008));
          lastX = event.clientX;
          lastY = event.clientY;
        };
        canvas.onwheel = (event) => {
          event.preventDefault();
          orbit.radius = Math.min(320, Math.max(16, orbit.radius + event.deltaY * 0.08));
        };

        const tick = () => {
          if (disposed) return;
          if (animating) {
            orbit.theta += (goal.theta - orbit.theta) * 0.12;
            orbit.phi += (goal.phi - orbit.phi) * 0.12;
            orbit.radius += (goal.radius - orbit.radius) * 0.12;
            orbit.target.lerp(goal.target, 0.12);
            if (Math.abs(goal.radius - orbit.radius) < 0.2) animating = false;
          }
          applyCamera();
          renderer.render(scene, view);
          frame = requestAnimationFrame(tick);
        };
        tick();

        apiRef.current = {
          setCamera,
          setFlags: (showOverlays, showShadows) => {
            overlayGroup.visible = showOverlays;
            renderer.shadowMap.enabled = showShadows;
            sun.castShadow = showShadows;
          },
          capture: () => {
            const prevW = host.clientWidth || width;
            const prevH = height;
            renderer.setSize(1200, 750, false);
            view.aspect = 1200 / 750;
            view.updateProjectionMatrix();
            const shots: LiftSnapshots = {};
            for (const preset of ['iso', 'top', 'side', 'roof'] as const) {
              setCamera(preset, false);
              renderer.render(scene, view);
              shots[preset] = canvas.toDataURL('image/jpeg', 0.92);
            }
            renderer.setSize(prevW, prevH, false);
            view.aspect = prevW / prevH;
            view.updateProjectionMatrix();
            setCamera(camera, false);
            canvas.style.width = '100%';
            canvas.style.height = `${prevH}px`;
            return shots;
          },
          dispose: () => {
            cancelAnimationFrame(frame);
            scene.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              mesh.geometry?.dispose?.();
              const material = mesh.material;
              if (Array.isArray(material)) material.forEach((item) => item.dispose());
              else material?.dispose?.();
            });
            Object.values(textures).forEach((texture) => texture.dispose());
            compass.dispose();
            env.dispose();
            pmrem.dispose();
            renderer.dispose();
            host.innerHTML = '';
          },
        };
        if (captureRef) captureRef.current = () => apiRef.current?.capture() ?? {};
        apiRef.current.setFlags(overlays, shadows);
      } catch (error) {
        console.error(error);
        setFallback(true);
      }
    }).catch((error) => {
      console.error(error);
      setFallback(true);
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      apiRef.current?.dispose();
      apiRef.current = null;
    };
  }, [config, calcs, captureRef]);

  useEffect(() => {
    apiRef.current?.setCamera(camera, true);
  }, [camera]);

  useEffect(() => {
    apiRef.current?.setFlags(overlays, shadows);
  }, [overlays, shadows]);

  const chip = (active: boolean) => ({
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: active ? theme.blue : theme.white,
    borderWidth: 1,
    borderColor: theme.line,
  });

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CAMERAS.map((item) => (
          <Pressable key={item.id} testID={`lift-camera-${item.id}`} onPress={() => onCamera(item.id)} style={chip(camera === item.id)}>
            <Text style={{ color: camera === item.id ? theme.white : theme.ink, fontWeight: '700' }}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {PHASES.map((item) => (
          <Pressable key={item.id} testID={`lift-scene-phase-${item.id}`} onPress={() => onPhase?.(item.id)} style={chip(config.liftPhase === item.id)}>
            <Text style={{ color: config.liftPhase === item.id ? theme.white : theme.ink, fontWeight: '700' }}>{item.label}</Text>
          </Pressable>
        ))}
        <Pressable testID="lift-overlays" onPress={() => setOverlays((value) => !value)} style={chip(overlays)}>
          <Text style={{ color: overlays ? theme.white : theme.ink, fontWeight: '700' }}>Overlays</Text>
        </Pressable>
        <Pressable testID="lift-shadows" onPress={() => setShadows((value) => !value)} style={chip(shadows)}>
          <Text style={{ color: shadows ? theme.white : theme.ink, fontWeight: '700' }}>Sun / Shadows</Text>
        </Pressable>
      </View>
      {fallback ? <ElevationFallback config={config} calcs={calcs} /> : <View ref={hostRef} testID="lift-scene" style={{ height: 460, borderRadius: 12, overflow: 'hidden', backgroundColor: '#dbe7f2' }} />}
    </View>
  );
}

function ElevationFallback({ config, calcs }: { config: LiftPlanConfig; calcs: LiftPlanCalcs }) {
  const angle = (calcs.boomAngleDeg * Math.PI) / 180;
  const tipX = 80 + config.boomLengthFt * Math.cos(angle) * 2;
  const tipY = 220 - config.boomLengthFt * Math.sin(angle) * 2;
  return (
    <View testID="lift-scene-fallback" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 8 }}>
      <Text style={{ color: theme.muted, marginBottom: 6 }}>2D elevation · boom {calcs.boomAngleDeg.toFixed(1)}°</Text>
      <View style={{ height: 240, backgroundColor: '#E8EEF6', overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 16, backgroundColor: '#D5DDD2' }} />
        <View style={{ position: 'absolute', left: 80 + config.setbackFt, bottom: 16, width: Math.max(24, config.buildingDepthFt), height: config.roofHeightFt * 2, backgroundColor: '#94A3B8' }} />
        <View style={{ position: 'absolute', left: 48, bottom: 16, width: 36, height: 14, backgroundColor: '#1E3A8A' }} />
        <View style={{ position: 'absolute', left: tipX - 10, bottom: 12 + config.loadHeightFt, width: 20, height: 12, backgroundColor: '#0F766E' }} />
        <View style={{ position: 'absolute', left: tipX, bottom: 16 + config.loadHeightFt, width: 2, height: Math.max(8, 200 - tipY), backgroundColor: '#111827' }} />
      </View>
    </View>
  );
}
