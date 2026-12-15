import { Camera, CameraOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { measureCameraFrame } from '../lib/cameraAwareness.ts';

export function CameraAwareness({ locked, ready, stopVersion }: { locked: boolean; ready: boolean; stopVersion: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [state, setState] = useState<'off' | 'starting' | 'on'>('off');
  const [showPreview, setShowPreview] = useState(false);
  const [lighting, setLighting] = useState<string>();
  const [motion, setMotion] = useState<string>();
  const [error, setError] = useState('');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

  const release = useCallback(() => {
    generation.current += 1;
    const current = stream.current;
    stream.current = null;
    current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    if (video.current) video.current.srcObject = null;
  }, []);

  const stop = useCallback(() => {
    release();
    setState('off');
    setShowPreview(false);
    setLighting(undefined);
    setMotion(undefined);
  }, [release]);

  useEffect(() => release, [release]);
  useEffect(() => { stop(); }, [stop, stopVersion]);
  useEffect(() => { if (locked) stop(); }, [locked, stop]);
  useEffect(() => {
    window.addEventListener('pagehide', stop);
    return () => window.removeEventListener('pagehide', stop);
  }, [stop]);

  const start = async () => {
    if (!local || !ready || locked || stream.current || state !== 'off') return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This desktop window cannot access a camera.');
      return;
    }
    const request = ++generation.current;
    setError('');
    setState('starting');
    try {
      const current = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 480 }, height: { ideal: 270 }, frameRate: { ideal: 8, max: 12 } },
      });
      if (generation.current !== request || !video.current) {
        current.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = current;
      current.getVideoTracks().forEach((track) => {
        track.onended = () => {
          stop();
          setError('Camera disconnected or permission was revoked.');
        };
      });
      video.current.srcObject = current;
      await video.current.play();
      if (generation.current !== request) return;
      setState('on');
      setShowPreview(true);
    } catch (cause) {
      if (generation.current !== request) return;
      stop();
      const name = cause instanceof DOMException ? cause.name : '';
      setError(name === 'NotAllowedError' ? 'Camera permission was denied.'
        : name === 'NotFoundError' ? 'No camera was found.'
          : 'The camera could not start. Check whether another app is using it.');
    }
  };

  useEffect(() => {
    if (state !== 'on') return;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      setError('Camera preview is on. Local scene analysis is unavailable.');
      return;
    }
    let previous: ImageData | undefined;
    const timer = window.setInterval(() => {
      const frame = video.current;
      if (!frame || frame.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || frame.paused) return;
      try {
        context.drawImage(frame, 0, 0, canvas.width, canvas.height);
        const current = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = measureCameraFrame(current.data, previous?.data);
        previous = current;
        setLighting(result.lighting);
        setMotion(result.motion);
      } catch {
        window.clearInterval(timer);
        previous = undefined;
        setError('Camera preview is on. Local scene analysis became unavailable.');
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
      canvas.width = 0;
    };
  }, [state]);

  if (!local) return null;
  return (
    <section aria-label="Local camera" className="mb-4 rounded-lg border border-white/10 bg-[#10151a] px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className={state === 'on' ? 'text-sm text-emerald-300' : 'text-sm text-slate-300'}>
          {state === 'on' ? '● Camera active' : state === 'starting' ? 'Waiting for camera' : 'Camera off'}
        </span>
        <button type="button" disabled={(!ready || locked) && state === 'off'}
          className="inline-flex min-h-8 items-center gap-1.5 rounded border border-white/15 px-2 text-xs disabled:opacity-45"
          onClick={() => state === 'off' ? void start() : stop()}>
          {state === 'off' ? <Camera size={14} /> : <CameraOff size={14} />}
          {state === 'off' ? 'Turn camera on' : state === 'starting' ? 'Cancel' : 'Turn camera off'}
        </button>
        {state === 'on' && (
          <>
            <button type="button" aria-expanded={showPreview} aria-controls="ayat-camera-preview"
              className="min-h-8 text-xs text-slate-300 underline" onClick={() => setShowPreview(!showPreview)}>
              {showPreview ? 'Hide preview' : 'Show preview'}
            </button>
            {lighting && <span className="text-xs text-slate-300">{lighting}</span>}
            {motion && <span className="text-xs text-slate-300">{motion}</span>}
          </>
        )}
      </div>
      <div id="ayat-camera-preview" className={state === 'on' && showPreview ? 'mt-2' : 'sr-only'}>
        <video ref={video} muted playsInline className="aspect-video max-h-44 rounded bg-black" aria-label="Local camera preview" />
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-amber-200">{error}</p>}
      {!ready && <p className="mt-1 text-xs text-slate-300">Waiting for AYAT control status.</p>}
      {locked && <p className="mt-1 text-xs text-slate-300">Emergency stop is active.</p>}
      {state === 'on' && <p className="mt-1 text-xs text-slate-400">Camera stays on across AYAT screens. Video stays on this device. Microphone is separate.</p>}
    </section>
  );
}
