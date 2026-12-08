import { FishSpecies, StarRank } from '../types';

export interface DrawFishOptions {
  species: FishSpecies;
  stars: StarRank;
  phase: number;
  scale?: number;
  silhouette?: boolean;
  /** Facing right = 1, facing left = -1 */
  facing?: 1 | -1;
}

/**
 * Renders any of the 15 PomoPond species onto a 2D Canvas context centered at (0, 0),
 * facing right (+X) by default. Used by both the live Aquarium and FishIllustration thumbnails.
 */
export function drawFishOnContext(
  ctx: CanvasRenderingContext2D,
  options: DrawFishOptions
): void {
  const {
    species,
    stars,
    phase,
    scale = 1,
    silhouette = false,
    facing = 1,
  } = options;

  const starScale = stars === 3 ? 1.2 : stars === 2 ? 1.1 : 1.0;
  const finalScale = scale * starScale;

  ctx.save();
  ctx.scale(facing * finalScale, finalScale);

  // Subtle refined golden aura for 3-star fish
  if (!silhouette && stars === 3) {
    const pulse = 0.22 + Math.sin(phase * 1.4) * 0.06;
    const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
    grad.addColorStop(0, `rgba(251, 191, 36, ${pulse})`);
    grad.addColorStop(0.6, `rgba(251, 191, 36, ${pulse * 0.35})`);
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle bioluminescence for Ghost Leviathan / Celestial Koi / Moon Jellyfish
  if (
    !silhouette &&
    (species.shape === 'leviathan' ||
      species.shape === 'koi' ||
      species.shape === 'jellyfish')
  ) {
    const glowColor =
      species.shape === 'koi'
        ? 'rgba(253, 230, 138, 0.14)'
        : species.shape === 'jellyfish'
        ? 'rgba(167, 139, 250, 0.16)'
        : 'rgba(103, 232, 249, 0.18)';
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
    g.addColorStop(0, glowColor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
  }

  const c = silhouette
    ? {
        primary: '#1b2c36',
        secondary: '#15242d',
        accent: '#203542',
        fin: '#182832',
      }
    : species.colors;

  const wag = Math.sin(phase * 4.2) * 3.5;
  const gentle = Math.sin(phase * 2.4) * 2.2;

  switch (species.shape) {
    case 'guppy':
      drawGuppy(ctx, c, wag, silhouette);
      break;
    case 'tetra':
      drawTetra(ctx, c, wag, silhouette);
      break;
    case 'corydoras':
      drawCorydoras(ctx, c, wag, silhouette);
      break;
    case 'clownfish':
      drawClownfish(ctx, c, wag, silhouette);
      break;
    case 'tang':
      drawTang(ctx, c, wag, silhouette);
      break;
    case 'dragonet':
      drawDragonet(ctx, c, wag, silhouette);
      break;
    case 'seahorse':
      drawSeahorse(ctx, c, gentle, silhouette);
      break;
    case 'lionfish':
      drawLionfish(ctx, c, gentle, silhouette);
      break;
    case 'seadragon':
      drawSeadragon(ctx, c, gentle, silhouette);
      break;
    case 'manta':
      drawManta(ctx, c, phase, silhouette);
      break;
    case 'jellyfish':
      drawJellyfish(ctx, c, phase, silhouette);
      break;
    case 'oarfish':
      drawOarfish(ctx, c, phase, silhouette);
      break;
    case 'coelacanth':
      drawCoelacanth(ctx, c, wag, silhouette);
      break;
    case 'leviathan':
      drawLeviathan(ctx, c, phase, silhouette);
      break;
    case 'koi':
      drawKoi(ctx, c, phase, silhouette);
      break;
  }

  ctx.restore();
}

type Palette = { primary: string; secondary: string; accent: string; fin: string };

function drawEye(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, silhouette: boolean) {
  if (silhouette) return;
  ctx.fillStyle = '#071319';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.arc(x + r * 0.28, y - r * 0.28, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
}

function drawGuppy(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Flowing fan tail
  ctx.fillStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.85;
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.quadraticCurveTo(-24, -14 + wag, -30, -10 + wag * 1.2);
  ctx.quadraticCurveTo(-26, wag * 0.5, -30, 10 + wag * 1.2);
  ctx.quadraticCurveTo(-24, 14 + wag, -10, 0);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Dorsal fin
  ctx.fillStyle = c.accent;
  ctx.beginPath();
  ctx.moveTo(-4, -6);
  ctx.quadraticCurveTo(-11, -15 + wag * 0.4, -16, -6);
  ctx.closePath();
  ctx.fill();

  // Slender body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 15, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.fillStyle = c.secondary;
    ctx.beginPath();
    ctx.ellipse(2, -2.5, 12, 3.2, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
  drawEye(ctx, 10, -1.5, 2, sil);
}

function drawTetra(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Forked tail
  ctx.fillStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.7;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(-23, -8 + wag);
  ctx.lineTo(-18, wag * 0.3);
  ctx.lineTo(-23, 8 + wag);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Sleek body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 16, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // Iridescent cyan top stripe
    ctx.strokeStyle = c.secondary;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, -1.5);
    ctx.lineTo(13, -1.5);
    ctx.stroke();

    // Crimson rear stripe
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-11, 1.8);
    ctx.lineTo(2, 1.8);
    ctx.stroke();
  }
  drawEye(ctx, 11, -1.2, 2, sil);
}

function drawCorydoras(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-13, 1);
  ctx.lineTo(-24, -7 + wag);
  ctx.lineTo(-20, 1 + wag * 0.3);
  ctx.lineTo(-24, 8 + wag);
  ctx.closePath();
  ctx.fill();

  // Tall dorsal fin
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(4, -7);
  ctx.lineTo(-4, -17);
  ctx.lineTo(-9, -6);
  ctx.closePath();
  ctx.fill();

  // Arched top, flat bottom body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.moveTo(-14, 5);
  ctx.quadraticCurveTo(-12, -10, 4, -9);
  ctx.quadraticCurveTo(18, -7, 19, 4);
  ctx.quadraticCurveTo(4, 7, -14, 5);
  ctx.closePath();
  ctx.fill();

  if (!sil) {
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(5, 1, 6, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Tiny barbels
    ctx.strokeStyle = c.secondary;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(18, 4);
    ctx.lineTo(22, 7);
    ctx.moveTo(17, 5);
    ctx.lineTo(20, 8.5);
    ctx.stroke();
  }
  drawEye(ctx, 11, -2.5, 2.2, sil);
}

function drawClownfish(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Rounded tail
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.quadraticCurveTo(-26, -10 + wag, -26, wag * 0.5);
  ctx.quadraticCurveTo(-26, 10 + wag, -14, 0);
  ctx.fill();

  // Rounded dorsal & ventral fins
  ctx.beginPath();
  ctx.ellipse(-2, -9, 9, 4.5, -0.1, 0, Math.PI * 2);
  ctx.ellipse(-4, 9, 6, 3.5, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Plump body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 17, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // 3 Crisp white bands clipped to body
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(2, 0, 17, 10.5, 0, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = c.accent;
    ctx.strokeStyle = c.fin;
    ctx.lineWidth = 1.1;
    const bands = [
      { x: 9, w: 3.4 },
      { x: -1, w: 4.2 },
      { x: -11, w: 2.8 },
    ];
    for (const b of bands) {
      ctx.fillRect(b.x - b.w / 2, -13, b.w, 26);
      ctx.strokeRect(b.x - b.w / 2, -13, b.w, 26);
    }
    ctx.restore();
  }
  drawEye(ctx, 13, -2, 2.1, sil);
}

function drawTang(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Bright yellow triangular tail
  ctx.fillStyle = c.accent;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-27, -10 + wag);
  ctx.lineTo(-24, wag * 0.3);
  ctx.lineTo(-27, 10 + wag);
  ctx.closePath();
  ctx.fill();

  // Tall disc-like cobalt body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 18, 12.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // Signature dark palette marking
    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.moveTo(-12, -3);
    ctx.quadraticCurveTo(0, -11, 10, -4);
    ctx.quadraticCurveTo(0, 1, -12, -3);
    ctx.fill();

    // Yellow pectoral accent
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(1, 4, 5, 2.5, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  drawEye(ctx, 12.5, -2.5, 2.2, sil);
}

function drawDragonet(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Fan tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.quadraticCurveTo(-26, -11 + wag, -28, wag * 0.4);
  ctx.quadraticCurveTo(-26, 11 + wag, -14, 0);
  ctx.fill();

  // Flowing dorsal & pelvic fins
  ctx.fillStyle = c.secondary;
  ctx.beginPath();
  ctx.moveTo(4, -7);
  ctx.quadraticCurveTo(-2, -19 + wag * 0.3, -13, -7);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(4, 7);
  ctx.quadraticCurveTo(-4, 15, -13, 6);
  ctx.closePath();
  ctx.fill();

  // Body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 17, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // Ornate wavy stripes
    ctx.strokeStyle = c.secondary;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-10, -3);
    ctx.bezierCurveTo(-4, 4, 4, -5, 11, 2);
    ctx.stroke();

    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-8, 3);
    ctx.bezierCurveTo(-2, -3, 5, 5, 10, -2);
    ctx.stroke();
  }
  drawEye(ctx, 13, -2, 2.3, sil);
}

function drawSeahorse(ctx: CanvasRenderingContext2D, c: Palette, gentle: number, sil: boolean) {
  // Fluttering back dorsal fin
  ctx.fillStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.75;
  ctx.beginPath();
  ctx.ellipse(-9, -1, 5 + gentle * 0.5, 4, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Upright S-curve seahorse body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.moveTo(3, -18);
  ctx.quadraticCurveTo(10, -18, 12, -13);
  ctx.lineTo(18, -12); // snout
  ctx.lineTo(18, -9.5);
  ctx.lineTo(10, -9.5);
  ctx.quadraticCurveTo(8, -4, 9, 2);
  ctx.quadraticCurveTo(8, 10, 0, 15);
  ctx.quadraticCurveTo(-6, 18, -4, 22);
  ctx.quadraticCurveTo(2, 24, 4, 20);
  ctx.quadraticCurveTo(0, 21, -1, 18);
  ctx.quadraticCurveTo(-3, 14, -5, 8);
  ctx.quadraticCurveTo(-9, 0, -5, -8);
  ctx.quadraticCurveTo(-3, -15, 3, -18);
  ctx.closePath();
  ctx.fill();

  if (!sil) {
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.2;
    for (let y = -4; y <= 10; y += 4.5) {
      ctx.beginPath();
      ctx.moveTo(-4, y);
      ctx.lineTo(6, y + 1);
      ctx.stroke();
    }
  }
  drawEye(ctx, 6.5, -13.5, 2, sil);
}

function drawLionfish(ctx: CanvasRenderingContext2D, c: Palette, gentle: number, sil: boolean) {
  // Radiating dorsal & pectoral plumes
  ctx.strokeStyle = c.fin;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  const angles = [-2.5, -2.15, -1.8, -1.45, -1.1, -0.75, 2.4, 2.0, 1.55, 1.15];
  angles.forEach((a, idx) => {
    const len = idx < 6 ? 24 : 20;
    const sway = Math.sin(gentle + idx) * 2;
    ctx.beginPath();
    ctx.moveTo(-2, 0);
    ctx.quadraticCurveTo(
      Math.cos(a) * len * 0.5,
      Math.sin(a) * len * 0.5 + sway,
      Math.cos(a) * len,
      Math.sin(a) * len + sway
    );
    ctx.stroke();
  });

  // Tail
  ctx.fillStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.7;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-27, -9 + gentle);
  ctx.lineTo(-27, 9 + gentle);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 17, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(2, 0, 17, 10, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = c.secondary;
    for (let x = -11; x <= 11; x += 5.5) {
      ctx.fillRect(x, -12, 2.2, 24);
    }
    ctx.restore();
  }
  drawEye(ctx, 12, -2.5, 2.2, sil);
}

function drawSeadragon(ctx: CanvasRenderingContext2D, c: Palette, gentle: number, sil: boolean) {
  // Leafy kelp fronds
  ctx.fillStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.85;
  const fronds = [
    { x: -16, y: -6, rx: 7, ry: 3, rot: -0.7 },
    { x: -6, y: -12, rx: 8, ry: 3.2, rot: -1.1 },
    { x: 4, y: -10, rx: 6, ry: 2.8, rot: -0.6 },
    { x: -14, y: 8, rx: 7, ry: 3, rot: 0.7 },
    { x: -2, y: 11, rx: 8, ry: 3.2, rot: 1.0 },
    { x: -24, y: 2, rx: 8, ry: 3, rot: 0.2 },
  ];
  for (const f of fronds) {
    ctx.save();
    ctx.translate(f.x, f.y + gentle * 0.4);
    ctx.rotate(f.rot + gentle * 0.05);
    ctx.beginPath();
    ctx.ellipse(0, 0, f.rx, f.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Slender curving seadragon body + elongated snout
  ctx.strokeStyle = c.primary;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-22, 3 + gentle * 0.6);
  ctx.bezierCurveTo(-12, -7, 0, 7, 11, -3);
  ctx.stroke();

  // Snout
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(11, -3);
  ctx.lineTo(24, -5);
  ctx.stroke();

  drawEye(ctx, 12, -4.5, 1.9, sil);
}

function drawManta(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const flap = Math.sin(phase * 2.4) * 7;

  // Whip tail
  ctx.strokeStyle = c.secondary;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.quadraticCurveTo(-28, flap * 0.3, -38, flap * 0.5);
  ctx.stroke();

  // Sweeping diamond wings
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.quadraticCurveTo(6, -12, -4, -22 + flap);
  ctx.quadraticCurveTo(-12, -10, -16, 0);
  ctx.quadraticCurveTo(-12, 10, -4, 22 - flap * 0.5);
  ctx.quadraticCurveTo(6, 12, 22, 0);
  ctx.closePath();
  ctx.fill();

  if (!sil) {
    // Soft pale underbelly/shoulder chevrons
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.quadraticCurveTo(4, -7, -2, -11 + flap * 0.4);
    ctx.quadraticCurveTo(2, 0, -2, 11 - flap * 0.2);
    ctx.quadraticCurveTo(4, 7, 15, 0);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Cephalic fins
  ctx.fillStyle = c.secondary;
  ctx.beginPath();
  ctx.ellipse(22, -4, 4.5, 1.6, 0.2, 0, Math.PI * 2);
  ctx.ellipse(22, 4, 4.5, 1.6, -0.2, 0, Math.PI * 2);
  ctx.fill();

  drawEye(ctx, 15, -3.5, 1.6, sil);
}

function drawJellyfish(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const pulse = Math.sin(phase * 2.2);
  const bellW = 16 + pulse * 2;
  const bellH = 13 - pulse * 1.5;

  // Flowing trailing tentacles
  ctx.strokeStyle = c.fin;
  ctx.globalAlpha = sil ? 0.9 : 0.65;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  const offsets = [-9, -4.5, 0, 4.5, 9];
  offsets.forEach((ox, idx) => {
    const wave = Math.sin(phase * 2.6 + idx * 0.9) * 4;
    ctx.beginPath();
    ctx.moveTo(ox, 2);
    ctx.bezierCurveTo(ox + wave, 12, ox - wave, 20, ox + wave * 0.7, 27);
    ctx.stroke();
  });

  // Translucent dome bell
  ctx.fillStyle = c.primary;
  ctx.globalAlpha = sil ? 1 : 0.78;
  ctx.beginPath();
  ctx.ellipse(0, 2, bellW, bellH, 0, Math.PI, Math.PI * 2);
  ctx.quadraticCurveTo(bellW * 0.5, 6, 0, 4);
  ctx.quadraticCurveTo(-bellW * 0.5, 6, -bellW, 2);
  ctx.closePath();
  ctx.fill();

  if (!sil) {
    // Inner clover markings
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(-4, -3, 3.5, 2.2, -0.2, 0, Math.PI * 2);
    ctx.ellipse(4, -3, 3.5, 2.2, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawOarfish(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  // Undulating silver ribbon body
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= 10; i++) {
    const x = 22 - i * 5.2;
    const y = Math.sin(phase * 3.0 + i * 0.55) * (1.8 + i * 0.45);
    pts.push({ x, y });
  }

  // Crimson dorsal fin ribbon along top
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y - 4);
    else ctx.lineTo(p.x, p.y - 4.5);
  });
  ctx.stroke();

  // Flowing crimson head crown plumes
  ctx.strokeStyle = c.fin;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pts[0].x - 1, pts[0].y - 3);
  ctx.quadraticCurveTo(pts[0].x - 5, pts[0].y - 16, pts[0].x - 13, pts[0].y - 14);
  ctx.moveTo(pts[0].x + 1, pts[0].y - 2);
  ctx.quadraticCurveTo(pts[0].x + 2, pts[0].y - 15, pts[0].x - 6, pts[0].y - 18);
  ctx.stroke();

  // Silver tapered body
  ctx.strokeStyle = c.primary;
  ctx.lineCap = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    ctx.lineWidth = Math.max(2, 8.5 - i * 0.65);
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.stroke();
  }

  drawEye(ctx, pts[0].x - 2, pts[0].y - 1, 2.2, sil);
}

function drawCoelacanth(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Distinctive triple-lobed prehistoric tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.quadraticCurveTo(-29, -12 + wag, -32, -4 + wag);
  ctx.quadraticCurveTo(-36, wag * 0.5, -32, 4 + wag);
  ctx.quadraticCurveTo(-29, 12 + wag, -16, 0);
  ctx.fill();

  // Paired lobed fins
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.ellipse(-6, -12, 7, 3.8, -0.35, 0, Math.PI * 2);
  ctx.ellipse(5, -11, 5.5, 3, -0.25, 0, Math.PI * 2);
  ctx.ellipse(-5, 11, 7, 3.6, 0.35, 0, Math.PI * 2);
  ctx.ellipse(6, 10, 5.5, 3, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // Heavy ancient body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 21, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // Silver moonlit speckles
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.65;
    const spots = [
      [-8, -3], [-3, 2], [2, -4], [7, 1], [-11, 2], [0, 5], [10, -3], [-5, -6],
    ];
    for (const [sx, sy] of spots) {
      ctx.beginPath();
      ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawEye(ctx, 15, -2.5, 2.4, sil);
}

function drawLeviathan(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= 10; i++) {
    const x = 22 - i * 5.3;
    const y = Math.sin(phase * 2.6 + i * 0.5) * (2.2 + i * 0.55);
    pts.push({ x, y });
  }

  // Translucent spectral outer aura ribbon
  ctx.strokeStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.38;
  ctx.lineCap = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    ctx.lineWidth = Math.max(4, 15 - i * 1.1);
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.stroke();
  }

  // Flowing ghostly side fins
  ctx.fillStyle = c.primary;
  ctx.globalAlpha = sil ? 1 : 0.6;
  ctx.beginPath();
  ctx.moveTo(pts[1].x, pts[1].y);
  ctx.quadraticCurveTo(pts[1].x - 8, pts[1].y - 17, pts[3].x - 6, pts[3].y - 10);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(pts[1].x, pts[1].y);
  ctx.quadraticCurveTo(pts[1].x - 8, pts[1].y + 17, pts[3].x - 6, pts[3].y + 10);
  ctx.closePath();
  ctx.fill();

  // Luminous core spine
  ctx.globalAlpha = 1;
  ctx.strokeStyle = sil ? c.primary : c.accent;
  for (let i = 0; i < pts.length - 1; i++) {
    ctx.lineWidth = Math.max(2, 7.5 - i * 0.55);
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.stroke();
  }

  // Hammer-crest head
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(pts[0].x + 2, pts[0].y, 6, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.fillStyle = '#082f49';
    ctx.beginPath();
    ctx.arc(pts[0].x + 4, pts[0].y - 2.5, 1.7, 0, Math.PI * 2);
    ctx.arc(pts[0].x + 4, pts[0].y + 2.5, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawKoi(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const sway = Math.sin(phase * 3.0) * 4.5;

  // Flowing golden veil tail
  ctx.fillStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.85;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.quadraticCurveTo(-28, -15 + sway, -36, -9 + sway * 1.2);
  ctx.quadraticCurveTo(-27, sway * 0.4, -36, 9 + sway * 1.2);
  ctx.quadraticCurveTo(-28, 15 + sway, -14, 0);
  ctx.fill();

  // Flowing pectoral veil fins
  ctx.beginPath();
  ctx.ellipse(3, -11, 8, 4, -0.45, 0, Math.PI * 2);
  ctx.ellipse(3, 11, 8, 4, 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Graceful koi body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 20, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(2, 0, 20, 9.5, 0, 0, Math.PI * 2);
    ctx.clip();

    // Gold & vermilion ink-wash markings
    ctx.fillStyle = c.secondary;
    ctx.beginPath();
    ctx.ellipse(10, -2, 6.5, 5, 0.3, 0, Math.PI * 2);
    ctx.ellipse(-6, 2, 7.5, 5.2, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.ellipse(1, -3, 4.5, 3.8, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Delicate koi whiskers
    ctx.strokeStyle = c.fin;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(20, 2);
    ctx.quadraticCurveTo(24, 5, 23, 8);
    ctx.moveTo(20, -2);
    ctx.quadraticCurveTo(24, -5, 23, -8);
    ctx.stroke();
  }

  drawEye(ctx, 14, -2.5, 2, sil);
}
