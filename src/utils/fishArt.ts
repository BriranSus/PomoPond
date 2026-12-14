import { FishSpecies, StarRank } from '../types';

export interface DrawFishOptions {
  species: FishSpecies;
  stars: StarRank;
  phase: number;
  scale?: number;
  silhouette?: boolean;
  /** Facing right = 1, facing left = -1 */
  facing?: 1 | -1;
  /** Shiny palette swap + iridescent shimmer (purely cosmetic) */
  shiny?: boolean;
}

type Palette = { primary: string; secondary: string; accent: string; fin: string };

// --- Shiny palette ---------------------------------------------------------------

function hexToHsl(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, sat, l];
}

function hslToHex(h: number, sat: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  const toHex = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v + m)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Shiny palette: rotates every color by the species' `shinyHue` and boosts saturation so
 * even pale species (e.g. Albino Corydoras) get a clearly different, vivid look.
 */
export function shinyColor(hex: string, hueShift: number): string {
  const hsl = hexToHsl(hex);
  if (!hsl) return hex;
  const [h, sat, l] = hsl;
  const boostedSat = Math.min(1, sat * 1.2 + 0.28);
  const balancedL = Math.min(0.8, Math.max(0.22, l));
  return hslToHex(h + hueShift, boostedSat, balancedL);
}

const shinyPaletteCache = new Map<string, Palette>();

export function getFishPalette(species: FishSpecies, shiny: boolean): Palette {
  if (!shiny) return species.colors;
  const cached = shinyPaletteCache.get(species.id);
  if (cached) return cached;
  const c = species.colors;
  const palette: Palette = {
    primary: shinyColor(c.primary, species.shinyHue),
    secondary: shinyColor(c.secondary, species.shinyHue),
    accent: shinyColor(c.accent, species.shinyHue + 30),
    fin: shinyColor(c.fin, species.shinyHue),
  };
  shinyPaletteCache.set(species.id, palette);
  return palette;
}

function hslToRgba(h: number, sat: number, l: number, a: number): string {
  const hex = hslToHex(h, sat, l);
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a.toFixed(3)})`;
}

/** Soft rainbow glow behind a Shiny fish (drawn before the body). */
function drawShinyAura(ctx: CanvasRenderingContext2D, phase: number): void {
  const hue = (phase * 70) % 360;
  const pulse = 0.2 + Math.sin(phase * 2.2) * 0.05;
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 40);
  g.addColorStop(0, hslToRgba(hue, 0.95, 0.72, pulse));
  g.addColorStop(0.55, hslToRgba(hue + 80, 0.95, 0.7, pulse * 0.45));
  g.addColorStop(1, hslToRgba(hue + 160, 0.95, 0.7, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 40, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Iridescent shimmer drawn over a Shiny fish: a glint streak that sweeps across the body
 * every couple of seconds, plus three color-cycling glints orbiting the fish.
 * Uses only solid strokes/fills (no large transparent gradients) so it renders the same in
 * every canvas implementation.
 */
function drawShinyShimmer(ctx: CanvasRenderingContext2D, phase: number): void {
  ctx.save();
  const hue = (phase * 90) % 360;

  // Glint streak: travels from tail to head, brightest mid-body
  const t = (phase * 0.5) % 1;
  const x = -22 + t * 40;
  const envelope = Math.sin(t * Math.PI);
  if (envelope > 0.05) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = hslToRgba(hue, 1, 0.9, 0.55 * envelope);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - 2.5, 5);
    ctx.lineTo(x + 2.5, -5);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.7 * envelope).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 1.8, 3.6);
    ctx.lineTo(x + 1.8, -3.6);
    ctx.stroke();
  }

  // Orbiting glints
  for (let i = 0; i < 3; i++) {
    const a = phase * 1.3 + (i * Math.PI * 2) / 3;
    const twinkle = Math.max(0, Math.sin(phase * 3.1 + i * 2.1));
    if (twinkle < 0.05) continue;
    ctx.fillStyle = hslToRgba(hue + i * 120, 1, 0.82, 0.7 * twinkle);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 26, Math.sin(a) * 15, 1.1 + twinkle * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Renders any PomoPond species onto a 2D Canvas context centered at (0, 0),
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
    shiny = false,
  } = options;
  const showShiny = shiny && !silhouette;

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

  if (showShiny) drawShinyAura(ctx, phase);

  // Subtle bioluminescence for Ghost Leviathan / Celestial Koi / Moon Jellyfish
  if (
    !silhouette &&
    (species.shape === 'leviathan' ||
      species.shape === 'koi' ||
      species.shape === 'jellyfish' ||
      species.shape === 'eclipsekoi' ||
      species.shape === 'twinjelly' ||
      species.shape === 'hyperleviathan')
  ) {
    const glowColor =
      species.shape === 'koi' || species.shape === 'eclipsekoi'
        ? 'rgba(253, 230, 138, 0.14)'
        : species.shape === 'jellyfish' || species.shape === 'twinjelly'
        ? 'rgba(167, 139, 250, 0.16)'
        : species.shape === 'hyperleviathan'
        ? 'rgba(244, 114, 182, 0.16)'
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
    : getFishPalette(species, showShiny);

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
    case 'minnow':
      drawMinnow(ctx, c, wag, silhouette);
      break;
    case 'betta':
      drawBetta(ctx, c, phase, silhouette);
      break;
    case 'rasbora':
      drawRasbora(ctx, c, wag, silhouette);
      break;
    case 'lanternfish':
      drawLanternfish(ctx, c, wag, phase, silhouette);
      break;
    case 'loach':
      drawLoach(ctx, c, phase, silhouette);
      break;
    case 'shrimp':
      drawShrimp(ctx, c, phase, silhouette);
      break;
    case 'angelfish':
      drawAngelfish(ctx, c, gentle, silhouette);
      break;
    case 'triggerfish':
      drawTriggerfish(ctx, c, wag, silhouette);
      break;
    case 'monkfish':
      drawMonkfish(ctx, c, phase, silhouette);
      break;
    case 'nautilus':
      drawNautilus(ctx, c, phase, silhouette);
      break;
    case 'dragon':
      drawDragon(ctx, c, phase, silhouette);
      break;
    case 'eagleray':
      drawEagleRay(ctx, c, phase, silhouette);
      break;
    case 'twinjelly':
      drawTwinJelly(ctx, c, phase, silhouette);
      break;
    case 'eclipsekoi':
      drawEclipseKoi(ctx, c, phase, silhouette);
      break;
    case 'hyperleviathan':
      drawHyperLeviathan(ctx, c, phase, silhouette);
      break;
  }

  if (showShiny) drawShinyShimmer(ctx, phase);

  ctx.restore();
}

/**
 * Draws the 3D front-facing (head toward viewer) or back-facing (tail toward viewer)
 * cross-section used during the turntable spin dance so fish smoothly turn in 3D instead
 * of collapsing into a flat 2D sliver or stretching horizontally.
 */
export function drawFishEdgeProfile(
  ctx: CanvasRenderingContext2D,
  options: {
    species: FishSpecies;
    stars: StarRank;
    phase: number;
    scale?: number;
    shiny?: boolean;
    /** True when the fish's head is facing the viewer (front half of the turn). */
    front: boolean;
  }
): void {
  const { species, stars, phase, scale = 1, shiny = false, front } = options;
  const starScale = stars === 3 ? 1.2 : stars === 2 ? 1.1 : 1.0;
  const finalScale = scale * starScale;
  const c = getFishPalette(species, shiny);
  const finFlutter = Math.sin(phase * 5) * 1.8;

  ctx.save();
  ctx.scale(finalScale, finalScale);

  // Subtle golden aura for 3-star fish stays consistent through the turn
  if (stars === 3) {
    const pulse = 0.22 + Math.sin(phase * 1.4) * 0.06;
    const grad = ctx.createRadialGradient(0, 0, 5, 0, 0, 38);
    grad.addColorStop(0, `rgba(251, 191, 36, ${pulse})`);
    grad.addColorStop(0.6, `rgba(251, 191, 36, ${pulse * 0.35})`);
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
  }
  if (shiny) drawShinyAura(ctx, phase);

  const isRay = species.shape === 'manta' || species.shape === 'eagleray';
  const isJelly = species.shape === 'jellyfish' || species.shape === 'twinjelly';
  const isTall =
    species.shape === 'angelfish' ||
    species.shape === 'seahorse' ||
    species.shape === 'tang';

  if (isJelly) {
    // Radially symmetric dome looks natural from any turntable angle
    ctx.fillStyle = c.primary;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(0, -3, 13, Math.PI, 0);
    ctx.quadraticCurveTo(13, 4, 0, 4);
    ctx.quadraticCurveTo(-13, 4, -13, -3);
    ctx.fill();
    ctx.strokeStyle = c.fin;
    ctx.lineWidth = 1.6;
    for (const ox of [-7, -2.5, 2.5, 7]) {
      ctx.beginPath();
      ctx.moveTo(ox, 3);
      ctx.quadraticCurveTo(ox + finFlutter, 12, ox - finFlutter * 0.6, 20);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const bodyRx = isRay ? 18 : isTall ? 6.5 : 8.5;
  const bodyRy = isRay ? 6.5 : isTall ? 13 : 9.5;

  // Side pectoral fins flaring symmetrically left & right
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.ellipse(-bodyRx - 3.5, 1.5 + finFlutter * 0.4, 5.5, 2.6, -0.35, 0, Math.PI * 2);
  ctx.ellipse(bodyRx + 3.5, 1.5 - finFlutter * 0.4, 5.5, 2.6, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Dorsal crest ridge
  ctx.fillStyle = c.secondary;
  ctx.beginPath();
  ctx.ellipse(0, -bodyRy - 3, 2.4, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rounded 3D torso cross-section
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(0, 0, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle dorsal/belly shading for 3D volume
  ctx.fillStyle = front ? c.accent : c.secondary;
  ctx.globalAlpha = front ? 0.25 : 0.4;
  ctx.beginPath();
  ctx.ellipse(0, front ? -bodyRy * 0.25 : 0, bodyRx * 0.65, bodyRy * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (front) {
    // Symmetric front-facing eyes peeking toward the viewer
    const eyeX = Math.max(3.6, bodyRx * 0.55);
    const eyeY = -bodyRy * 0.18;
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#071319';
      ctx.beginPath();
      ctx.arc(side * eyeX, eyeY, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(side * eyeX + 0.5, eyeY - 0.6, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Back-facing pass: tail fin silhouette + gentle depth shadow
    ctx.fillStyle = 'rgba(4, 14, 20, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 0, bodyRx, bodyRy, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.moveTo(finFlutter * 0.6, -bodyRy * 0.75);
    ctx.quadraticCurveTo(finFlutter * 1.4 + 2.5, 0, finFlutter * 0.6, bodyRy * 0.75);
    ctx.quadraticCurveTo(finFlutter * 0.4 - 2.5, 0, finFlutter * 0.6, -bodyRy * 0.75);
    ctx.fill();
  }

  ctx.restore();
}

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

// --- Beta 0.3.0-A conditional species ----------------------------------------------

function drawMinnow(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Small forked tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-11, 0);
  ctx.lineTo(-21, -7 + wag);
  ctx.lineTo(-17, wag * 0.3);
  ctx.lineTo(-21, 7 + wag);
  ctx.closePath();
  ctx.fill();

  // Tiny dorsal
  ctx.beginPath();
  ctx.moveTo(1, -5);
  ctx.lineTo(-5, -10);
  ctx.lineTo(-7, -4.5);
  ctx.closePath();
  ctx.fill();

  // Slim torpedo body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 15, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // Lavender back fading into the peach body
    ctx.fillStyle = c.secondary;
    ctx.beginPath();
    ctx.ellipse(2, -2, 13, 2.6, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    // Golden "first light" lateral line
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, 0.6);
    ctx.quadraticCurveTo(2, -0.6, 14, 0.2);
    ctx.stroke();
  }
  drawEye(ctx, 11, -1.2, 1.8, sil);
}

function drawBetta(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const flow = Math.sin(phase * 2.1) * 3;
  const flow2 = Math.sin(phase * 2.1 + 1.2) * 3;

  // Enormous flowing veil tail
  ctx.fillStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.82;
  ctx.beginPath();
  ctx.moveTo(-8, -3);
  ctx.bezierCurveTo(-22, -24 + flow, -40, -18 + flow2, -38, 0 + flow);
  ctx.bezierCurveTo(-40, 18 + flow2, -22, 24 + flow, -8, 3);
  ctx.closePath();
  ctx.fill();

  // Dorsal and anal veils
  ctx.beginPath();
  ctx.moveTo(4, -5);
  ctx.quadraticCurveTo(-6, -22 + flow2, -18, -14 + flow);
  ctx.quadraticCurveTo(-10, -8, -4, -4);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, 5);
  ctx.quadraticCurveTo(-6, 22 + flow, -20, 15 + flow2);
  ctx.quadraticCurveTo(-10, 8, -4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  if (!sil) {
    // Fin rays
    ctx.strokeStyle = c.secondary;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 0.8;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-9, i * 0.8);
      ctx.quadraticCurveTo(-24, i * 5 + flow, -36, i * 5.5 + flow2 * 0.6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Compact body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(4, 0, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.ellipse(5, -1.5, 8, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  drawEye(ctx, 12, -1.5, 1.9, sil);
}

function drawRasbora(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Forked tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(-24, -9 + wag);
  ctx.lineTo(-19, wag * 0.3);
  ctx.lineTo(-24, 9 + wag);
  ctx.closePath();
  ctx.fill();

  // Deep-ish body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 15, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(2, 0, 15, 7.5, 0, 0, Math.PI * 2);
    ctx.clip();
    // Signature black wedge
    ctx.fillStyle = c.secondary;
    ctx.beginPath();
    ctx.moveTo(4, -6);
    ctx.lineTo(-13, -1.5);
    ctx.lineTo(-13, 2);
    ctx.lineTo(4, 3);
    ctx.closePath();
    ctx.fill();
    // Rosy belly
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(6, 4.5, 9, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  drawEye(ctx, 11, -1.5, 2, sil);
}

function drawLanternfish(
  ctx: CanvasRenderingContext2D,
  c: Palette,
  wag: number,
  phase: number,
  sil: boolean
) {
  // Forked tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.lineTo(-25, -8 + wag);
  ctx.lineTo(-20, wag * 0.3);
  ctx.lineTo(-25, 8 + wag);
  ctx.closePath();
  ctx.fill();

  // Blunt-headed body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(1, 0, 16, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.fillStyle = c.secondary;
    ctx.beginPath();
    ctx.ellipse(1, -2.5, 14, 3.5, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Blinking photophores along the belly
    for (let i = 0; i < 7; i++) {
      const x = -11 + i * 3.6;
      const glow = 0.55 + Math.sin(phase * 3 + i * 0.9) * 0.4;
      const g = ctx.createRadialGradient(x, 4, 0, x, 4, 3.2);
      g.addColorStop(0, c.accent);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = Math.max(0.15, glow);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, 4, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Big deep-sea eye
  drawEye(ctx, 11, -1.5, 3, sil);
}

function drawLoach(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const wiggle = Math.sin(phase * 4) * 1.5;

  // Red-orange fins
  ctx.fillStyle = sil ? c.fin : c.accent;
  ctx.beginPath();
  ctx.moveTo(-17, 0);
  ctx.lineTo(-27, -7 + wiggle);
  ctx.lineTo(-23, wiggle * 0.4);
  ctx.lineTo(-27, 7 + wiggle);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(8, 6.5, 4, 1.6, 0.5, 0, Math.PI * 2);
  ctx.ellipse(-2, -6.5, 5, 1.8, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // Long body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(1, 0, 20, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(1, 0, 20, 6, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = c.secondary;
    for (const bx of [12, 1, -10]) {
      ctx.beginPath();
      ctx.moveTo(bx + 2.5, -7);
      ctx.lineTo(bx - 1, 7);
      ctx.lineTo(bx - 4.5, 7);
      ctx.lineTo(bx - 1, -7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Barbels
    ctx.strokeStyle = c.fin;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, 2);
    ctx.lineTo(24, 4.5);
    ctx.moveTo(19.5, 3);
    ctx.lineTo(22.5, 6.5);
    ctx.stroke();
  }
  drawEye(ctx, 15, -1.6, 1.7, sil);
}

function drawShrimp(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const flick = Math.sin(phase * 3.2) * 2;
  const legBeat = phase * 9;

  // Antennae
  if (!sil) {
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(16, -3);
    ctx.quadraticCurveTo(30, -14 + flick, 40, -6 + flick);
    ctx.moveTo(16, -2);
    ctx.quadraticCurveTo(28, -4 - flick, 38, 4 - flick);
    ctx.stroke();
  }

  // Swimmerets
  ctx.strokeStyle = c.fin;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 5; i++) {
    const x = 8 - i * 4.5;
    const kick = Math.sin(legBeat + i * 0.8) * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 4);
    ctx.lineTo(x - 1 + kick, 9);
    ctx.stroke();
  }

  // Tail fan
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-17, 1);
  ctx.lineTo(-26, -5 + flick * 0.5);
  ctx.lineTo(-24, 2);
  ctx.lineTo(-26, 8 + flick * 0.5);
  ctx.closePath();
  ctx.fill();

  // Segmented curved abdomen (tail end first so the head overlaps it)
  ctx.fillStyle = c.primary;
  ctx.globalAlpha = sil ? 1 : 0.92;
  const segments = [
    { x: -14, y: 1.5, rx: 4, ry: 3.6 },
    { x: -9, y: 0.5, rx: 4.4, ry: 4.4 },
    { x: -4, y: 0, rx: 4.6, ry: 5 },
    { x: 1, y: 0, rx: 4.8, ry: 5.4 },
  ];
  for (const seg of segments) {
    ctx.beginPath();
    ctx.ellipse(seg.x, seg.y, seg.rx, seg.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Carapace + rostrum
  ctx.beginPath();
  ctx.ellipse(9, -0.5, 8, 5.6, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(15, -3);
  ctx.lineTo(23, -5);
  ctx.lineTo(15.5, -1);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  if (!sil) {
    // Translucent highlights + crimson segment bands
    ctx.strokeStyle = c.secondary;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(9, -2, 5.5, 2, -0.1, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 0.9;
    for (const seg of segments) {
      ctx.beginPath();
      ctx.moveTo(seg.x + seg.rx * 0.6, seg.y - seg.ry * 0.9);
      ctx.lineTo(seg.x + seg.rx * 0.6, seg.y + seg.ry * 0.7);
      ctx.stroke();
    }
  }
  drawEye(ctx, 13, -2.5, 1.5, sil);
}

function drawAngelfish(ctx: CanvasRenderingContext2D, c: Palette, gentle: number, sil: boolean) {
  // Long trailing dorsal / anal streamers
  ctx.fillStyle = c.fin;
  ctx.globalAlpha = sil ? 1 : 0.85;
  ctx.beginPath();
  ctx.moveTo(4, -9);
  ctx.quadraticCurveTo(-6, -26, -16 + gentle, -32);
  ctx.quadraticCurveTo(-10, -18, -9, -6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, 9);
  ctx.quadraticCurveTo(-6, 26, -16 - gentle, 32);
  ctx.quadraticCurveTo(-10, 18, -9, 6);
  ctx.closePath();
  ctx.fill();

  // Fan tail
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(-22, -9 + gentle);
  ctx.quadraticCurveTo(-19, gentle * 0.3, -22, 9 + gentle);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Tall disc body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.moveTo(17, 0);
  ctx.quadraticCurveTo(8, -15, -4, -13);
  ctx.quadraticCurveTo(-12, -6, -11, 0);
  ctx.quadraticCurveTo(-12, 6, -4, 13);
  ctx.quadraticCurveTo(8, 15, 17, 0);
  ctx.closePath();
  ctx.fill();

  if (!sil) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.quadraticCurveTo(8, -15, -4, -13);
    ctx.quadraticCurveTo(-12, -6, -11, 0);
    ctx.quadraticCurveTo(-12, 6, -4, 13);
    ctx.quadraticCurveTo(8, 15, 17, 0);
    ctx.clip();
    // Sun-ray stripes
    ctx.fillStyle = c.secondary;
    ctx.globalAlpha = 0.55;
    for (const sx of [9, 1, -7]) {
      ctx.fillRect(sx - 1.4, -16, 2.8, 32);
    }
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.ellipse(6, -4, 6, 3, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  drawEye(ctx, 11, -2, 2, sil);
}

function drawTriggerfish(ctx: CanvasRenderingContext2D, c: Palette, wag: number, sil: boolean) {
  // Tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-25, -8 + wag);
  ctx.lineTo(-22, wag * 0.4);
  ctx.lineTo(-25, 8 + wag);
  ctx.closePath();
  ctx.fill();

  // Trigger spine + rear dorsal / anal fins
  ctx.beginPath();
  ctx.moveTo(4, -9);
  ctx.lineTo(1, -17);
  ctx.lineTo(-1, -9);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-3, -9);
  ctx.quadraticCurveTo(-10, -15 + wag * 0.3, -14, -4);
  ctx.lineTo(-3, -6);
  ctx.closePath();
  ctx.moveTo(-3, 9);
  ctx.quadraticCurveTo(-10, 15 + wag * 0.3, -14, 4);
  ctx.lineTo(-3, 6);
  ctx.closePath();
  ctx.fill();

  // Diamond body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.moveTo(20, 1);
  ctx.quadraticCurveTo(12, -12, 0, -11);
  ctx.quadraticCurveTo(-12, -8, -15, 0);
  ctx.quadraticCurveTo(-12, 8, 0, 11);
  ctx.quadraticCurveTo(12, 12, 20, 1);
  ctx.closePath();
  ctx.fill();

  if (!sil) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(20, 1);
    ctx.quadraticCurveTo(12, -12, 0, -11);
    ctx.quadraticCurveTo(-12, -8, -15, 0);
    ctx.quadraticCurveTo(-12, 8, 0, 11);
    ctx.quadraticCurveTo(12, 12, 20, 1);
    ctx.clip();
    // Bold "speed" pattern: dark band with electric stripes
    ctx.fillStyle = c.secondary;
    ctx.beginPath();
    ctx.moveTo(-16, -2);
    ctx.lineTo(6, -6);
    ctx.lineTo(10, 3);
    ctx.lineTo(-16, 9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-14, 1 + i * 2.6);
      ctx.lineTo(7, -3 + i * 2.6);
      ctx.stroke();
    }
    // Lips
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.ellipse(19, 1.2, 2, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  drawEye(ctx, 9, -5, 2, sil);
}

function drawMonkfish(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const sway = Math.sin(phase * 1.6) * 2;
  const glow = 0.6 + Math.sin(phase * 2.4) * 0.35;

  // Tapering tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-6, -4);
  ctx.quadraticCurveTo(-20, -2 + sway, -27, -6 + sway);
  ctx.lineTo(-25, sway * 0.5);
  ctx.lineTo(-27, 6 + sway);
  ctx.quadraticCurveTo(-20, 2 + sway, -6, 4);
  ctx.closePath();
  ctx.fill();

  // Frilly pectoral fin
  ctx.beginPath();
  ctx.ellipse(-2, 9, 7, 3, 0.4 + sway * 0.03, 0, Math.PI * 2);
  ctx.fill();

  // Huge flattened head
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(6, 0, 15, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // Mottled camouflage
    ctx.fillStyle = c.secondary;
    ctx.globalAlpha = 0.6;
    for (const [mx, my, r] of [[0, -5, 3], [8, -6, 2.4], [-3, 3, 2.6], [10, 4, 2], [4, 1, 1.8]]) {
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Wide grumpy mouth with tiny teeth
    ctx.strokeStyle = '#1f1a15';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(20, 3);
    ctx.quadraticCurveTo(12, 8, 4, 5);
    ctx.stroke();
    ctx.strokeStyle = '#f5f0e6';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 4; i++) {
      const tx = 17 - i * 3.4;
      ctx.beginPath();
      ctx.moveTo(tx, 4.6 + i * 0.4);
      ctx.lineTo(tx - 0.6, 3 + i * 0.4);
      ctx.stroke();
    }

    // Lure (illicium) with a glowing esca
    ctx.strokeStyle = c.fin;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(10, -10);
    ctx.quadraticCurveTo(18, -24 + sway, 26, -14 + sway);
    ctx.stroke();
    const lure = ctx.createRadialGradient(26, -14 + sway, 0, 26, -14 + sway, 6);
    lure.addColorStop(0, c.accent);
    lure.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = glow;
    ctx.fillStyle = lure;
    ctx.beginPath();
    ctx.arc(26, -14 + sway, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.arc(26, -14 + sway, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  drawEye(ctx, 12, -6, 1.8, sil);
}

function drawNautilus(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const reach = Math.sin(phase * 2) * 2;

  // Tentacles reaching forward
  ctx.strokeStyle = c.fin;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const y0 = -4 + i * 1.8;
    const wave = Math.sin(phase * 2.6 + i * 0.8) * 2.2;
    ctx.beginPath();
    ctx.moveTo(8, y0);
    ctx.quadraticCurveTo(16 + reach, y0 + wave, 23 + reach, y0 * 1.4 + wave);
    ctx.stroke();
  }

  // Hood
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.ellipse(8, -1, 6, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Coiled shell
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.arc(-4, 0, 15, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(-4, 0, 15, 0, Math.PI * 2);
    ctx.clip();
    // Tiger stripes radiating from the coil
    ctx.strokeStyle = c.secondary;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.95 + i * 0.32;
      ctx.beginPath();
      ctx.moveTo(-4 + Math.cos(a) * 15, Math.sin(a) * 15);
      ctx.quadraticCurveTo(
        -4 + Math.cos(a + 0.4) * 9,
        Math.sin(a + 0.4) * 9,
        -4 + Math.cos(a + 0.7) * 5,
        Math.sin(a + 0.7) * 5
      );
      ctx.stroke();
    }
    ctx.restore();

    // Spiral suture
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let t = 0; t <= Math.PI * 3.2; t += 0.15) {
      const r = 1.5 + t * 1.2;
      const x = -4 + Math.cos(t + phase * 0.2) * r;
      const y = Math.sin(t + phase * 0.2) * r;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  drawEye(ctx, 9, -2, 1.7, sil);
}

function drawDragon(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= 11; i++) {
    const x = 20 - i * 5;
    const y = Math.sin(phase * 2.2 + i * 0.6) * (1.8 + i * 0.6);
    pts.push({ x, y });
  }

  // Flame-tipped tail
  const tail = pts[pts.length - 1];
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(tail.x + 3, tail.y);
  ctx.quadraticCurveTo(tail.x - 6, tail.y - 9, tail.x - 10, tail.y - 4);
  ctx.quadraticCurveTo(tail.x - 6, tail.y, tail.x - 10, tail.y + 5);
  ctx.quadraticCurveTo(tail.x - 6, tail.y + 8, tail.x + 3, tail.y);
  ctx.fill();

  // Spine ridge
  ctx.fillStyle = c.fin;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i];
    const h = 5 - i * 0.25;
    ctx.beginPath();
    ctx.moveTo(p.x + 2, p.y - 3.5);
    ctx.lineTo(p.x - 0.5, p.y - 3.5 - h);
    ctx.lineTo(p.x - 3, p.y - 3.5);
    ctx.closePath();
    ctx.fill();
  }

  // Serpentine body
  ctx.strokeStyle = c.primary;
  ctx.lineCap = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    ctx.lineWidth = Math.max(3, 10 - i * 0.6);
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.stroke();
  }

  if (!sil) {
    // Golden belly scales
    ctx.strokeStyle = c.accent;
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < pts.length - 1; i++) {
      ctx.lineWidth = Math.max(1, 3.4 - i * 0.22);
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y + 2);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y + 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Darker back line
    ctx.strokeStyle = c.secondary;
    for (let i = 0; i < pts.length - 1; i++) {
      ctx.lineWidth = Math.max(1, 2.6 - i * 0.15);
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y - 2.4);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y - 2.4);
      ctx.stroke();
    }
  }

  // Little legs
  ctx.strokeStyle = c.secondary;
  ctx.lineWidth = 1.6;
  for (const i of [2, 7]) {
    const p = pts[i];
    const kick = Math.sin(phase * 3 + i) * 1.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + 3);
    ctx.lineTo(p.x - 2 + kick, p.y + 8);
    ctx.stroke();
  }

  // Head
  const head = pts[0];
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(head.x + 3, head.y, 7, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(head.x + 9, head.y + 1, 4, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // Antler horns
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(head.x + 1, head.y - 4);
    ctx.lineTo(head.x - 5, head.y - 11);
    ctx.moveTo(head.x - 2.5, head.y - 7.5);
    ctx.lineTo(head.x - 1, head.y - 11);
    ctx.stroke();
    // Flowing whiskers
    const w = Math.sin(phase * 2.8) * 2.5;
    ctx.strokeStyle = c.fin;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(head.x + 11, head.y + 1);
    ctx.quadraticCurveTo(head.x + 17, head.y - 4 + w, head.x + 22, head.y - 1 + w);
    ctx.moveTo(head.x + 11, head.y + 2);
    ctx.quadraticCurveTo(head.x + 16, head.y + 6 - w, head.x + 21, head.y + 4 - w);
    ctx.stroke();
    // Covenant pearl under the chin
    const pg = ctx.createRadialGradient(head.x + 7, head.y + 8, 0, head.x + 7, head.y + 8, 4.5);
    pg.addColorStop(0, '#fffbeb');
    pg.addColorStop(0.5, c.accent);
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(head.x + 7, head.y + 8, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (!sil) {
    ctx.fillStyle = '#082f2a';
    ctx.beginPath();
    ctx.arc(head.x + 5, head.y - 1.8, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEagleRay(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const flap = Math.sin(phase * 2.6) * 6;

  // Long whip tail with a tiny fin
  ctx.strokeStyle = c.secondary;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.quadraticCurveTo(-26, flap * 0.25, -42, flap * 0.45);
  ctx.stroke();
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-16, 0.5);
  ctx.lineTo(-21, -3);
  ctx.lineTo(-20, 1);
  ctx.closePath();
  ctx.fill();

  // Swept-back crescent wings (much narrower and more pointed than a manta)
  const wing = () => {
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.quadraticCurveTo(6, -10, -6, -28 + flap);
    ctx.quadraticCurveTo(-4, -12, -12, -2);
    ctx.lineTo(-12, 2);
    ctx.quadraticCurveTo(-4, 12, -6, 28 - flap * 0.6);
    ctx.quadraticCurveTo(6, 10, 14, 0);
    ctx.closePath();
  };
  ctx.fillStyle = c.primary;
  wing();
  ctx.fill();

  // Rounded duck-bill head lobe
  ctx.beginPath();
  ctx.ellipse(17, 0, 6, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    // Twin "harmony" wave lines on each wing
    ctx.save();
    wing();
    ctx.clip();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.2;
    for (const side of [-1, 1]) {
      for (const off of [0, 4]) {
        ctx.beginPath();
        for (let i = 0; i <= 10; i++) {
          const t = i / 10;
          const x = 8 - t * 16;
          const y = side * (5 + off + t * 15) + Math.sin(t * Math.PI * 3 + phase * 3) * 1.4;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  drawEye(ctx, 19, -2.2, 1.4, sil);
}

function drawTwinJelly(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const pulse = Math.sin(phase * 2.4);

  // Mirrored tentacles: identical waves on both sides of the centre line
  ctx.strokeStyle = c.fin;
  ctx.globalAlpha = sil ? 0.9 : 0.65;
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const ox = side * (4 + i * 4.5);
      const wave = Math.sin(phase * 2.6 + i * 0.9) * 3.5 * side;
      ctx.beginPath();
      ctx.moveTo(ox, 3);
      ctx.bezierCurveTo(ox + wave, 12, ox - wave, 19, ox + wave * 0.6, 26);
      ctx.stroke();
    }
  }
  // Central oral arm
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 3);
  ctx.quadraticCurveTo(Math.sin(phase * 2) * 1.5, 12, 0, 20);
  ctx.stroke();

  // Double-lobed bell (two mirrored domes)
  ctx.fillStyle = c.primary;
  ctx.globalAlpha = sil ? 1 : 0.8;
  const w = 10 + pulse * 1.2;
  const h = 11 - pulse;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 7, 3, w, h, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }
  // Crown nub joining the lobes
  ctx.beginPath();
  ctx.ellipse(0, -5 + pulse * 0.5, 3.2, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.7;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * 7, -2.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = c.secondary;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(0, -5 + pulse * 0.5, 1.6, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawEclipseKoi(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const sway = Math.sin(phase * 3.0) * 4;

  // Lunate (crescent) tail
  ctx.fillStyle = c.fin;
  ctx.beginPath();
  ctx.moveTo(-15, 0);
  ctx.quadraticCurveTo(-26, -6 + sway * 0.5, -34, -16 + sway);
  ctx.quadraticCurveTo(-27, sway * 0.4, -34, 16 + sway);
  ctx.quadraticCurveTo(-26, 6 + sway * 0.5, -15, 0);
  ctx.closePath();
  ctx.fill();

  // Tall crescent dorsal sail
  ctx.beginPath();
  ctx.moveTo(8, -8);
  ctx.quadraticCurveTo(2, -26, -12, -22 + sway * 0.3);
  ctx.quadraticCurveTo(-6, -14, -10, -7);
  ctx.closePath();
  ctx.fill();

  // Long ribbon pectorals
  ctx.globalAlpha = sil ? 1 : 0.8;
  ctx.beginPath();
  ctx.moveTo(6, 6);
  ctx.quadraticCurveTo(0, 18 + sway * 0.4, -8, 20 + sway * 0.5);
  ctx.quadraticCurveTo(-2, 12, 2, 6);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Body
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.ellipse(2, 0, 20, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!sil) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(2, 0, 20, 9.5, 0, 0, Math.PI * 2);
    ctx.clip();
    // Sunset half (front) vs night half (rear), split by a soft diagonal
    ctx.fillStyle = c.secondary;
    ctx.beginPath();
    ctx.moveTo(4, -12);
    ctx.lineTo(26, -12);
    ctx.lineTo(26, 12);
    ctx.lineTo(-2, 12);
    ctx.closePath();
    ctx.fill();
    // Crescent moon on the night half
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.arc(-7, -1, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.primary;
    ctx.beginPath();
    ctx.arc(-5.4, -2.2, 3.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(20, 2);
    ctx.quadraticCurveTo(24, 5, 23, 8);
    ctx.stroke();
  }
  drawEye(ctx, 14, -2.5, 2, sil);
}

function drawHyperLeviathan(ctx: CanvasRenderingContext2D, c: Palette, phase: number, sil: boolean) {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= 9; i++) {
    const x = 20 - i * 5.6;
    const y = Math.sin(phase * 4.2 + i * 0.7) * (1.4 + i * 0.45);
    pts.push({ x, y });
  }

  // Light-trail streaks left behind
  if (!sil) {
    ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const y = (k - 1) * 5 + Math.sin(phase * 5 + k) * 1.5;
      const len = 4 + ((phase * 40 + k * 13) % 7); // short enough to fit thumbnails
      ctx.strokeStyle = k === 1 ? c.accent : c.fin;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-31, y);
      ctx.lineTo(-31 - len, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Jagged triangular fins above and below (angular silhouette)
  ctx.fillStyle = c.fin;
  for (let i = 1; i < pts.length - 1; i += 2) {
    const p = pts[i];
    const h = 8 - i * 0.5;
    ctx.beginPath();
    ctx.moveTo(p.x + 3, p.y - 3);
    ctx.lineTo(p.x - 4, p.y - 3 - h);
    ctx.lineTo(p.x - 2, p.y - 3);
    ctx.closePath();
    ctx.moveTo(p.x + 3, p.y + 3);
    ctx.lineTo(p.x - 4, p.y + 3 + h);
    ctx.lineTo(p.x - 2, p.y + 3);
    ctx.closePath();
    ctx.fill();
  }

  // Chevron-segmented body
  ctx.fillStyle = c.primary;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const w = Math.max(2.2, 6.5 - i * 0.45);
    ctx.beginPath();
    ctx.moveTo(a.x + 1.5, a.y);
    ctx.lineTo(a.x - 1, a.y - w);
    ctx.lineTo(b.x, b.y - w * 0.85);
    ctx.lineTo(b.x + 2, b.y);
    ctx.lineTo(b.x, b.y + w * 0.85);
    ctx.lineTo(a.x - 1, a.y + w);
    ctx.closePath();
    ctx.fill();
  }

  // Forked tail
  const tail = pts[pts.length - 1];
  ctx.beginPath();
  ctx.moveTo(tail.x + 2, tail.y);
  ctx.lineTo(tail.x - 8, tail.y - 7);
  ctx.lineTo(tail.x - 5, tail.y);
  ctx.lineTo(tail.x - 8, tail.y + 7);
  ctx.closePath();
  ctx.fill();

  if (!sil) {
    // Neon core line
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }

  // Arrowhead skull
  const head = pts[0];
  ctx.fillStyle = c.primary;
  ctx.beginPath();
  ctx.moveTo(head.x + 12, head.y);
  ctx.lineTo(head.x - 1, head.y - 7.5);
  ctx.lineTo(head.x + 2, head.y);
  ctx.lineTo(head.x - 1, head.y + 7.5);
  ctx.closePath();
  ctx.fill();
  if (!sil) {
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.moveTo(head.x + 7, head.y - 1.6);
    ctx.lineTo(head.x + 3, head.y - 3.4);
    ctx.lineTo(head.x + 3.5, head.y - 1);
    ctx.closePath();
    ctx.fill();
  }
}
