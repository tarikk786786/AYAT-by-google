import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { useAyatStore } from '../store/useAyatStore.ts';
import type { AppearanceConfig, VoiceState } from '../types/ayat.ts';
import { VxeOrb } from './VxeOrb.tsx';

/**
 * WireframeAvatar — Mark-LVIII-class holographic persona, AYAT-clean-room.
 *
 * Geometry: MediaPipe canonical face mesh (Apache-2.0, THIRD_PARTY/mesh,
 * served at /assets/face_model.obj). Renderer, posing, and lip movement are
 * original code written for AYAT Studio — no upstream code is used.
 *
 * Behaviour (honest, event-driven):
 * - Head pose/breathing follow the canonical VoiceState; idle is near-still.
 * - Mouth region opens with real audio amplitude while speaking/listening.
 * - Blinks on a timer (scale pulse) — the mesh has no eyelid rig here.
 * - Pauses rendering when the tab is hidden (low-power/TV rule).
 * - Any failure (mesh 404, no WebGL, software GL) falls back to VxeOrb.
 */

interface WireframeAvatarProps {
  voiceState: VoiceState;
  audioLevel?: number;
  appearance: AppearanceConfig;
  height?: number;
  companionMood?: string;
  telemetry?: { cpuPercent?: number; ramPercent?: number };
}

const STATE_TINT: Record<VoiceState, number> = {
  idle: 0xc5a46d,
  listening: 0x34d399,
  thinking: 0xc5a46d,
  speaking: 0x2d8c78,
  interrupting: 0xf59e0b,
  executing: 0x34d399,
  completed: 0x34d399,
  recovering: 0xf59e0b,
  error: 0xf43f5e,
  offline: 0x64748b,
  reconnecting: 0xc5a46d,
};

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
    return /swiftshader|llvmpipe|software|mesa offscreen/i.test(renderer);
  } catch {
    return false;
  }
}

export function WireframeAvatar(props: WireframeAvatarProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const baseScaleMag = useRef(0.19); // canonical mesh height ≈17.7 → fit≈0.19 (prevents tick clobber)
  const baseScaleY = useRef(1);
  const loadedRef = useRef(false);
  const live = useRef(props);
  live.current = props;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    let raf = 0;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setFailed(true);
      return;
    }
    if (detectSoftwareGl(renderer.getContext())) {
      renderer.dispose();
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0, 14);

    const group = new THREE.Group();
    scene.add(group);
    const wireMat = new THREE.MeshBasicMaterial({ color: 0xc5a46d, wireframe: true, transparent: true, opacity: 0.55 });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0x103b36, transparent: true, opacity: 0.34 });

    let jawVerts: number[] = []; // mouth-region vertex indices (lower face)
    let basePos: Float32Array | null = null;

    new OBJLoader().load(
      '/assets/face_model.obj',
      (obj) => {
        if (disposed) return;
        let maxDim = 1;
        obj.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            const geo = mesh.geometry as THREE.BufferGeometry;
            geo.computeBoundingBox();
            const bb = geo.boundingBox!;
            const center = new THREE.Vector3();
            bb.getCenter(center);
            const size = new THREE.Vector3();
            bb.getSize(size);
            maxDim = Math.max(maxDim, size.x, size.y);
            geo.translate(-center.x, -center.y, -center.z);
            geo.computeBoundingBox(); // refresh after translate (stale-box bug)
            const posAttr = geo.getAttribute('position');
            basePos = new Float32Array((posAttr.array as Float32Array).slice());
            // Mouth region: lower-center verts (MediaPipe canonical coords:
            // y down-positive in file, lips near max y in lower third, x near 0).
            const h = size.y;
            jawVerts = [];
            for (let i = 0; i < posAttr.count; i++) {
              const y = posAttr.getY(i);
              const x = Math.abs(posAttr.getX(i));
              if (y > h * 0.18 && y < h * 0.52 && x < size.x * 0.16) jawVerts.push(i);
            }
            mesh.add(new THREE.LineSegments(new THREE.WireframeGeometry(geo), wireMat));
            mesh.material = fillMat;
            group.add(mesh);
          }
        });
        // Orient + fit: canonical mesh faces +Z, y-down in file coords.
        // maxDim measured from the position attribute in the traverse above.
        const fit = 6.2 / maxDim; // face height ≈6.2 units at camZ=14 → fills stage nicely
        baseScaleMag.current = fit;
        group.scale.set(fit, -fit, fit); // y-flip: file coords are y-down
        loadedRef.current = true;
      },
      undefined,
      () => { if (!disposed) setFailed(true); },
    );

    const resize = () => {
      const w = mount.clientWidth || 320;
      const h = mount.clientHeight || props.height || 300;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    const clock = new THREE.Clock();
    let blinkT = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return; // TV/idle rule: zero burn in background
      const t = clock.getElapsedTime();
      const { voiceState, audioLevel: propLevel, appearance } = live.current;
      const audioLevel = propLevel ?? useAyatStore.getState().audioLevel;
      if (appearance.reducedMotion) {
        group.rotation.set(0, Math.sin(t * 0.05) * 0.04, 0);
      } else {
        const speaking = voiceState === 'speaking';
        const listening = voiceState === 'listening';
        group.rotation.y = Math.sin(t * 0.35) * (listening ? 0.16 : speaking ? 0.08 : 0.05);
        group.rotation.x = Math.sin(t * 0.5) * 0.03 + (voiceState === 'thinking' ? 0.06 : 0);
        group.position.y = Math.sin(t * 0.9) * 0.06; // breathing
        // Blink: brief vertical squash pulse (mesh has no eyelid rig here).
        // Guarded until loaded so tick never clobbers the fit scale.
        if (loadedRef.current) {
          blinkT += 1 / 60;
          const blinkCycle = blinkT % 3.9;
          const squash = blinkCycle < 0.14 ? 0.93 : 1;
          baseScaleY.current = squash;
          group.scale.y = -baseScaleMag.current * squash; // negative: y-flip orientation
        }
      }
      // Lip movement from REAL amplitude (jaw-region verts pulled down/out).
      const speaking = voiceState === 'speaking';
      const open = speaking ? Math.min(1, audioLevel * 1.8) : voiceState === 'listening' ? audioLevel * 0.5 : 0;
      group.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !basePos) return;
        const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        for (const i of jawVerts) {
          arr[i * 3 + 1] = basePos[i * 3 + 1] + open * 0.16;
          arr[i * 3 + 2] = basePos[i * 3 + 2] + open * 0.06;
        }
        posAttr.needsUpdate = true;
      });
      wireMat.color.setHex(STATE_TINT[voiceState] ?? 0xc5a46d);
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) {
    return (
      <VxeOrb
        voiceState={props.voiceState}
        audioLevel={props.audioLevel}
        appearance={props.appearance}
        size={250}
        companionMood={props.companionMood}
        telemetry={props.telemetry}
      />
    );
  }
  return <div ref={mountRef} style={{ width: '100%', height: props.height ?? 300 }} aria-label="AYAT wireframe avatar" role="img" />;
}
