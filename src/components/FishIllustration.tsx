import React, { useEffect, useRef } from 'react';
import { FishSpecies, StarRank } from '../types';
import { drawFishOnContext } from '../utils/fishArt';

interface FishIllustrationProps {
  species: FishSpecies;
  stars?: StarRank;
  silhouette?: boolean;
  width?: number;
  height?: number;
  className?: string;
  animate?: boolean;
  /** Shiny palette + iridescent shimmer */
  shiny?: boolean;
  /** Override the auto-fit scale multiplier (1 = default fit) */
  zoom?: number;
}

export const FishIllustration: React.FC<FishIllustrationProps> = ({
  species,
  stars = 1,
  silhouette = false,
  width = 88,
  height = 56,
  className = '',
  animate = false,
  shiny = false,
  zoom = 1,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const renderFrame = (phase: number) => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);

      // Fit comfortably inside thumbnail
      const baseScale = Math.min(width / 82, height / 52) * 0.9 * zoom;
      drawFishOnContext(ctx, {
        species,
        stars: silhouette ? 1 : stars,
        phase,
        scale: baseScale,
        silhouette,
        facing: 1,
        shiny: shiny && !silhouette,
      });
      ctx.restore();
    };

    if (!animate) {
      renderFrame(0.6);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const loop = (now: number) => {
      renderFrame((now - start) / 1000);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [species, stars, silhouette, width, height, animate, shiny, zoom]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className={className}
      aria-label={
        silhouette ? 'Undiscovered species' : shiny ? `Shiny ${species.name}` : species.name
      }
    />
  );
};
