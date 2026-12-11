import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AppearanceConfig, VoiceState } from '../types/ayat.ts';
import { VxeOrb } from './VxeOrb.tsx';

interface VxeCore3DProps {
  voiceState: VoiceState;
  audioLevel: number;
  appearance: AppearanceConfig;
  height?: number;
  telemetry?: { cpuPercent?: number; ramPercent?: number; isSample?: boolean };
}

const STATE_PALETTE: Record<
  VoiceState,
  { core: number; ring: number; glow: number; speed: number; label: string }
> = {
  idle: { core: 0x22d3ee, ring: 0x38bdf8, glow: 0x06b6d4, speed: 0.45, label: 'IDLE' },
  listening: { core: 0x38bdf8, ring: 0x22d3ee, glow: 0x0ea5e9, speed: 1.35, label: 'LISTENING' },
  thinking: { core: 0xa78bfa, ring: 0x818cf8, glow: 0x7c3aed, speed: 1.75, label: 'THINKING' },
  speaking: { core: 0x34d399, ring: 0x22d3ee, glow: 0x10b981, speed: 1.5, label: 'SPEAKING' },
  interrupting: { core: 0xfbbf24, ring: 0xf59e0b, glow: 0xd97706, speed: 2.8, label: 'BARGE-IN' },
  executing: { core: 0x60a5fa, ring: 0x818cf8, glow: 0x3b82f6, speed: 1.9, label: 'EXECUTING' },
  completed: { core: 0x34d399, ring: 0x6ee7b7, glow: 0x059669, speed: 0.7, label: 'COMPLETED' },
  recovering: { core: 0xf59e0b, ring: 0xfbbf24, glow: 0xd97706, speed: 1.1, label: 'RECOVERING' },
  error: { core: 0xf43f5e, ring: 0xfb7185, glow: 0xe11d48, speed: 0.9, label: 'ERROR' },
  offline: { core: 0x64748b, ring: 0x475569, glow: 0x334155, speed: 0.18, label: 'OFFLINE' },
  reconnecting: { core: 0x38bdf8, ring: 0xa78bfa, glow: 0x6366f1, speed: 1.25, label: 'RECONNECTING' },
};

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
    return /swiftshader|llvmpipe|software|mesa offscreen|angle.*swiftshader/.test(renderer);
  } catch {
    return false;
  }
}

export function VxeCore3D({
  voiceState,
  audioLevel,
  appearance,
  height = 240,
  telemetry,
}: VxeCore3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ voiceState, audioLevel, appearance });
  const [fallback2d, setFallback2d] = useState(false);

  stateRef.current = { voiceState, audioLevel, appearance };

  useEffect(() => {
    if (appearance.reducedMotion) return;
    const host = containerRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallback2d(true);
      return;
    }

    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareGl(gl);

    if (isSoftwareGl) {
      renderer.dispose();
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          alpha: true,
          powerPreference: 'default',
        });
      } catch {
        setFallback2d(true);
        return;
      }
    }

    const width = Math.max(host.clientWidth || 280, 200);
    const canvasHeight = height;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(width, canvasHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = `${canvasHeight}px`;
    renderer.domElement.style.cursor = 'grab';
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / canvasHeight, 0.1, 40);
    camera.position.set(0, 0.25, 5.2);
    camera.lookAt(0, 0, 0);

    // Physical environment reflections via PMREMGenerator + RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    // Lighting rig: warm key + cool hemisphere fill + subtle rim
    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 1.1);
    scene.add(hemiLight);
    const keyLight = new THREE.DirectionalLight(0xfff1e0, 2.2);
    keyLight.position.set(4, 5, 4);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x38bdf8, 4.5, 14);
    rimLight.position.set(-3.2, -1.8, 2.6);
    scene.add(rimLight);

    // Composite 8-part AYAT 3D Core Assembly
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Inner neural plasma core
    const coreGeo = new THREE.IcosahedronGeometry(0.68, 2);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.4,
      roughness: 0.22,
      metalness: 0.4,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    rootGroup.add(coreMesh);

    // 2. Faceted optical crystal containment shell
    const shellGeo = new THREE.IcosahedronGeometry(0.98, 1);
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      metalness: 0.85,
      roughness: 0.18,
      wireframe: true,
      transparent: true,
      opacity: 0.55,
    });
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    rootGroup.add(shellMesh);

    // 3. Primary brushed-titanium meridian gimbal ring
    const ring1Geo = new THREE.TorusGeometry(1.32, 0.036, 16, 72);
    const ring1Mat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
      metalness: 0.92,
      roughness: 0.24,
    });
    const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1.rotation.x = Math.PI * 0.36;
    rootGroup.add(ring1);

    // 4. Secondary counter-rotating orbital gimbal ring
    const ring2Geo = new THREE.TorusGeometry(1.52, 0.024, 16, 72);
    const ring2Mat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      emissive: 0x818cf8,
      emissiveIntensity: 0.4,
      metalness: 0.88,
      roughness: 0.28,
    });
    const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2.rotation.y = Math.PI * 0.28;
    ring2.rotation.x = -Math.PI * 0.24;
    rootGroup.add(ring2);

    // 5. Outer precision halo ring
    const ring3Geo = new THREE.TorusGeometry(1.74, 0.015, 12, 84);
    const ring3Mat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.65,
      metalness: 0.7,
      roughness: 0.3,
      transparent: true,
      opacity: 0.72,
    });
    const ring3 = new THREE.Mesh(ring3Geo, ring3Mat);
    ring3.rotation.x = Math.PI * 0.5;
    rootGroup.add(ring3);

    // 6. Equatorial telemetry tick markers (InstancedMesh: 36 precision ticks)
    const tickCount = 36;
    const tickGeo = new THREE.BoxGeometry(0.022, 0.022, 0.09);
    const tickMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.6,
      metalness: 0.8,
      roughness: 0.25,
    });
    const tickMesh = new THREE.InstancedMesh(tickGeo, tickMat, tickCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tickCount; i += 1) {
      const a = (i / tickCount) * Math.PI * 2;
      const r = 1.74;
      dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      dummy.rotation.set(0, -a + Math.PI / 2, 0);
      dummy.scale.set(1, i % 3 === 0 ? 1.5 : 1, i % 3 === 0 ? 1.4 : 0.85);
      dummy.updateMatrix();
      tickMesh.setMatrixAt(i, dummy.matrix);
    }
    tickMesh.instanceMatrix.needsUpdate = true;
    rootGroup.add(tickMesh);

    // 7. Polar energy beacons (north & south)
    const beaconGeo = new THREE.OctahedronGeometry(0.09, 0);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.5,
      metalness: 0.7,
      roughness: 0.2,
    });
    const northBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    northBeacon.position.set(0, 1.24, 0);
    const southBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    southBeacon.position.set(0, -1.24, 0);
    rootGroup.add(northBeacon, southBeacon);

    // 8. Orbital neural energy motes (InstancedMesh: 40 motes)
    const moteCount = 40;
    const moteGeo = new THREE.SphereGeometry(0.028, 8, 8);
    const moteMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.3,
    });
    const motesMesh = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const moteSeeds = Array.from({ length: moteCount }, (_, i) => ({
      radius: 1.2 + (i % 7) * 0.11,
      angle: (i / moteCount) * Math.PI * 2,
      speed: 0.35 + (i % 5) * 0.14,
      tilt: ((i % 9) - 4) * 0.18,
    }));
    rootGroup.add(motesMesh);

    // Interactive pointer tilt / drag
    let pointerDown = false;
    let targetRotX = 0.12;
    let targetRotY = 0;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDown = true;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer?.domElement.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDown) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetRotY += dx * 0.008;
      targetRotX = Math.max(-0.9, Math.min(0.9, targetRotX + dy * 0.008));
    };
    const onPointerUp = () => {
      pointerDown = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);

    // ResizeObserver for crisp layout adaptation
    const ro = new ResizeObserver((entries) => {
      if (!renderer) return;
      const w = Math.max(Math.floor(entries[0]?.contentRect.width || 280), 200);
      camera.aspect = w / canvasHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(w, canvasHeight);
    });
    ro.observe(host);

    const targetCoreColor = new THREE.Color();
    const targetRingColor = new THREE.Color();
    let elapsed = 0;
    let lastTime = performance.now();
    let rafId = 0;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      if (isSoftwareGl) {
        timeoutId = setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(cb);
        }, 90);
      } else {
        rafId = requestAnimationFrame(cb);
      }
    };

    const tick = () => {
      if (disposed || !renderer) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const { voiceState: st, audioLevel: level, appearance: app } = stateRef.current;
      const palette = STATE_PALETTE[st] ?? STATE_PALETTE.idle;
      const audioBoost = app.audioReactive ? Math.min(Math.max(level, 0), 1) : 0;

      elapsed += dt * (palette.speed + audioBoost * 1.4);

      targetCoreColor.setHex(palette.core);
      targetRingColor.setHex(palette.ring);

      coreMat.emissive.lerp(targetCoreColor, 0.08);
      coreMat.emissiveIntensity =
        (app.glowIntensity === 'high' ? 1.85 : app.glowIntensity === 'low' ? 0.95 : 1.35) +
        Math.sin(elapsed * 2.4) * 0.25 +
        audioBoost * 0.9;

      ring1Mat.emissive.lerp(targetRingColor, 0.08);
      ring3Mat.emissive.lerp(targetCoreColor, 0.08);
      tickMat.emissive.lerp(targetRingColor, 0.08);
      beaconMat.emissive.lerp(targetCoreColor, 0.08);
      rimLight.color.lerp(targetCoreColor, 0.08);

      const pulse = 1 + Math.sin(elapsed * 2.2) * 0.045 + audioBoost * 0.18;
      coreMesh.scale.setScalar(pulse);
      coreMesh.rotation.y += dt * 0.55 * palette.speed;
      coreMesh.rotation.x += dt * 0.25 * palette.speed;

      shellMesh.rotation.y -= dt * 0.42 * palette.speed;
      shellMesh.rotation.z += dt * 0.18 * palette.speed;

      ring1.rotation.z += dt * 0.65 * palette.speed;
      ring1.rotation.y += dt * 0.22 * palette.speed;
      ring2.rotation.z -= dt * 0.5 * palette.speed;
      ring2.rotation.x += dt * 0.28 * palette.speed;
      ring3.rotation.z += dt * 0.2 * palette.speed;
      tickMesh.rotation.y -= dt * 0.16 * palette.speed;

      northBeacon.rotation.y += dt * 1.4;
      southBeacon.rotation.y -= dt * 1.4;

      motesMesh.visible = app.particlesEnabled;
      if (app.particlesEnabled) {
        for (let i = 0; i < moteCount; i += 1) {
          const s = moteSeeds[i];
          const a = s.angle + elapsed * s.speed;
          const r = s.radius + audioBoost * 0.15;
          dummy.position.set(
            Math.cos(a) * r,
            Math.sin(a * 1.3 + s.tilt) * 0.55,
            Math.sin(a) * r,
          );
          dummy.scale.setScalar(0.85 + Math.sin(elapsed * 3 + i) * 0.25);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          motesMesh.setMatrixAt(i, dummy.matrix);
        }
        motesMesh.instanceMatrix.needsUpdate = true;
      }

      if (!pointerDown) {
        targetRotY += dt * 0.12;
      }
      rootGroup.rotation.x += (targetRotX - rootGroup.rotation.x) * 0.08;
      rootGroup.rotation.y += (targetRotY - rootGroup.rotation.y) * 0.08;

      renderer.render(scene, camera);
      afterDraw(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (timeoutId) clearTimeout(timeoutId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
      envTarget.dispose();
      renderer?.dispose();
      host.innerHTML = '';
    };
  }, [appearance.reducedMotion, height]);

  if (appearance.reducedMotion || fallback2d) {
    return (
      <VxeOrb
        voiceState={voiceState}
        audioLevel={audioLevel}
        appearance={appearance}
        size={Math.min(height, 210)}
        telemetry={telemetry}
      />
    );
  }

  const palette = STATE_PALETTE[voiceState] ?? STATE_PALETTE.idle;

  return (
    <div className="relative w-full flex flex-col items-center">
      <div
        ref={containerRef}
        aria-label={`AYAT 3D Neural Core — ${palette.label}`}
        className="w-full overflow-hidden rounded-lg"
        style={{ height }}
      />
      <div className="mt-1 flex items-center gap-3 text-[11px] font-mono text-slate-400">
        <span className="text-cyan-300 font-semibold">{palette.label}</span>
        <span>·</span>
        <span>3D WebGL Core · Drag to Orbit</span>
        {telemetry?.cpuPercent !== undefined && (
          <>
            <span>·</span>
            <span className="tabular-nums">
              CPU {telemetry.cpuPercent}% / RAM {telemetry.ramPercent ?? 0}%
              {telemetry.isSample ? ' (SAMPLE)' : ' (LIVE)'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
