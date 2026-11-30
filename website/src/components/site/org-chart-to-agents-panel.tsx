'use client';

// One canvas animation (brand-contract.md 5.6): the geometry, the draw loop and the reduced-motion
// fallback share state, so the file stays whole rather than split across modules.

import { useEffect, useRef } from 'react';

// The eight live agents of the agent team (company.md §2, D13), one node each.
const AGENT_TAGS = ['CO', 'INTEL', 'BRAND', 'WEB', 'CAMP', 'CONTENT', 'PERF', 'OPS'];

// Flat fills from the brand's blue-and-graphite family; Ignition Amber stays reserved for the
// hub's single pulse (brand-contract.md 5.5).
const AGENT_COLORS: [number, number, number][] = [
  [47, 92, 255], // Telemetry Blue
  [31, 69, 214], // Telemetry Blue Hover
  [11, 14, 20], // Deep Graphite
  [91, 100, 114], // Readout Gray
  [47, 92, 255],
  [31, 69, 214],
  [11, 14, 20],
  [91, 100, 114],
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
  { x: 0.5, y: 0.32 }, // YOU (head of the pyramid)
  { x: 0.28, y: 0.56 },
  { x: 0.72, y: 0.56 },
  { x: 0.1, y: 0.84 },
  { x: 0.26, y: 0.84 },
  { x: 0.42, y: 0.84 },
  { x: 0.58, y: 0.84 },
  { x: 0.74, y: 0.84 },
  { x: 0.9, y: 0.84 },
];

const ORG_LABELS = ['YOU', 'MGR', 'MGR', 'IC', 'IC', 'IC', 'IC', 'IC', 'IC'];

const ORG_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [2, 6],
  [2, 7],
  [2, 8],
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

    function drawNode(
      p: Pt,
      label: string,
      isHub: boolean,
      color: [number, number, number],
      glow: number,
    ) {
      const pp = point(p);
      const r = isHub ? 24 : 21;

      if (glow > 0) {
        ctx!.beginPath();
        ctx!.arc(pp.x, pp.y, r + 10 + glow * 24, 0, Math.PI * 2);
        ctx!.strokeStyle = rgba(IGNITION_AMBER, glow * 0.65);
        ctx!.lineWidth = 2;
        ctx!.stroke();
      }

      ctx!.beginPath();
      ctx!.arc(pp.x, pp.y, r, 0, Math.PI * 2);
      ctx!.fillStyle = rgba(color, 1);
      ctx!.fill();

      ctx!.beginPath();
      ctx!.arc(pp.x, pp.y, r, 0, Math.PI * 2);
      ctx!.lineWidth = 1.5;
      ctx!.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx!.stroke();

      ctx!.font = `700 ${isHub ? 10 : 8}px var(--font-mono), ui-monospace, monospace`;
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

      ORG_EDGES.forEach(([a, b]) => drawEdge(ORG_POS[a], ORG_POS[b], READOUT_GRAY, orgT * 0.45, 1.5));
      NET_MESH.forEach(([a, b]) => drawEdge(NET_POS[a], NET_POS[b], READOUT_GRAY, netStrength * 0.18, 1));
      NET_SPOKES.forEach(([a, b]) =>
        drawEdge(NET_POS[a], NET_POS[b], AGENT_COLORS[0], netStrength * 0.6, 1.5),
      );

      for (let i = 0; i < ORG_POS.length; i += 1) {
        const p = {
          x: lerp(NET_POS[i].x, ORG_POS[i].x, orgT),
          y: lerp(NET_POS[i].y, ORG_POS[i].y, orgT),
        };
        const label = orgT > 0.5 ? ORG_LABELS[i] : NET_LABELS[i];
        const netColor: [number, number, number] = i === 0 ? IGNITION_AMBER : AGENT_COLORS[i - 1];
        const orgColor: [number, number, number] = READOUT_GRAY;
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
      className="relative aspect-5/6 w-full overflow-hidden rounded-panel border border-border-subtle bg-surface-sunken sm:aspect-4/3"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-5 pt-5 text-center">
        <div ref={traditionalTitleRef} className="absolute inset-x-5 top-5">
          <p className="font-mono text-micro uppercase tracking-eyebrow text-ink-body">
            Traditional marketing
          </p>
        </div>
        <div ref={agentTitleRef} className="absolute inset-x-5 top-5">
          <p className="font-mono text-micro uppercase tracking-eyebrow text-action-primary">
            The agent team
          </p>
          <p className="mt-1 text-micro text-ink-body">
            One shared memory. Every role moves at the same speed you do.
          </p>
        </div>
      </div>
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0" />
    </div>
  );
}
