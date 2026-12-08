import React, { useEffect, useRef, useState } from 'react';
import { getFishEffectiveGoldPerHour, SPECIES_BY_ID } from '../data/species';
import { OwnedFish, RARITY_META } from '../types';
import { drawFishOnContext } from '../utils/fishArt';

interface AquariumCanvasProps {
  activeFish: OwnedFish[];
}

interface Swimmer {
  id: string;
  speciesId: string;
  stars: 1 | 2 | 3;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  phase: number;
  bobFreq: number;
  bobAmp: number;
  retargetTimer: number;
}

interface Bubble {
  x: number;
  y: number;
  r: number;
  speed: number;
  wobblePhase: number;
  alpha: number;
}

interface DustMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
}

interface HoveredInfo {
  name: string;
  rarityLabel: string;
  rarityHex: string;
  stars: 1 | 2 | 3;
  goldPerHour: number;
  x: number;
  y: number;
}

export const AquariumCanvas: React.FC<AquariumCanvasProps> = ({ activeFish }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const swimmersRef = useRef<Map<string, Swimmer>>(new Map());
  const bubblesRef = useRef<Bubble[]>([]);
  const motesRef = useRef<DustMote[]>([]);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 1200, h: 700 });
  const [hovered, setHovered] = useState<HoveredInfo | null>(null);

  // Sync activeFish list into live swimmers without resetting positions of existing fish
  useEffect(() => {
    const map = swimmersRef.current;
    const activeIds = new Set(activeFish.map((f) => f.id));

    for (const existingId of map.keys()) {
      if (!activeIds.has(existingId)) {
        map.delete(existingId);
      }
    }

    const { w, h } = sizeRef.current;
    for (const fish of activeFish) {
      const existing = map.get(fish.id);
      if (existing) {
        existing.stars = fish.stars;
        continue;
      }
      const species = SPECIES_BY_ID[fish.speciesId];
      if (!species) continue;

      const minY = h * species.depthRange[0];
      const maxY = h * species.depthRange[1];
      const startX = 90 + Math.random() * Math.max(120, w - 180);
      const startY = minY + Math.random() * Math.max(40, maxY - minY);
      const facing: 1 | -1 = Math.random() > 0.5 ? 1 : -1;

      map.set(fish.id, {
        id: fish.id,
        speciesId: fish.speciesId,
        stars: fish.stars,
        x: startX,
        y: startY,
        vx: facing * species.speed * 0.65,
        vy: 0,
        targetX: 90 + Math.random() * Math.max(120, w - 180),
        targetY: minY + Math.random() * Math.max(40, maxY - minY),
        facing,
        phase: Math.random() * Math.PI * 2,
        bobFreq: 0.7 + Math.random() * 0.6,
        bobAmp: 4 + Math.random() * 6,
        retargetTimer: 2 + Math.random() * 4,
      });
    }
  }, [activeFish]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(320, rect.width);
      const h = Math.max(320, rect.height);
      sizeRef.current = { w, h };

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Initialize ambient bubbles & motes on first size
      if (bubblesRef.current.length === 0) {
        bubblesRef.current = Array.from({ length: 18 }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 1.5 + Math.random() * 3.2,
          speed: 12 + Math.random() * 18,
          wobblePhase: Math.random() * Math.PI * 2,
          alpha: 0.08 + Math.random() * 0.14,
        }));
      }
      if (motesRef.current.length === 0) {
        motesRef.current = Array.from({ length: 28 }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 0.8 + Math.random() * 1.4,
          vx: (Math.random() - 0.5) * 4,
          vy: -1 - Math.random() * 3,
          alpha: 0.06 + Math.random() * 0.1,
        }));
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let hoverCheckTick = 0;

    // Static seabed kelp positions (deterministic)
    const kelpStalks = [
      { rx: 0.08, h: 115, blades: 4, phase: 0.2 },
      { rx: 0.11, h: 82, blades: 3, phase: 1.4 },
      { rx: 0.14, h: 64, blades: 3, phase: 2.5 },
      { rx: 0.84, h: 98, blades: 4, phase: 0.9 },
      { rx: 0.88, h: 130, blades: 5, phase: 2.1 },
      { rx: 0.92, h: 74, blades: 3, phase: 3.3 },
    ];

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const { w, h } = sizeRef.current;

      // 1. Calm deep-water backdrop gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, '#0a1c24');
      bgGrad.addColorStop(0.45, '#08171f');
      bgGrad.addColorStop(1, '#050e14');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Subtle volumetric surface light rays
      ctx.save();
      const rays = [
        { x: w * 0.18, topW: 90, botW: 210, alpha: 0.032 },
        { x: w * 0.48, topW: 130, botW: 290, alpha: 0.04 },
        { x: w * 0.76, topW: 80, botW: 190, alpha: 0.028 },
      ];
      rays.forEach((ray, idx) => {
        const drift = Math.sin(elapsed * 0.28 + idx * 1.7) * 24;
        const rayGrad = ctx.createLinearGradient(0, 0, 0, h * 0.82);
        rayGrad.addColorStop(0, `rgba(125, 211, 252, ${ray.alpha})`);
        rayGrad.addColorStop(0.65, `rgba(45, 212, 191, ${ray.alpha * 0.35})`);
        rayGrad.addColorStop(1, 'rgba(45, 212, 191, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(ray.x - ray.topW / 2 + drift, 0);
        ctx.lineTo(ray.x + ray.topW / 2 + drift, 0);
        ctx.lineTo(ray.x + ray.botW / 2 + drift * 1.4 + 45, h * 0.85);
        ctx.lineTo(ray.x - ray.botW / 2 + drift * 1.4 + 45, h * 0.85);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();

      // 3. Subtle distant seabed ridge + calm swaying seagrass
      ctx.save();
      ctx.fillStyle = '#040b10';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h - 34);
      ctx.quadraticCurveTo(w * 0.25, h - 54, w * 0.52, h - 32);
      ctx.quadraticCurveTo(w * 0.78, h - 16, w, h - 42);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Minimalist swaying seagrass blades
      kelpStalks.forEach((stalk) => {
        const baseX = stalk.rx * w;
        const baseY = h - 22;
        const sway = Math.sin(elapsed * 0.9 + stalk.phase) * 14;
        ctx.strokeStyle = 'rgba(20, 74, 82, 0.38)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.quadraticCurveTo(
          baseX + sway * 0.5,
          baseY - stalk.h * 0.55,
          baseX + sway,
          baseY - stalk.h
        );
        ctx.stroke();
      });
      ctx.restore();

      // 4. Drifting micro-particles
      for (const m of motesRef.current) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < -5) {
          m.y = h + 5;
          m.x = Math.random() * w;
        }
        if (m.x < -5) m.x = w + 5;
        if (m.x > w + 5) m.x = -5;
        ctx.fillStyle = `rgba(186, 230, 253, ${m.alpha})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Update & draw swimming fish
      let hitSwimmer: Swimmer | null = null;
      const pointer = pointerRef.current;

      for (const swimmer of swimmersRef.current.values()) {
        const species = SPECIES_BY_ID[swimmer.speciesId];
        if (!species) continue;

        swimmer.phase += dt;
        swimmer.retargetTimer -= dt;

        const minY = Math.max(76, h * species.depthRange[0]);
        const maxY = Math.min(h - 72, h * species.depthRange[1]);

        const dx = swimmer.targetX - swimmer.x;
        const dy = swimmer.targetY - swimmer.y;
        const dist = Math.hypot(dx, dy);

        if (dist < 48 || swimmer.retargetTimer <= 0) {
          swimmer.targetX = 80 + Math.random() * Math.max(140, w - 160);
          swimmer.targetY = minY + Math.random() * Math.max(30, maxY - minY);
          swimmer.retargetTimer = 4 + Math.random() * 6;
        }

        const desiredSpeed = species.speed;
        const desiredVx = dist > 1 ? (dx / dist) * desiredSpeed : 0;
        const desiredVy = dist > 1 ? (dy / dist) * (desiredSpeed * 0.5) : 0;

        // Smooth organic steering
        const steer = 1 - Math.exp(-dt * 1.4);
        swimmer.vx += (desiredVx - swimmer.vx) * steer;
        swimmer.vy += (desiredVy - swimmer.vy) * steer;

        swimmer.x += swimmer.vx * dt;
        swimmer.y += swimmer.vy * dt;

        // Soft margin clamping
        if (swimmer.x < 56) {
          swimmer.x = 56;
          swimmer.vx = Math.abs(swimmer.vx);
        } else if (swimmer.x > w - 56) {
          swimmer.x = w - 56;
          swimmer.vx = -Math.abs(swimmer.vx);
        }
        if (swimmer.y < minY - 12) swimmer.y = minY - 12;
        if (swimmer.y > maxY + 12) swimmer.y = maxY + 12;

        // Hysteresis so fish don't jitter when turning
        if (swimmer.vx > 3.5) swimmer.facing = 1;
        else if (swimmer.vx < -3.5) swimmer.facing = -1;

        const bobY = Math.sin(swimmer.phase * swimmer.bobFreq * Math.PI) * swimmer.bobAmp;
        const drawX = swimmer.x;
        const drawY = swimmer.y + bobY;

        // Subtle pitch angle following gentle vertical swim
        const tilt = Math.max(-0.18, Math.min(0.18, (swimmer.vy / Math.max(12, desiredSpeed)) * 0.25));

        ctx.save();
        ctx.translate(drawX, drawY);
        if (species.shape !== 'seahorse' && species.shape !== 'jellyfish') {
          ctx.rotate(tilt * swimmer.facing);
        }
        drawFishOnContext(ctx, {
          species,
          stars: swimmer.stars,
          phase: swimmer.phase,
          scale: species.size * 1.15,
          facing: swimmer.facing,
        });
        ctx.restore();

        if (pointer && Math.hypot(pointer.x - drawX, pointer.y - drawY) < 34 * species.size) {
          hitSwimmer = swimmer;
        }
      }

      // 6. Occasional ambient bubbles rising calmly
      for (const b of bubblesRef.current) {
        b.y -= b.speed * dt;
        b.wobblePhase += dt * 1.8;
        const bx = b.x + Math.sin(b.wobblePhase) * 6;
        if (b.y < -12) {
          b.y = h + 10 + Math.random() * 40;
          b.x = Math.random() * w;
        }
        ctx.strokeStyle = `rgba(186, 230, 253, ${b.alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(bx, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `rgba(224, 242, 254, ${b.alpha * 0.7})`;
        ctx.beginPath();
        ctx.arc(bx - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }

      // Throttle React hover tooltip updates slightly for smooth 60fps rendering
      hoverCheckTick++;
      if (hoverCheckTick % 6 === 0) {
        if (hitSwimmer) {
          const sp = SPECIES_BY_ID[hitSwimmer.speciesId];
          if (sp) {
            const meta = RARITY_META[sp.rarity];
            setHovered({
              name: sp.name,
              rarityLabel: meta.label,
              rarityHex: meta.hex,
              stars: hitSwimmer.stars,
              goldPerHour: getFishEffectiveGoldPerHour(sp.id, hitSwimmer.stars),
              x: hitSwimmer.x,
              y: hitSwimmer.y,
            });
          }
        } else {
          setHovered((prev) => (prev ? null : prev));
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handleMouseLeave = () => {
    pointerRef.current = null;
    setHovered(null);
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative w-full h-full overflow-hidden select-none"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Subtle hover inspection pill */}
      {hovered && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full px-3 py-1.5 rounded-lg bg-[#08151d]/90 border border-white/10 backdrop-blur-md shadow-xl text-xs transition-opacity duration-150"
          style={{
            left: Math.min(Math.max(hovered.x, 90), sizeRef.current.w - 90),
            top: Math.max(hovered.y - 26, 60),
          }}
        >
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: hovered.rarityHex }}
            />
            <span className="font-medium text-slate-100">{hovered.name}</span>
            <span className="text-amber-300/90 tracking-tight">
              {'★'.repeat(hovered.stars)}
            </span>
            <span className="text-slate-400 tabular-nums">
              {hovered.goldPerHour.toLocaleString()} G/hr
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
