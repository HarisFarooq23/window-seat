import { useEffect, useMemo, useRef, useState } from 'react';
import { CITIES, CITY, TOTAL, isActive, DEMO } from '../data/cities';
import { ROUTES, ALL_ROUTES, routesFrom, other } from '../data/routes';
import type { RouteDef } from '../data/types';
import { useGame, routeStatus, findPath, cleared, store, postcardCount } from '../state/store';
import { Btn, Modal } from './ui';
import { audio } from '../audio/audio';

// ---------------------------------------------------------------------------
// An old-style illustrated railway map of Pakistan, drawn on a canvas with
// pan & zoom. Positions come from real coordinates.
// ---------------------------------------------------------------------------

const LON0 = 60.4, LON1 = 77.9, LAT0 = 23.4, LAT1 = 37.3;
const MW = 1000, MH = 860;
const proj = (lon: number, lat: number): [number, number] => [((lon - LON0) / (LON1 - LON0)) * MW, MH - ((lat - LAT0) / (LAT1 - LAT0)) * MH];
// nudge twins apart so both stay clickable
const NUDGE: Record<string, [number, number]> = { islamabad: [6, -8], rawalpindi: [-4, 8], wah: [-8, -6], muridke: [6, -6], kamoke: [8, 4], sheikhupura: [-8, -2], daska: [8, 0], gujranwala: [-4, 4] };
export const cityXY = (id: string): [number, number] => {
  const c = CITY[id]; const [x, y] = proj(c.lon, c.lat); const n = NUDGE[id] ?? [0, 0];
  return [x + n[0], y + n[1]];
};

const OUTLINE: [number, number][] = [
  [61.6, 25.2], [62.3, 25.1], [63.5, 25.2], [64.6, 25.2], [65.5, 25.4], [66.6, 25.4], [67.0, 24.8], [67.4, 24.1], [68.2, 23.7], [68.8, 24.2], [69.6, 24.3], [70.6, 24.2], [71.1, 24.4],
  [70.8, 25.2], [70.3, 25.7], [70.1, 26.5], [69.5, 26.8], [70.2, 27.8], [71.0, 27.9], [72.3, 28.4], [72.9, 29.0], [73.4, 29.9], [74.0, 30.4], [74.6, 31.0], [74.6, 31.8], [75.0, 32.3], [74.7, 32.5],
  [74.3, 33.0], [74.0, 33.5], [74.4, 34.0], [74.0, 34.5], [75.0, 34.6], [76.0, 34.9], [77.0, 35.4], [77.8, 35.5], [76.5, 35.9], [75.5, 36.8], [74.5, 37.0], [73.5, 36.9], [72.5, 36.8], [71.2, 36.1],
  [71.6, 35.4], [71.1, 34.9], [71.0, 34.5], [71.1, 34.1], [70.0, 34.0], [69.5, 33.0], [69.3, 31.9], [68.0, 31.6], [66.9, 31.3], [66.4, 30.0], [64.0, 29.4], [62.5, 29.4], [60.9, 29.8], [61.6, 28.8],
  [62.8, 28.2], [62.7, 27.3], [63.3, 26.7], [61.8, 26.3], [61.6, 25.2],
];
const RIVERS: [number, number][][] = [
  [[76.0, 35.4], [74.8, 35.6], [73.6, 35.1], [72.9, 34.9], [72.7, 34.1], [72.25, 33.9], [71.5, 33.0], [70.95, 31.85], [70.65, 30.7], [70.8, 30.1], [70.4, 28.95], [69.5, 28.2], [68.85, 27.7], [67.9, 26.4], [68.32, 25.4], [67.6, 24.6], [67.3, 24.1]],
  [[73.6, 34.4], [73.5, 33.6], [73.7, 32.9], [73.2, 32.2], [72.6, 31.6], [72.15, 31.15]],
  [[74.6, 32.9], [74.0, 32.45], [73.4, 31.95], [72.98, 31.7], [72.15, 31.15], [71.6, 30.4], [71.0, 29.35], [70.4, 28.95]],
  [[75.0, 32.3], [74.3, 31.6], [73.4, 30.9], [72.4, 30.6], [71.9, 30.5]],
  [[74.6, 31.1], [73.9, 30.4], [73.0, 29.9], [71.9, 29.6], [71.0, 29.35]],
];

interface View { s: number; ox: number; oy: number }

export function RailwayMap({ onClose, onTravel }: { onClose: () => void; onTravel: (path: string[]) => void }) {
  const save = useGame((s) => s.save);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const viewRef = useRef<View>({ s: 1, ox: 0, oy: 0 });
  const drawRef = useRef<((now: number) => void) | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);
  // touch: active pointers, and the two-finger pinch in progress (if any)
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; mx: number; my: number; view: View } | null>(null);
  const cur = save.currentCity;
  const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

  /** Start (or restart) a pinch from the two current pointers; positions are relative to the canvas. */
  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    const r = canvasRef.current!.getBoundingClientRect();
    pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top, view: { ...viewRef.current } };
    drag.current = null;
  };
  const movePinch = () => {
    const p = pinch.current; if (!p) return;
    const [a, b] = [...pointers.current.values()];
    const r = canvasRef.current!.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    const s = Math.max(0.4, Math.min(8, p.view.s * (Math.hypot(a.x - b.x, a.y - b.y) / p.d)));
    // keep the world point that was under the fingers' midpoint under it, and follow the midpoint (two-finger pan)
    const wx = (p.mx - p.view.ox) / p.view.s, wy = (p.my - p.view.oy) / p.view.s;
    viewRef.current = { s, ox: mx - wx * s, oy: my - wy * s };
  };

  const reachable = useMemo(() => {
    const set = new Set<string>();
    for (const r of routesFrom(cur)) if (routeStatus(r, cur, save).open) set.add(other(r, cur));
    return set;
  }, [cur, save]);

  // fit & centre on current city at start
  useEffect(() => {
    const cv = canvasRef.current!;
    const fit = () => {
      const rect = cv.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(rect.width * dpr); cv.height = Math.round(rect.height * dpr);
      const base = Math.min(rect.width / MW, rect.height / MH);
      const s = base * 1.35;
      const [cx, cy] = cityXY(cur);
      viewRef.current = { s, ox: rect.width / 2 - cx * s, oy: rect.height / 2 - cy * s };
      drawRef.current?.(performance.now());
    };
    fit();
    let pend = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(pend); pend = requestAnimationFrame(fit); }); ro.observe(cv);
    return () => ro.disconnect();
  }, [cur]);

  // render loop
  useEffect(() => {
    let raf = 0;
    const cv = canvasRef.current!;
    const trains = ALL_ROUTES.filter((_, i) => i % 5 === 0).map((r, i) => ({ r, t: (i * 0.17) % 1, v: 0.04 + (i % 3) * 0.015 }));
    let last = performance.now();
    const draw = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      const ctx = cv.getContext('2d')!;
      const dpr = window.devicePixelRatio || 1;
      const { s, ox, oy } = viewRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = cv.width / dpr, H = cv.height / dpr;
      // parchment
      ctx.fillStyle = '#e9dcbc'; ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(ox, oy); ctx.scale(s, s);
      // sea
      ctx.fillStyle = '#b9cfc6';
      ctx.fillRect(-2000, proj(0, 25.3)[1], 5000, 2000);
      ctx.strokeStyle = 'rgba(70,110,110,0.25)'; ctx.lineWidth = 1 / s;
      for (let y = proj(0, 25.3)[1]; y < MH + 300; y += 8) { ctx.beginPath(); ctx.moveTo(-500, y); ctx.lineTo(MW * 0.75, y); ctx.stroke(); }
      // land
      ctx.beginPath();
      OUTLINE.forEach(([lo, la], i) => { const [x, y] = proj(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.closePath();
      ctx.fillStyle = '#f1e6c8'; ctx.fill();
      ctx.setLineDash([6 / s * 1.5, 4 / s * 1.5]); ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 2 / s; ctx.stroke(); ctx.setLineDash([]);
      // relief hatching in the north and west
      ctx.strokeStyle = 'rgba(120,90,60,0.25)'; ctx.lineWidth = 1 / s;
      for (let i = 0; i < 90; i++) {
        const lo = 66 + ((i * 37) % 100) / 100 * 11, la = 28 + ((i * 53) % 100) / 100 * 9;
        if (la < 31 && lo > 70) continue;
        if (la < 33 && lo > 71.5) continue;
        const [x, y] = proj(lo, la);
        ctx.beginPath(); ctx.moveTo(x - 6, y + 3); ctx.lineTo(x, y - 4); ctx.lineTo(x + 6, y + 3); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(120,90,60,0.55)'; ctx.font = `${14 / Math.max(1, s * 0.6)}px VT323, monospace`;
      // rivers
      ctx.strokeStyle = '#7fa8b8'; ctx.lineWidth = 2.2 / s * 1.4; ctx.lineJoin = 'round';
      for (const rv of RIVERS) { ctx.beginPath(); rv.forEach(([lo, la], i) => { const [x, y] = proj(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); }
      // routes
      if (DEMO) for (const r of ALL_ROUTES) drawFaint(ctx, r, s);
      for (const r of ROUTES) drawRoute(ctx, r, s, r.a === cur || r.b === cur ? routeStatus(r, cur, save).open : false, cleared(r.a, save) || cleared(r.b, save));
      // moving trains
      for (const tr of trains) {
        tr.t = (tr.t + tr.v * dt) % 1;
        const [ax, ay] = cityXY(tr.r.a), [bx, by] = cityXY(tr.r.b);
        const x = ax + (bx - ax) * tr.t, y = ay + (by - ay) * tr.t;
        ctx.fillStyle = tr.r.kind === 'imagined' ? '#7a2f36' : '#2f6b4f';
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(by - ay, bx - ax));
        ctx.fillRect(-5 / s * 1.5, -2 / s * 1.5, 10 / s * 1.5, 4 / s * 1.5);
        ctx.restore();
      }
      // cities
      const pulse = (Math.sin(now / 300) + 1) / 2;
      for (const c of CITIES) {
        const [x, y] = cityXY(c.id);
        if (!isActive(c.id)) {
          const rr = 3.6 / Math.sqrt(s);
          ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fillStyle = '#d6c9ab'; ctx.fill(); ctx.lineWidth = 1.2 / s; ctx.strokeStyle = '#8a7a62'; ctx.stroke();
          if (c.id === selected) { ctx.beginPath(); ctx.arc(x, y, rr + 4 / Math.sqrt(s), 0, Math.PI * 2); ctx.strokeStyle = '#2c6fb0'; ctx.lineWidth = 2.5 / s; ctx.stroke(); }
          if (s > 1.3 || c.id === hover || c.id === selected) { const fs = 13 / s; ctx.font = `${fs}px VT323, monospace`; ctx.fillStyle = '#8a7a62'; ctx.strokeStyle = '#f1e6c8'; ctx.lineWidth = 3 / s; ctx.strokeText(c.name, x + rr + 3 / s, y + fs / 3); ctx.fillText(c.name, x + rr + 3 / s, y + fs / 3); }
          continue;
        }
        const visited = !!save.visited[c.id];
        const isCur = c.id === cur;
        const reach = reachable.has(c.id);
        const r = (isCur ? 7 : visited ? 5.5 : 4.5) / Math.sqrt(s);
        if (reach) { ctx.beginPath(); ctx.arc(x, y, r + (3 + pulse * 3) / Math.sqrt(s), 0, Math.PI * 2); ctx.fillStyle = 'rgba(232,194,90,0.45)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = isCur ? '#b8453a' : visited ? (save.solved[c.id] ? '#2f6b4f' : '#5f9a7a') : reach ? '#fffaf0' : '#b9ad96';
        ctx.fill(); ctx.lineWidth = 1.6 / s * 1.3; ctx.strokeStyle = '#2b1f33'; ctx.stroke();
        if (isCur) { ctx.beginPath(); ctx.arc(x, y, r + (6 + pulse * 4) / Math.sqrt(s), 0, Math.PI * 2); ctx.strokeStyle = `rgba(184,69,58,${0.8 - pulse * 0.6})`; ctx.stroke(); }
        if (c.id === selected) { ctx.beginPath(); ctx.arc(x, y, r + 5 / Math.sqrt(s), 0, Math.PI * 2); ctx.strokeStyle = '#2c6fb0'; ctx.lineWidth = 2.5 / s; ctx.stroke(); }
        const showLabel = true;
        if (showLabel) {
          const fs = Math.max(13, 15) / s;
          ctx.font = `${fs}px "Pixelify Sans", VT323, monospace`;
          ctx.fillStyle = visited || reach || isCur ? '#2b1f33' : '#7a6a5a';
          ctx.strokeStyle = '#f1e6c8'; ctx.lineWidth = 3 / s;
          ctx.strokeText(c.name, x + r + 3 / s, y + fs / 3); ctx.fillText(c.name, x + r + 3 / s, y + fs / 3);
        }
      }
      ctx.restore();
      // cartouche + compass (screen space)
      ctx.fillStyle = 'rgba(107,67,41,0.92)'; ctx.fillRect(12, 12, 270, 50);
      ctx.strokeStyle = '#e8c25a'; ctx.lineWidth = 2; ctx.strokeRect(16, 16, 262, 42);
      ctx.fillStyle = '#f4ead6'; ctx.font = '22px "Pixelify Sans", monospace'; ctx.fillText('THE WINDOW SEAT LINE', 26, 38);
      ctx.font = '16px VT323, monospace'; ctx.fillText('Railway map of Pakistan · not to scale', 26, 54);
      const cx = W - 46, cy = H - 52;
      ctx.strokeStyle = '#6b4329'; ctx.fillStyle = '#6b4329'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy - 30); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx, cy + 30); ctx.lineTo(cx - 6, cy); ctx.closePath(); ctx.fill();
      ctx.font = '18px "Pixelify Sans", monospace'; ctx.fillText('N', cx - 5, cy - 34);
      raf = requestAnimationFrame(draw);
    };
    drawRef.current = (n: number) => { cancelAnimationFrame(raf); draw(n); };
    draw(performance.now());
    return () => cancelAnimationFrame(raf);
  }, [save, cur, reachable, selected, hover]);

  const toWorld = (e: React.PointerEvent | React.WheelEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const { s, ox, oy } = viewRef.current;
    return [(e.clientX - rect.left - ox) / s, (e.clientY - rect.top - oy) / s, e.clientX - rect.left, e.clientY - rect.top];
  };
  const hit = (wx: number, wy: number) => {
    const { s } = viewRef.current;
    let best: string | null = null, bd = (16 / s) ** 2;
    for (const c of CITIES) { const [x, y] = cityXY(c.id); const d = (x - wx) ** 2 + (y - wy) ** 2; if (d < bd) { bd = d; best = c.id; } }
    return best;
  };

  const sel = selected ? CITY[selected] : null;
  const directRoute = selected ? ROUTES.find((r) => (r.a === cur && r.b === selected) || (r.b === cur && r.a === selected)) : undefined;
  const directOpen = directRoute ? routeStatus(directRoute, cur, save) : null;
  const path = selected && selected !== cur ? findPath(cur, selected, save) : null;
  const canGo = !!path && path.length >= 2;

  return (
    <Modal onClose={onClose} className="map-wrap" wide>
      <canvas
        ref={canvasRef}
        className="map-canvas"
        onPointerDown={(e) => {
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          if (pointers.current.size === 2) { startPinch(); return; }
          if (pointers.current.size > 2) return;
          const v = viewRef.current; drag.current = { x: e.clientX, y: e.clientY, ox: v.ox, oy: v.oy, moved: false };
        }}
        onPointerMove={(e) => {
          if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch.current && pointers.current.size >= 2) { movePinch(); return; }
          if (drag.current) {
            const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
            if (Math.abs(dx) + Math.abs(dy) > 4) drag.current.moved = true;
            viewRef.current = { ...viewRef.current, ox: drag.current.ox + dx, oy: drag.current.oy + dy };
          } else { const [wx, wy] = toWorld(e); setHover(hit(wx, wy)); }
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          if (pinch.current) {
            // pinch ended: no tap-select; one finger may stay down and keep panning from here
            if (pointers.current.size < 2) pinch.current = null;
            if (pointers.current.size === 1) { const [p] = [...pointers.current.values()]; const v = viewRef.current; drag.current = { x: p.x, y: p.y, ox: v.ox, oy: v.oy, moved: true }; }
            return;
          }
          const d = drag.current; drag.current = null;
          if (d && !d.moved) { const [wx, wy] = toWorld(e); const h = hit(wx, wy); if (h) { audio.click(); setSelected(h); } }
        }}
        onPointerCancel={(e) => { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; drag.current = null; }}
        onWheel={(e) => {
          const [wx, wy, sx, sy] = toWorld(e);
          const v = viewRef.current;
          const s = Math.max(0.4, Math.min(8, v.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
          viewRef.current = { s, ox: sx - wx * s, oy: sy - wy * s };
        }}
      />
      <div className="map-side">
        <h2 style={{ margin: 0 }}>Railway Map</h2>
        <div className="muted">You are at <b style={{ color: 'var(--ink)' }}>{CITY[cur].name}</b>. {isTouch ? 'Drag to pan, pinch to zoom, tap a station.' : 'Drag to pan, scroll to zoom, click a station.'}</div>
        {!cleared(cur, save) && <div className="panel dark" style={{ padding: '6px 10px', fontSize: 17 }}>Meet {CITY[cur].character.name} on the platform to get your ticket stamped and open the lines out of {CITY[cur].name}.</div>}
        {sel && !isActive(sel.id) ? (
          <div className="panel" style={{ padding: 10 }}>
            <div className="title" style={{ fontSize: 26 }}>{sel.name} <span className="urdu" style={{ fontSize: 18 }}>{sel.urdu}</span></div>
            <div className="muted">{sel.region} · coming in the full game</div>
            <div style={{ margin: '6px 0' }}><i>{sel.caption}</i></div>
            <div style={{ fontSize: 16 }}>{sel.character.name}, {sel.character.role}, will be waiting here with a {sel.puzzle.type === 'rail' ? 'railway' : sel.puzzle.type} puzzle. Express trains in this demo pass through without stopping.</div>
          </div>
        ) : sel ? (
          <div className="panel" style={{ padding: 10 }}>
            <div className="title" style={{ fontSize: 26 }}>{sel.name} <span className="urdu" style={{ fontSize: 18 }}>{sel.urdu}</span></div>
            <div className="muted">{sel.region} · {save.visited[sel.id] ? (save.solved[sel.id] ? 'Visited · postcard collected' : 'Visited') : 'Not yet visited'}</div>
            <div style={{ margin: '6px 0' }}><i>{save.visited[sel.id] ? sel.caption : 'A station still waiting to be discovered.'}</i></div>
            {sel.imagined && <div style={{ fontSize: 16, color: '#7a2f36' }}>✦ {sel.imagined}</div>}
            {selected === cur ? <div className="muted">You are here.</div> : directRoute ? (
              <div className="col" style={{ gap: 4 }}>
                <div>{directRoute.train.name} · {directRoute.km} km · {Math.floor(directRoute.minutes / 60)}h {directRoute.minutes % 60}m</div>
                {directRoute.via.length > 0 && <div className="muted">via {directRoute.via.join(', ')}</div>}
                <div className="muted">Line type: {directRoute.kind}{directRoute.note ? ` · ${directRoute.note}` : ''}</div>
                {!directOpen?.open && <div style={{ color: '#b8453a' }}>{directOpen?.reason}</div>}
              </div>
            ) : canGo ? <div className="muted">Express through {path!.slice(1, -1).map((c) => CITY[c].name).join(', ')}</div> : <div className="muted">No open line from here yet. Explore nearby stations first.</div>}
            <div style={{ marginTop: 8 }}>
              <Btn variant="primary" disabled={!canGo} onClick={() => path && onTravel(path)}>{canGo ? (path!.length > 2 ? 'Take the express' : 'Board the train') : 'Unavailable'}</Btn>
            </div>
          </div>
        ) : (
          <div className="panel" style={{ padding: 10 }}>
            <b>Lines from {CITY[cur].name}</b>
            {routesFrom(cur).map((r) => {
              const o = other(r, cur); const st = routeStatus(r, cur, save);
              return <div key={r.id} className="entry-link" onClick={() => setSelected(o)}><span>{CITY[o].name}</span><span className="muted">{st.open ? `${r.km} km` : 'locked'}</span></div>;
            })}
          </div>
        )}
        <div className="legend">
          <svg width="22" height="10"><line x1="0" y1="5" x2="22" y2="5" stroke="#3a2a24" strokeWidth="3" /></svg><span>Main line</span>
          <svg width="22" height="10"><line x1="0" y1="5" x2="22" y2="5" stroke="#2c5a8a" strokeWidth="2" /></svg><span>Branch line</span>
          <svg width="22" height="10"><line x1="0" y1="5" x2="22" y2="5" stroke="#8a5a36" strokeWidth="2" strokeDasharray="5 3" /></svg><span>Heritage line (revived)</span>
          <svg width="22" height="10"><line x1="0" y1="5" x2="22" y2="5" stroke="#7a2f36" strokeWidth="2" strokeDasharray="2 3" /></svg><span>Imagined line (game only)</span>
          <svg width="22" height="12"><circle cx="11" cy="6" r="5" fill="#2f6b4f" stroke="#2b1f33" /></svg><span>Visited</span>
          <svg width="22" height="12"><circle cx="11" cy="6" r="5" fill="#fffaf0" stroke="#2b1f33" /></svg><span>Open from here</span>
          <svg width="22" height="12"><circle cx="11" cy="6" r="5" fill="#b9ad96" stroke="#2b1f33" /></svg><span>Locked / undiscovered</span>
          {DEMO && <><svg width="22" height="12"><circle cx="11" cy="6" r="4" fill="#d6c9ab" stroke="#8a7a62" /></svg><span>Coming in the full game</span></>}
        </div>
        <div className="muted" style={{ fontSize: 15 }}>Postcards: {postcardCount(store.get().save)}/{TOTAL}.{DEMO ? ' Grey dots are stations coming in the full game.' : ''} Some imagined lines open once you have collected enough postcards.</div>
      </div>
    </Modal>
  );
}

function drawRoute(ctx: CanvasRenderingContext2D, r: RouteDef, s: number, openFromHere: boolean, known: boolean) {
  const path = (r.mapPath ?? [r.a, r.b]).map(cityXY);
  const [ax, ay] = path[0], [bx, by] = path[path.length - 1];
  const k = 1 / s;
  const line = () => { ctx.beginPath(); path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
  ctx.save();
  if (openFromHere) {
    ctx.strokeStyle = 'rgba(232,194,90,0.8)'; ctx.lineWidth = 9 * k * 1.2; ctx.lineJoin = 'round';
    line();
  }
  const style = { mainline: ['#3a2a24', 3.2, []], branch: ['#2c5a8a', 2.2, []], heritage: ['#8a5a36', 2.2, [6, 4]], imagined: ['#7a2f36', 2.2, [2, 4]] }[r.kind] as [string, number, number[]];
  ctx.globalAlpha = known || openFromHere ? 1 : 0.55;
  ctx.strokeStyle = style[0]; ctx.lineWidth = style[1] * k * 1.3;
  ctx.setLineDash(style[2].map((d) => d * k * 1.4));
  line();
  void ax; void ay; void bx; void by;
  if (r.kind === 'mainline') for (let seg = 0; seg + 1 < path.length; seg++) {
    const [ax, ay] = path[seg], [bx, by] = path[seg + 1];
    // railway ties
    ctx.setLineDash([]); ctx.lineWidth = 1 * k;
    const len = Math.hypot(bx - ax, by - ay); const nx = -(by - ay) / len, ny = (bx - ax) / len;
    for (let d = 6 * k; d < len; d += 8 * k) { const x = ax + ((bx - ax) * d) / len, y = ay + ((by - ay) * d) / len; ctx.beginPath(); ctx.moveTo(x - nx * 3 * k, y - ny * 3 * k); ctx.lineTo(x + nx * 3 * k, y + ny * 3 * k); ctx.stroke(); }
  }
  ctx.restore();
}

/** The rest of the network, drawn faintly behind the playable lines. */
function drawFaint(ctx: CanvasRenderingContext2D, r: RouteDef, s: number) {
  const [ax, ay] = cityXY(r.a), [bx, by] = cityXY(r.b);
  ctx.save();
  ctx.strokeStyle = r.kind === 'imagined' ? 'rgba(122,47,54,0.35)' : 'rgba(90,70,55,0.35)';
  ctx.lineWidth = 1.6 / s;
  ctx.setLineDash(r.kind === 'mainline' || r.kind === 'branch' ? [] : [3 / s, 4 / s]);
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  ctx.restore();
}
