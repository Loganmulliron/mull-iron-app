import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import type { LiftPlanCalcs, LiftPlanConfig } from '../../../shared/liftPlan';
import { theme } from '@/lib/theme';

export type CameraPreset = 'iso' | 'crane' | 'roof' | 'top' | 'side';
export type LiftSnapshots = Partial<Record<'iso' | 'top' | 'side' | 'roof', string>>;

type Props = {
  config: LiftPlanConfig;
  calcs: LiftPlanCalcs;
  camera: CameraPreset;
  onCamera: (camera: CameraPreset) => void;
  captureRef?: { current: null | (() => LiftSnapshots) };
};

const CAMERAS: { id: CameraPreset; label: string }[] = [
  { id: 'iso', label: 'Iso' },
  { id: 'crane', label: 'Crane' },
  { id: 'roof', label: 'Roof' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
];

export function CraneScene3D({ config, calcs, camera, onCamera, captureRef }: Props) {
  const hostRef = useRef<ComponentRef<typeof View>>(null);
  const apiRef = useRef<{ setCamera: (preset: CameraPreset) => void; capture: () => LiftSnapshots; dispose: () => void } | null>(null);
  const [fallback, setFallback] = useState(Platform.OS !== 'web');

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setFallback(true);
      return;
    }
    const host = hostRef.current as unknown as HTMLElement | null;
    if (!host) return;
    let disposed = false;
    void import('three').then((THREE) => {
      if (disposed) return;
      try {
        const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        renderer.setSize(host.clientWidth || 640, 360);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        host.innerHTML = '';
        host.appendChild(renderer.domElement);
        const scene = new THREE.Scene();
        scene.background = new THREE.Color('#E8EEF6');
        const view = new THREE.PerspectiveCamera(45, (host.clientWidth || 640) / 360, 0.1, 800);
        const orbit = { theta: 0.8, phi: 1.05, radius: 120, target: new THREE.Vector3(10, 12, 0) };

        function applyCamera() {
          const { theta, phi, radius, target } = orbit;
          view.position.set(
            target.x + radius * Math.sin(phi) * Math.cos(theta),
            target.y + radius * Math.cos(phi),
            target.z + radius * Math.sin(phi) * Math.sin(theta),
          );
          view.lookAt(target);
        }

        function setCamera(preset: CameraPreset) {
          if (preset === 'iso') Object.assign(orbit, { theta: 0.8, phi: 1.05, radius: 120 });
          if (preset === 'crane') Object.assign(orbit, { theta: 0.2, phi: 1.2, radius: 70 });
          if (preset === 'roof') Object.assign(orbit, { theta: 1.4, phi: 0.7, radius: 90 });
          if (preset === 'top') Object.assign(orbit, { theta: 0, phi: 0.12, radius: 140 });
          if (preset === 'side') Object.assign(orbit, { theta: Math.PI / 2, phi: 1.35, radius: 120 });
          applyCamera();
          renderer.render(scene, view);
        }

        function box(w: number, h: number, d: number, color: string, x: number, y: number, z: number) {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
          mesh.position.set(x, y, z);
          scene.add(mesh);
          return mesh;
        }

        function build() {
          while (scene.children.length) scene.remove(scene.children[0]);
          scene.add(new THREE.AmbientLight(0xffffff, 0.7));
          const sun = new THREE.DirectionalLight(0xffffff, 0.8);
          sun.position.set(40, 80, 20);
          scene.add(sun);
          const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshLambertMaterial({ color: '#D5DDD2' }));
          ground.rotation.x = -Math.PI / 2;
          scene.add(ground);

          const ring = (radius: number, color: string) => {
            const curve = new THREE.EllipseCurve(0, 0, radius, radius, 0, Math.PI * 2, false, 0);
            const points = curve.getPoints(64).map((point) => new THREE.Vector3(point.x, 0.05, point.y));
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color })));
          };
          ring(config.radiusFt, '#C2410C');
          ring(config.boomLengthFt, '#64748B');

          box(16, 0.2, 12, '#F59E0B', -18, 0.1, 16);
          const buildingX = config.setbackFt + config.buildingDepthFt / 2;
          box(config.buildingDepthFt, config.roofHeightFt, config.buildingWidthFt, '#94A3B8', buildingX, config.roofHeightFt / 2, 0);
          box(config.buildingDepthFt + 1, config.parapetHeightFt, config.buildingWidthFt + 1, '#475569', buildingX, config.roofHeightFt + config.parapetHeightFt / 2, 0);

          box(8, 3, 18, '#1E3A8A', 0, 2.2, 0);
          const pad = Math.sqrt(config.padAreaSqFt);
          const ox = config.outriggerLengthFt / 2;
          const oz = config.outriggerWidthFt / 2;
          for (const [x, z] of [[ox, oz], [ox, -oz], [-ox, oz], [-ox, -oz]] as const) {
            box(1, 1, 1, '#334155', x, 0.6, z);
            box(pad, 0.4, pad, '#78716C', x, 0.2, z);
          }

          const turret = new THREE.Group();
          turret.rotation.y = (config.slewDeg * Math.PI) / 180;
          scene.add(turret);
          const cab = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 5), new THREE.MeshLambertMaterial({ color: '#FACC15' }));
          cab.position.set(0, 5.5, 0);
          turret.add(cab);
          const cw = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 6), new THREE.MeshLambertMaterial({ color: '#111827' }));
          cw.position.set(-5, 5, 0);
          turret.add(cw);

          const angle = (calcs.boomAngleDeg * Math.PI) / 180;
          const boom = new THREE.Mesh(new THREE.BoxGeometry(config.boomLengthFt, 1.2, 1.2), new THREE.MeshLambertMaterial({ color: '#EAB308' }));
          boom.position.set((config.boomLengthFt / 2) * Math.cos(angle), 7 + (config.boomLengthFt / 2) * Math.sin(angle), 0);
          boom.rotation.z = angle;
          turret.add(boom);
          const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 10, 10), new THREE.MeshLambertMaterial({ color: '#64748B' }));
          cyl.position.set(4, 8, 1.4);
          cyl.rotation.z = Math.PI / 3;
          turret.add(cyl);

          const tipX = config.boomLengthFt * Math.cos(angle);
          const tipY = 7 + config.boomLengthFt * Math.sin(angle);
          const hookY = Math.max(2, config.loadHeightFt);
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(tipX, tipY, 0), new THREE.Vector3(tipX, hookY + 2, 0)]),
            new THREE.LineBasicMaterial({ color: '#111827' }),
          );
          turret.add(line);
          const hook = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), new THREE.MeshLambertMaterial({ color: '#B91C1C' }));
          hook.position.set(tipX, hookY + 1.4, 0);
          turret.add(hook);
          const load = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 3), new THREE.MeshLambertMaterial({ color: '#0F766E' }));
          load.position.set(tipX, hookY - 1, 0);
          turret.add(load);
          for (const z of [-1.2, 1.2]) {
            turret.add(new THREE.Line(
              new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(tipX, hookY + 0.6, 0), new THREE.Vector3(tipX, hookY + 0.4, z)]),
              new THREE.LineBasicMaterial({ color: '#7C2D12' }),
            ));
          }
        }

        let dragging = false;
        let lastX = 0;
        let lastY = 0;
        const canvas = renderer.domElement;
        canvas.style.width = '100%';
        canvas.style.height = '360px';
        canvas.style.touchAction = 'none';
        canvas.onpointerdown = (event) => {
          dragging = true;
          lastX = event.clientX;
          lastY = event.clientY;
        };
        canvas.onpointerup = () => {
          dragging = false;
        };
        canvas.onpointermove = (event) => {
          if (!dragging) return;
          orbit.theta -= (event.clientX - lastX) * 0.01;
          orbit.phi = Math.min(1.45, Math.max(0.12, orbit.phi + (event.clientY - lastY) * 0.01));
          lastX = event.clientX;
          lastY = event.clientY;
          applyCamera();
          renderer.render(scene, view);
        };
        canvas.onwheel = (event) => {
          event.preventDefault();
          orbit.radius = Math.min(220, Math.max(30, orbit.radius + event.deltaY * 0.08));
          applyCamera();
          renderer.render(scene, view);
        };

        build();
        setCamera(camera);
        apiRef.current = {
          setCamera,
          capture: () => {
            const shots: LiftSnapshots = {};
            for (const preset of ['iso', 'top', 'side', 'roof'] as const) {
              setCamera(preset);
              shots[preset] = canvas.toDataURL('image/jpeg', 0.86);
            }
            setCamera(camera);
            return shots;
          },
          dispose: () => {
            renderer.dispose();
            host.innerHTML = '';
          },
        };
        if (captureRef) captureRef.current = () => apiRef.current?.capture() ?? {};
      } catch {
        setFallback(true);
      }
    }).catch(() => setFallback(true));
    return () => {
      disposed = true;
      apiRef.current?.dispose();
      apiRef.current = null;
    };
  }, [config, calcs, camera, captureRef]);

  useEffect(() => {
    apiRef.current?.setCamera(camera);
  }, [camera]);

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CAMERAS.map((item) => (
          <Pressable key={item.id} testID={`lift-camera-${item.id}`} onPress={() => onCamera(item.id)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: camera === item.id ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
            <Text style={{ color: camera === item.id ? theme.white : theme.ink, fontWeight: '700' }}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      {fallback ? <ElevationFallback config={config} calcs={calcs} /> : <View ref={hostRef} testID="lift-scene" style={{ height: 360, borderRadius: 12, overflow: 'hidden', backgroundColor: '#E8EEF6' }} />}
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
        <View style={{ position: 'absolute', left: 76 + config.setbackFt, bottom: 16 + config.roofHeightFt * 2, width: Math.max(28, config.buildingDepthFt + 8), height: Math.max(4, config.parapetHeightFt * 2), backgroundColor: '#475569' }} />
        <View style={{ position: 'absolute', left: 48, bottom: 16, width: 36, height: 14, backgroundColor: '#1E3A8A' }} />
        <View style={{ position: 'absolute', left: 78, bottom: 28, width: Math.max(20, tipX - 80), height: 4, backgroundColor: '#CA8A04', transform: [{ rotate: `${-calcs.boomAngleDeg}deg` }] }} />
        <View style={{ position: 'absolute', left: tipX, bottom: 16 + config.loadHeightFt, width: 2, height: Math.max(8, 200 - tipY), backgroundColor: '#111827' }} />
        <View style={{ position: 'absolute', left: tipX - 10, bottom: 12 + config.loadHeightFt, width: 20, height: 12, backgroundColor: '#0F766E' }} />
      </View>
    </View>
  );
}
