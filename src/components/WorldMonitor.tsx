import { Globe2, Pause, Play, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import land from '../data/worldLand110m.json';
import { fetchWorldSnapshot, type WorldFeedId, type WorldItem, type WorldSnapshot } from '../lib/ayatClient.ts';
import './world-monitor.css';

const layers = {
  earthquakes: { label: 'Earthquakes', color: '#ffb964', source: 'USGS' },
  natural: { label: 'Natural events', color: '#d398ff', source: 'NASA EONET' },
  weather: { label: 'Weather', color: '#6cebd0', source: 'Open-Meteo' },
  headlines: { label: 'Headlines', color: '#dce9ff', source: 'BBC News' },
} satisfies Record<WorldFeedId, { label: string; color: string; source: string }>;

const layerIds = Object.keys(layers) as WorldFeedId[];
const RAD = Math.PI / 180;
const REFRESH_MS = 300_000;
const START_LONGITUDE = 72 * RAD;
const datum = (latitude: number, longitude: number) => ({
  latitude: latitude * RAD,
  longitude: longitude * RAD,
  cosLatitude: Math.cos(latitude * RAD),
  sinLatitude: Math.sin(latitude * RAD),
});
const landPoints = land.map(([latitude, longitude]) => datum(latitude, longitude));
const gridPoints = Array.from({ length: 11 }, (_, i) => i * 15 - 75).flatMap((latitude) =>
  Array.from({ length: 72 }, (_, i) => datum(latitude, i * 5)),
);
const prettyTime = (timestamp: string) => new Date(timestamp).toLocaleString(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
});

interface GlobeMarker extends WorldItem {
  latitude: number;
  longitude: number;
  color: string;
}

function EarthDisplay({
  markers, heading, focus, paused, lowPower,
}: {
  markers: GlobeMarker[];
  heading: React.RefObject<number>;
  focus: GlobeMarker | undefined;
  paused: boolean;
  lowPower: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; start: number; id: number } | null>(null);
  const redraw = useRef<() => void>(() => {});
  const points = useMemo(() => markers.map((marker) => ({
    ...datum(marker.latitude, marker.longitude), id: marker.id, color: marker.color,
  })), [markers]);

  useEffect(() => {
    if (focus) heading.current = focus.longitude * RAD;
  }, [focus, heading]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const tilt = (focus?.latitude ?? 18) * RAD;
    const sinTilt = Math.sin(tilt);
    const cosTilt = Math.cos(tilt);
    let frame = 0;
    let last = 0;
    let size = 1;
    let ratio = 1;
    let sphere: CanvasGradient;
    const draw = (now: number) => {
      const center = size / 2;
      const radius = size * 0.43;
      const longitude = heading.current;
      const project = (point: typeof landPoints[number]) => {
        const angle = point.longitude - longitude;
        const depth = point.cosLatitude * Math.cos(angle);
        const z = depth * cosTilt + point.sinLatitude * sinTilt;
        if (z <= 0) return null;
        return {
          x: center + radius * point.cosLatitude * Math.sin(angle),
          y: center - radius * (point.sinLatitude * cosTilt - depth * sinTilt),
        };
      };
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = sphere;
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7c8dea';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(143, 145, 246, .22)';
      ctx.beginPath();
      ctx.arc(center, center, radius + 7, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(111, 145, 223, .21)';
      for (const point of gridPoints) {
        const projected = project(point);
        if (projected) ctx.fillRect(projected.x, projected.y, 0.8, 0.8);
      }
      ctx.fillStyle = '#8d9de3';
      for (const point of landPoints) {
        const projected = project(point);
        if (projected) ctx.fillRect(projected.x, projected.y, 1.5, 1.5);
      }
      for (const point of points) {
        const projected = project(point);
        if (!projected) continue;
        const selected = focus?.id === point.id;
        const ring = selected ? 9 : 5 + (paused ? 0 : 2.2 * (1 + Math.sin(now / 480)));
        ctx.strokeStyle = point.color;
        ctx.globalAlpha = selected ? 1 : 0.42;
        ctx.beginPath();
        ctx.arc(projected.x, projected.y, ring, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = point.color;
        ctx.beginPath();
        ctx.arc(projected.x, projected.y, selected ? 4 : 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    redraw.current = () => draw(performance.now());

    const resize = () => {
      size = Math.max(1, canvas.clientWidth);
      ratio = Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.5);
      canvas.width = Math.round(size * ratio);
      canvas.height = canvas.width;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      sphere = ctx.createRadialGradient(size * .38, size * .34, 0, size * .5, size * .5, size * .47);
      sphere.addColorStop(0, '#233767');
      sphere.addColorStop(.58, '#131b39');
      sphere.addColorStop(1, '#0a1024');
      redraw.current();
    };
    const step = (now: number) => {
      if (!last || now - last >= (lowPower ? 90 : 33)) {
        if (!drag.current && !focus && last) heading.current += Math.min(now - last, 120) * 0.00015;
        draw(now);
        last = now;
      }
      frame = requestAnimationFrame(step);
    };
    const updateVisibility = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (!paused && document.visibilityState === 'visible') frame = requestAnimationFrame(step);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    updateVisibility();
    document.addEventListener('visibilitychange', updateVisibility);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', updateVisibility);
      redraw.current = () => {};
    };
  }, [points, heading, focus, paused, lowPower]);

  return (
    <canvas
      ref={canvasRef}
      className="world-monitor-globe"
      role="img"
      tabIndex={0}
      aria-label="Earth with locations from the selected layer. Use the left and right arrow keys to rotate."
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        heading.current += (event.key === 'ArrowLeft' ? -15 : 15) * RAD;
        redraw.current();
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        drag.current = { id: event.pointerId, x: event.clientX, start: heading.current };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current?.id !== event.pointerId) return;
        heading.current = drag.current.start - (event.clientX - drag.current.x) * .009;
        redraw.current();
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
    />
  );
}

export function WorldMonitor({ reducedMotion, lowPower }: { reducedMotion: boolean; lowPower: boolean }) {
  const [layer, setLayer] = useState<WorldFeedId>('earthquakes');
  const [selected, setSelected] = useState<string>();
  const [snapshot, setSnapshot] = useState<WorldSnapshot>();
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [requestError, setRequestError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const heading = useRef(START_LONGITUDE);

  useEffect(() => {
    let next: ReturnType<typeof setTimeout>;
    let pending: AbortController | undefined;
    let disposed = false;
    const load = async () => {
      if (disposed || pending || document.visibilityState === 'hidden') return;
      const controller = new AbortController();
      pending = controller;
      setLoading(true);
      try {
        const data = await fetchWorldSnapshot(controller.signal);
        if (!disposed) {
          setSnapshot(data);
          setRequestError(false);
        }
      } catch {
        if (!disposed) setRequestError(true);
      } finally {
        pending = undefined;
        if (!disposed) {
          setLoading(false);
          next = setTimeout(load, REFRESH_MS);
        }
      }
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(next);
      void load();
    };
    void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      clearTimeout(next);
      pending?.abort();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const feed = snapshot?.feeds[layer];
  const markers = useMemo(() => (feed?.items ?? []).flatMap((item) =>
    typeof item.latitude === 'number' && typeof item.longitude === 'number'
      ? [{ ...item, latitude: item.latitude, longitude: item.longitude, color: layers[layer].color }]
      : [],
  ), [feed, layer]);
  const focus = markers.find((marker) => marker.id === selected);
  const feedStatus = requestError ? (feed?.updatedAt ? 'Last received' : 'Gateway unavailable')
    : feed?.status === 'updated' ? 'Updated' : feed?.status === 'cached' ? 'Cached' : loading ? 'Connecting' : 'Feed unavailable';

  return (
    <section className="world-monitor" aria-label="World Monitor">
      <header className="world-monitor-header">
        <h2><Globe2 size={17} /> World Monitor</h2>
        <div className="world-monitor-actions">
          <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Resume globe motion' : 'Pause globe motion'}
            disabled={reducedMotion}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
          <button type="button" onClick={() => setRefresh((value) => value + 1)} aria-label="Check world feeds" disabled={loading}>
            <RefreshCw size={15} />
          </button>
        </div>
      </header>
      <div className="world-monitor-layers" aria-label="World data layers">
        {layerIds.map((id) => (
          <button type="button" key={id} aria-pressed={id === layer} onClick={() => {
            setLayer(id);
            setSelected(undefined);
          }}>{layers[id].label}</button>
        ))}
      </div>
      <div className="world-monitor-content">
        <div className="world-monitor-earth">
          <EarthDisplay markers={markers} heading={heading} focus={focus} paused={paused || reducedMotion} lowPower={lowPower} />
          <span>Made with Natural Earth</span>
        </div>
        <div className="world-monitor-data">
          <p className="world-monitor-freshness" role="status">
            <strong>{layers[layer].source}</strong> · {feedStatus}{feed?.updatedAt ? ` ${prettyTime(feed.updatedAt)}` : ''}
          </p>
          {feed?.items.length ? (
            <ul>
              {feed.items.map((item) => (
                <li key={item.id} data-selected={item.id === selected}>
                  {item.latitude !== undefined ? (
                    <button type="button" className="world-monitor-event" aria-pressed={item.id === selected}
                      onClick={() => setSelected(item.id === selected ? undefined : item.id)}>{item.title}</button>
                  ) : <a className="world-monitor-event" href={item.url} target="_blank" rel="noreferrer">{item.title}</a>}
                  <div>{item.detail && <span>{item.detail} · </span>}<time dateTime={item.at}>{prettyTime(item.at)}</time></div>
                  {item.id === selected && <a href={item.url} target="_blank" rel="noreferrer">Open source</a>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="world-monitor-empty">{loading ? 'Checking this feed…' : feed?.status === 'updated'
              ? 'No events in this feed.' : 'Source data is currently unavailable.'}</p>
          )}
        </div>
      </div>
    </section>
  );
}
