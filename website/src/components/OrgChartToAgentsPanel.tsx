'use client';

import { useEffect, useRef } from 'react';

// Six of strategy.md's twelve named agent roles (message house source of truth).
// A subset keeps the panel legible at hero size; wording matches strategy.md verbatim.
const AGENT_TAGS = ['STRAT', 'POS', 'MKT', 'WRITE', 'BRAND', 'WEB'];

// One rich, cool-toned hue per agent node so the network reads as alive and
// distinct, while staying in the brand's blue family. Ignition Amber stays
// reserved for the hub's single pulse, per brand rule.
const AGENT_COLORS: [number, number, number][] = [
  [79, 70, 229], // indigo
  [37, 99, 235], // blue
  [2, 132, 199], // sky
  [8, 145, 178], // cyan
  [13, 148, 136], // teal
  [124, 58, 237], // violet
];

const IGNITION_AMBER: [number, number, number] = [255, 90, 31];
const READOUT_GRAY: [number, number, number] = [91, 100, 114];

function rgba([r, g, b]: [number, number, number], a: number) {
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

type Pt = { x: number; y: number };

// Normalized (0-1) node positions. Index 0 is the human in both structures:
// the box at the top of the pyramid becomes the hub of the network.
const ORG_POS: Pt[] = [
  { x: 0.5, y: 0.34 }, // YOU (head of the pyramid)
  { x: 0.3, y: 0.58 },
  { x: 0.7, y: 0.58 },
  { x: 0.14, y: 0.88 },
  { x: 0.38, y: 0.88 },
  { x: 0.62, y: 0.88 },
  { x: 0.86, y: 0.88 },
];

const ORG_LABELS = ['YOU', 'MGR', 'MGR', 'IC', 'IC', 'IC', 'IC'];

const ORG_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 5],
  [2, 6],
];

function networkPositions(): Pt[] {
  const center: Pt = { x: 0.5, y: 0.64 };
  const positions: Pt[] = [center];
  const radius = 0.28;
  for (let i = 0; i < AGENT_TAGS.length; i += 1) {
    const angle = (Math.PI * 2 * i) / AGENT_TAGS.length - Math.PI / 2;
    positions.push({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius * 0.82,
    });
  }
  return positions;
}

const NET_POS = networkPositions();
const NET_LABELS = ['YOU', ...AGENT_TAGS];
const NET_SPOKES: [number, number][] = AGENT_TAGS.map((_, i) => [0, i + 1]);

// Every satellite connects to every other satellite: the mesh that shows
// the roster shares one memory instead of reporting up a chain.
const NET_MESH: [number, number][] = [];
for (let i = 1; i <= AGENT_TAGS.length; i += 1) {
  for (let j = i + 1; j <= AGENT_TAGS.length; j += 1) {
    NET_MESH.push([i, j]);
  }
}

// Phase durations in ms.
const HOLD_ORG = 1700;
const MORPH_OUT = 1300;
const IGNITION = 500;
const HOLD_NET = 2600;
const MORPH_BACK = 1300;
const LOOP_MS = HOLD_ORG + MORPH_OUT + IGNITION + HOLD_NET + MORPH_BACK;

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function OrgChartToAgentsPanel() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const traditionalTitleRef = useRef<HTMLDivElement>(null);
  const agentTitleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let width = 0;
    let height = 0;

    function resize() {
      if (!container || !canvas) return;
      const rect = container.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    function point(p: Pt): Pt {
      return { x: p.x * width, y: p.y * height };
    }

    function drawEdge(a: Pt, b: Pt, color: [number, number, number], alpha: number, w = 1.25) {
      if (alpha <= 0) return;
      const pa = point(a);
      const pb = point(b);
      ctx!.beginPath();
      ctx!.moveTo(pa.x, pa.y);
      ctx!.lineTo(pb.x, pb.y);
      ctx!.lineWidth = w;
      ctx!.strokeStyle = rgba(color, alpha);
      ctx!.stroke();
    }

    function drawHalo(center: Pt, strength: number) {
      if (strength <= 0) return;
      const pc = point(center);
      const radius = Math.min(width, height) * 0.5;
      const grad = ctx!.createRadialGradient(pc.x, pc.y, radius * 0.1, pc.x, pc.y, radius);
      grad.addColorStop(0, rgba(AGENT_COLORS[1], 0.16 * strength));
      grad.addColorStop(0.6, rgba(AGENT_COLORS[5], 0.08 * strength));
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx!.fillStyle = grad;
      ctx!.fillRect(0, 0, width, height);
    }

    function drawNode(
      p: Pt,
      label: string,
      isHub: boolean,
      color: [number, number, number],
      glow: number,
    ) {
      const pp = point(p);
      const r = isHub ? 23 : 18;

      if (glow > 0) {
        ctx!.beginPath();
        ctx!.arc(pp.x, pp.y, r + 10 + glow * 24, 0, Math.PI * 2);
        ctx!.strokeStyle = rgba(IGNITION_AMBER, glow * 0.65);
        ctx!.lineWidth = 2;
        ctx!.stroke();
      }

      ctx!.save();
      ctx!.shadowColor = 'rgba(11, 14, 20, 0.22)';
      ctx!.shadowBlur = 10;
      ctx!.shadowOffsetY = 3;

      const grad = ctx!.createRadialGradient(
        pp.x - r * 0.35,
        pp.y - r * 0.4,
        r * 0.15,
        pp.x,
        pp.y,
        r,
      );
      const [cr, cg, cb] = color;
      grad.addColorStop(0, `rgb(${Math.min(255, cr + 90)}, ${Math.min(255, cg + 90)}, ${Math.min(255, cb + 90)})`);
      grad.addColorStop(0.55, `rgb(${cr}, ${cg}, ${cb})`);
      grad.addColorStop(1, `rgb(${Math.max(0, cr - 30)}, ${Math.max(0, cg - 30)}, ${Math.max(0, cb - 30)})`);

      ctx!.beginPath();
      ctx!.arc(pp.x, pp.y, r, 0, Math.PI * 2);
      ctx!.fillStyle = grad;
      ctx!.fill();
      ctx!.restore();

      ctx!.beginPath();
      ctx!.arc(pp.x, pp.y, r, 0, Math.PI * 2);
      ctx!.lineWidth = 1.5;
      ctx!.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx!.stroke();

      ctx!.font = `700 ${isHub ? 10 : 9}px var(--font-mono), ui-monospace, monospace`;
      ctx!.textAlign = 'center';
      ctx!.textBaseline = 'middle';
      ctx!.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx!.fillText(label, pp.x, pp.y + 0.5);
      ctx!.textAlign = 'left';
    }

    function draw(orgT: number, glow: number) {
      // orgT: 1 = fully traditional org chart, 0 = fully agent network.
      ctx!.clearRect(0, 0, width, height);

      const netStrength = 1 - orgT;
      const hubPos = {
        x: lerp(NET_POS[0].x, ORG_POS[0].x, orgT),
        y: lerp(NET_POS[0].y, ORG_POS[0].y, orgT),
      };
      drawHalo(hubPos, netStrength * 0.9);

      ORG_EDGES.forEach(([a, b]) => drawEdge(ORG_POS[a], ORG_POS[b], READOUT_GRAY, orgT * 0.45, 1.5));
      NET_MESH.forEach(([a, b]) => drawEdge(NET_POS[a], NET_POS[b], AGENT_COLORS[3], netStrength * 0.16, 1));
      NET_SPOKES.forEach(([a, b]) =>
        drawEdge(NET_POS[a], NET_POS[b], AGENT_COLORS[1], netStrength * 0.6, 1.5),
      );

      for (let i = 0; i < ORG_POS.length; i += 1) {
        const p = {
          x: lerp(NET_POS[i].x, ORG_POS[i].x, orgT),
          y: lerp(NET_POS[i].y, ORG_POS[i].y, orgT),
        };
        const label = orgT > 0.5 ? ORG_LABELS[i] : NET_LABELS[i];
        const netColor: [number, number, number] = i === 0 ? IGNITION_AMBER : AGENT_COLORS[i - 1];
        const orgColor: [number, number, number] = i === 0 ? [124, 132, 148] : READOUT_GRAY;
        const color: [number, number, number] = [
          lerp(netColor[0], orgColor[0], orgT),
          lerp(netColor[1], orgColor[1], orgT),
          lerp(netColor[2], orgColor[2], orgT),
        ];
        drawNode(p, label, i === 0, color, i === 0 ? glow : 0);
      }

      if (traditionalTitleRef.current) {
        traditionalTitleRef.current.style.opacity = String(Math.max(0, orgT * 1.4 - 0.4));
      }
      if (agentTitleRef.current) {
        agentTitleRef.current.style.opacity = String(Math.max(0, netStrength * 1.4 - 0.4));
      }
    }

    function staticFrame() {
      draw(0, 0);
    }

    let raf = 0;
    let stopped = false;
    let loopStart = 0;

    function frame(now: number) {
      if (stopped) return;
      if (loopStart === 0) loopStart = now;
      const elapsed = (now - loopStart) % LOOP_MS;

      let orgT = 1;
      let glow = 0;

      if (elapsed < HOLD_ORG) {
        orgT = 1;
      } else if (elapsed < HOLD_ORG + MORPH_OUT) {
        const t = (elapsed - HOLD_ORG) / MORPH_OUT;
        orgT = 1 - easeInOut(t);
      } else if (elapsed < HOLD_ORG + MORPH_OUT + IGNITION) {
        orgT = 0;
        const t = (elapsed - HOLD_ORG - MORPH_OUT) / IGNITION;
        glow = Math.sin(t * Math.PI);
      } else if (elapsed < HOLD_ORG + MORPH_OUT + IGNITION + HOLD_NET) {
        orgT = 0;
      } else {
        const t = (elapsed - (HOLD_ORG + MORPH_OUT + IGNITION + HOLD_NET)) / MORPH_BACK;
        orgT = easeInOut(t);
      }

      draw(orgT, glow);
      raf = requestAnimationFrame(frame);
    }

    if (reducedMotion) {
      staticFrame();
    } else {
      raf = requestAnimationFrame(frame);
    }

    function onVisibility() {
      if (reducedMotion) return;
      if (document.hidden) {
        stopped = true;
        cancelAnimationFrame(raf);
      } else {
        stopped = false;
        loopStart = 0;
        raf = requestAnimationFrame(frame);
      }
    }
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="relative aspect-[5/6] w-full overflow-hidden rounded-md border-2 border-ink bg-gradient-to-b from-neutral-100 to-panel sm:aspect-[4/3]"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-panel/85 via-panel/40 to-transparent px-5 pt-5 pb-3 text-center">
        <div ref={traditionalTitleRef} className="absolute inset-x-5 top-5 transition-opacity">
          <p className="font-mono-data text-xs uppercase tracking-[0.14em] text-neutral-600">
            Traditional marketing
          </p>
        </div>
        <div ref={agentTitleRef} className="absolute inset-x-5 top-5 transition-opacity">
          <p className="font-mono-data text-xs uppercase tracking-[0.14em] text-primary">
            Agent marketing
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            One shared memory. Every role moves at the same speed you do.
          </p>
        </div>
      </div>
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0" />
    </div>
  );
}
