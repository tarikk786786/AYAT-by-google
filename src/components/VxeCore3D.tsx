import { useEffect, useRef, useState } from 'react';
import type { AppearanceConfig, VoiceState } from '../types/ayat.ts';
import { VxeOrb } from './VxeOrb.tsx';

// THREE.js types are type-only (erased at runtime, zero bundle cost).
import type * as THREE from 'three';
import type { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface VxeCore3DProps {
  voiceState: VoiceState;
  audioLevel: number;
  appearance: AppearanceConfig;
  height?: number;
  companionMood?: string;
  telemetry?: { cpuPercent?: number; ramPercent?: number };
}

const MOOD_HEX_TINTS: Record<string, { core: number; ring: number }> = {
  happy: { core: 0x2d8c78, ring: 0xc5a46d },
  excited: { core: 0xc5a46d, ring: 0xf7f2e7 },
  affectionate: { core: 0xd4a58d, ring: 0xc5a46d },
  caring: { core: 0x2a7d6c, ring: 0xd8b982 },
  curious: { core: 0x4ca38d, ring: 0xc5a46d },
  playful: { core: 0x34d399, ring: 0xe3c896 },
  shy: { core: 0xb89668, ring: 0x2d8c78 },
  empathetic: { core: 0x2d8c78, ring: 0xd8b982 },
  concerned: { core: 0xf59e0b, ring: 0xc5a46d },
  comforting: { core: 0x10b981, ring: 0xc5a46d },
  calm: { core: 0x103b36, ring: 0xc5a46d },
  focused: { core: 0x195e54, ring: 0xe3c896 },
  thoughtful: { core: 0x2a7d6c, ring: 0xb39058 },
  proud: { core: 0xc5a46d, ring: 0x34d399 },
  disappointed: { core: 0x64748b, ring: 0x94a3b8 },
  apologetic: { core: 0xd97706, ring: 0xc5a46d },
  surprised: { core: 0xf7f2e7, ring: 0xc5a46d },
  romantic: { core: 0xd99b82, ring: 0xc5a46d },
  reassuring: { core: 0x34d399, ring: 0xc5a46d },
  neutral: { core: 0x1e6b5e, ring: 0xc5a46d },
};

const STATE_PALETTE: Record<
  VoiceState,
  { core: number; ring: number; speed: number; label: string }
> = {
  idle: { core: 0x1c695d, ring: 0xc5a46d, speed: 0.42, label: 'IDLE' },
  listening: { core: 0x34d399, ring: 0xf7f2e7, speed: 1.35, label: 'LISTENING' },
  thinking: { core: 0xc5a46d, ring: 0x2d8c78, speed: 1.65, label: 'THINKING' },
  speaking: { core: 0x2d8c78, ring: 0xe3c896, speed: 1.48, label: 'SPEAKING' },
  interrupting: { core: 0xf59e0b, ring: 0xf7f2e7, speed: 2.6, label: 'BARGE-IN' },
  executing: { core: 0x34d399, ring: 0xc5a46d, speed: 1.85, label: 'EXECUTING' },
  completed: { core: 0x34d399, ring: 0xd8b982, speed: 0.72, label: 'COMPLETED' },
  recovering: { core: 0xf59e0b, ring: 0xc5a46d, speed: 1.1, label: 'RECOVERING' },
  error: { core: 0xf43f5e, ring: 0xfb7185, speed: 0.85, label: 'ERROR' },
  offline: { core: 0x475569, ring: 0x64748b, speed: 0.16, label: 'OFFLINE' },
  reconnecting: { core: 0xc5a46d, ring: 0x34d399, speed: 1.25, label: 'RECONNECTING' },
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
  companionMood,
  telemetry,
}: VxeCore3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ voiceState, audioLevel, appearance, companionMood });
  const [fallback2d, setFallback2d] = useState(false);

  stateRef.current = { voiceState, audioLevel, appearance, companionMood };

  // THREE.js is heavy (~700 KiB raw + RoomEnvironment + shaders): import it
  // inside the effect so it never joins the startup bundle. Falls back to the
  // 2D orb on any load failure.
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    const loadAndRun = async () => {
      // eslint-disable-next-line no-async-promise-executor
      const threeMod = await import(
        /* webpackChunkName: "vxe-core-3d" */ 'three'
      );
      const envMod = await import(
        /* webpackChunkName: "vxe-core-3d" */ 'three/examples/jsm/environments/RoomEnvironment.js'
      );
      const THREE = threeMod as typeof import('three');
      const LazyRoomEnvironment = envMod.RoomEnvironment as typeof RoomEnvironment;

      if (cancelled) return;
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

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 1.5));
      renderer.setSize(width, canvasHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = `${canvasHeight}px`;
      renderer.domElement.style.cursor = 'grab';
      host.innerHTML = '';
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, width / canvasHeight, 0.1, 40);
      camera.position.set(0, 0.24, 5.2);
      camera.lookAt(0, 0, 0);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTarget = pmrem.fromScene(new LazyRoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      pmrem.dispose();

      // Luxury Emerald / Warm Ivory / Champagne Gold lighting rig
      const hemiLight = new THREE.HemisphereLight(0xf7f2e7, 0x103b36, 1.05);
      scene.add(hemiLight);
      const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
      keyLight.position.set(4, 5, 4);
      scene.add(keyLight);
      const rimLight = new THREE.PointLight(0xc5a46d, 4.2, 14);
      rimLight.position.set(-3.2, -1.8, 2.6);
      scene.add(rimLight);

      const rootGroup = new THREE.Group();
      scene.add(rootGroup);

      // 1. Inner Emerald optical heart
      const coreGeo = new THREE.IcosahedronGeometry(0.68, 2);
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x103b36,
        emissive: 0x1c695d,
        emissiveIntensity: 1.25,
        roughness: 0.2,
        metalness: 0.45,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      rootGroup.add(coreMesh);

      // 2. Faceted Warm Ivory optical lattice shell
      const shellGeo = new THREE.IcosahedronGeometry(0.98, 1);
      const shellMat = new THREE.MeshStandardMaterial({
        color: 0xf7f2e7,
        emissive: 0x103b36,
        emissiveIntensity: 0.35,
        metalness: 0.86,
        roughness: 0.2,
        wireframe: true,
        transparent: true,
        opacity: 0.52,
      });
      const shellMesh = new THREE.Mesh(shellGeo, shellMat);
      rootGroup.add(shellMesh);

      // 3. Primary brushed Champagne Gold meridian gimbal ring
      const ring1Geo = new THREE.TorusGeometry(1.32, 0.036, 16, 72);
      const ring1Mat = new THREE.MeshStandardMaterial({
        color: 0xc5a46d,
        emissive: 0x8f7140,
        emissiveIntensity: 0.35,
        metalness: 0.92,
        roughness: 0.24,
      });
      const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
      ring1.rotation.x = Math.PI * 0.36;
      rootGroup.add(ring1);

      // 4. Secondary counter-rotating Emerald-Bronze orbital gimbal ring
      const ring2Geo = new THREE.TorusGeometry(1.52, 0.024, 16, 72);
      const ring2Mat = new THREE.MeshStandardMaterial({
        color: 0xb39058,
        emissive: 0x103b36,
        emissiveIntensity: 0.42,
        metalness: 0.88,
        roughness: 0.26,
      });
      const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
      ring2.rotation.y = Math.PI * 0.28;
      ring2.rotation.x = -Math.PI * 0.24;
      rootGroup.add(ring2);

      // 5. Outer Champagne Gold speaking aperture halo ring
      const ring3Geo = new THREE.TorusGeometry(1.74, 0.015, 12, 84);
      const ring3Mat = new THREE.MeshStandardMaterial({
        color: 0xe3c896,
        emissive: 0xc5a46d,
        emissiveIntensity: 0.55,
        metalness: 0.78,
        roughness: 0.28,
        transparent: true,
        opacity: 0.72,
      });
      const ring3 = new THREE.Mesh(ring3Geo, ring3Mat);
      ring3.rotation.x = Math.PI * 0.5;
      rootGroup.add(ring3);

      // 6. Equatorial telemetry bezel ticks (36 ticks)
      const tickCount = 36;
      const tickGeo = new THREE.BoxGeometry(0.022, 0.022, 0.09);
      const tickMat = new THREE.MeshStandardMaterial({
        color: 0xe3c896,
        emissive: 0xc5a46d,
        emissiveIntensity: 0.5,
        metalness: 0.86,
        roughness: 0.22,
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

      // 7. Polar Ivory-Gold beacons
      const beaconGeo = new THREE.OctahedronGeometry(0.085, 0);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xf7f2e7,
        emissive: 0xc5a46d,
        emissiveIntensity: 1.1,
        metalness: 0.75,
        roughness: 0.2,
      });
      const northBeacon = new THREE.Mesh(beaconGeo, beaconMat);
      northBeacon.position.set(0, 1.24, 0);
      const southBeacon = new THREE.Mesh(beaconGeo, beaconMat);
      southBeacon.position.set(0, -1.24, 0);
      rootGroup.add(northBeacon, southBeacon);

      // 8. Orbital Champagne-Gold & Ivory motes
      const moteCount = 36;
      const moteGeo = new THREE.SphereGeometry(0.026, 8, 8);
      const moteMat = new THREE.MeshStandardMaterial({
        color: 0xf7f2e7,
        emissive: 0xc5a46d,
        emissiveIntensity: 1.1,
        roughness: 0.2,
        metalness: 0.4,
      });
      const motesMesh = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
      const moteSeeds = Array.from({ length: moteCount }, (_, i) => ({
        radius: 1.2 + (i % 7) * 0.11,
        angle: (i / moteCount) * Math.PI * 2,
        speed: 0.35 + (i % 5) * 0.14,
        tilt: ((i % 9) - 4) * 0.18,
      }));
      rootGroup.add(motesMesh);

      // Pointer drag orbit
      let pointerDown = false;
      let targetRotX = 0.14;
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
      let pageVisible = document.visibilityState === 'visible';
      let intersectsViewport = true;
      const canAnimate = () =>
        !disposed && pageVisible && intersectsViewport && !stateRef.current.appearance.reducedMotion;

      const afterDraw = (cb: () => void) => {
        if (!canAnimate()) return;
        if (isSoftwareGl) {
          timeoutId = setTimeout(() => {
            timeoutId = null;
            if (canAnimate()) rafId = requestAnimationFrame(() => { rafId = 0; cb(); });
          }, 90);
        } else {
          rafId = requestAnimationFrame(() => { rafId = 0; cb(); });
        }
      };

      const stopAnimation = () => {
        cancelAnimationFrame(rafId);
        rafId = 0;
        if (timeoutId) clearTimeout(timeoutId);
        timeoutId = null;
      };

      const tick = () => {
        if (!canAnimate() || !renderer) return;
        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        const { voiceState: st, audioLevel: level, appearance: app, companionMood: mood } =
          stateRef.current;
        const palette = STATE_PALETTE[st] ?? STATE_PALETTE.idle;
        const moodTint = st === 'idle' && mood ? MOOD_HEX_TINTS[mood] : undefined;
        const audioBoost = app.audioReactive ? Math.min(Math.max(level, 0), 1) : 0;

        elapsed += dt * (palette.speed + audioBoost * 1.4);

        targetCoreColor.setHex(moodTint?.core ?? palette.core);
        targetRingColor.setHex(moodTint?.ring ?? palette.ring);

        const dampFactor = 1 - Math.exp(-5 * dt);
        coreMat.emissive.lerp(targetCoreColor, dampFactor);
        coreMat.emissiveIntensity =
          (app.glowIntensity === 'high' ? 1.65 : app.glowIntensity === 'low' ? 0.85 : 1.2) +
          Math.sin(elapsed * 2.1) * 0.18 +
          audioBoost * 0.8;

        ring1Mat.emissive.lerp(targetRingColor, dampFactor);
        ring3Mat.emissive.lerp(targetRingColor, dampFactor);
        tickMat.emissive.lerp(targetRingColor, dampFactor);
        beaconMat.emissive.lerp(targetRingColor, dampFactor);
        rimLight.color.lerp(targetRingColor, dampFactor);

        const pulse = 1 + Math.sin(elapsed * 2.0) * 0.04 + audioBoost * 0.18;
        coreMesh.scale.setScalar(pulse);
        ring3.scale.setScalar(1 + audioBoost * 0.14);

        coreMesh.rotation.y += dt * 0.5 * palette.speed;
        coreMesh.rotation.x += dt * 0.22 * palette.speed;

        shellMesh.rotation.y -= dt * 0.38 * palette.speed;
        shellMesh.rotation.z += dt * 0.16 * palette.speed;

        ring1.rotation.z += dt * 0.6 * palette.speed;
        ring1.rotation.y += dt * 0.2 * palette.speed;
        ring2.rotation.z -= dt * 0.45 * palette.speed;
        ring2.rotation.x += dt * 0.25 * palette.speed;
        ring3.rotation.z += dt * 0.18 * palette.speed;
        tickMesh.rotation.y -= dt * 0.15 * palette.speed;

        northBeacon.rotation.y += dt * 1.25;
        southBeacon.rotation.y -= dt * 1.25;

        motesMesh.visible = app.particlesEnabled;
        if (app.particlesEnabled) {
          for (let i = 0; i < moteCount; i += 1) {
            const s = moteSeeds[i];
            const a = s.angle + elapsed * s.speed;
            const r = s.radius + audioBoost * 0.15;
            dummy.position.set(
              Math.cos(a) * r,
              Math.sin(a * 1.3 + s.tilt) * 0.52,
              Math.sin(a) * r,
            );
            dummy.scale.setScalar(0.8 + Math.sin(elapsed * 2.6 + i) * 0.22);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            motesMesh.setMatrixAt(i, dummy.matrix);
          }
          motesMesh.instanceMatrix.needsUpdate = true;
        }

        if (!pointerDown) {
          targetRotY += dt * 0.11;
        }
        rootGroup.rotation.x = THREE.MathUtils.damp(rootGroup.rotation.x, targetRotX, 6, dt);
        rootGroup.rotation.y = THREE.MathUtils.damp(rootGroup.rotation.y, targetRotY, 6, dt);

        renderer.render(scene, camera);
        afterDraw(tick);
      };

      const resumeAnimation = () => {
        if (canAnimate() && rafId === 0 && timeoutId === null) {
          lastTime = performance.now();
          tick();
        }
      };
      const onVisibilityChange = () => {
        pageVisible = document.visibilityState === 'visible';
        if (pageVisible) resumeAnimation();
        else stopAnimation();
      };
      document.addEventListener('visibilitychange', onVisibilityChange);

      const intersectionObserver = typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            intersectsViewport = Boolean(entry?.isIntersecting);
            if (intersectsViewport) resumeAnimation();
            else stopAnimation();
          }, { threshold: 0.01 })
        : null;
      intersectionObserver?.observe(host);

      tick();

      cleanup = () => {
        disposed = true;
        cancelled = true;
        document.removeEventListener('visibilitychange', onVisibilityChange);
        intersectionObserver?.disconnect();
        stopAnimation();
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
    };

    void loadAndRun();
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [appearance.reducedMotion, height]);

  if (appearance.reducedMotion || fallback2d) {
    return (
      <VxeOrb
        voiceState={voiceState}
        audioLevel={audioLevel}
        appearance={appearance}
        size={Math.min(height, 210)}
        companionMood={companionMood}
        telemetry={telemetry}
      />
    );
  }

  const palette = STATE_PALETTE[voiceState] ?? STATE_PALETTE.idle;

  return (
    <div className="relative w-full flex flex-col items-center">
      <div
        ref={containerRef}
        aria-label={`AYAT 3D Optical Core — ${palette.label}${companionMood ? ` · ${companionMood}` : ''}`}
        className="w-full overflow-hidden rounded-lg"
        style={{ height }}
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-[11px] font-mono text-[#9AA5B1]">
        <span className="text-gold-champagne font-semibold whitespace-nowrap">{palette.label}</span>
        {companionMood && (
          <>
            <span className="text-[#4F5D69]" aria-hidden="true">·</span>
            <span className="text-emerald-300 uppercase whitespace-nowrap">{companionMood}</span>
          </>
        )}
        <span className="text-[#4F5D69]" aria-hidden="true">·</span>
        <span className="whitespace-nowrap">3D WebGL · Drag Orbit</span>
        {telemetry?.cpuPercent !== undefined && (
          <>
            <span className="text-[#4F5D69]" aria-hidden="true">·</span>
            <span className="tabular-nums whitespace-nowrap">
              CPU {telemetry.cpuPercent}% · RAM {telemetry.ramPercent ?? 0}%
            </span>
          </>
        )}
      </div>
    </div>
  );
}
