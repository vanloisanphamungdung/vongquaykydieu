import React, { useEffect, useRef } from 'react';
import { loadTransparentLotuses } from '../utils/lotusAssets';

interface LotusPatternFillProps {
  index: number;
  className?: string;
  opacity?: number;
}

export const LotusPatternFill: React.FC<LotusPatternFillProps> = ({
  index,
  className = '',
  opacity = 0.85,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let mounted = true;
    let patternCanvases: HTMLCanvasElement[] = [];

    const paint = () => {
      if (!mounted || !canvas || patternCanvases.length === 0) return;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = window.devicePixelRatio || 1;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const tileCanvas = patternCanvases[Math.abs(index) % patternCanvases.length];
      const pattern = ctx.createPattern(tileCanvas, 'repeat');
      if (pattern) {
        ctx.globalAlpha = opacity;
        const rot = ((index % 4) - 1.5) * 0.14;
        ctx.translate(width / 2, height / 2);
        ctx.rotate(rot);
        const span = Math.hypot(width, height) + 64;
        ctx.fillStyle = pattern;
        ctx.fillRect(-span / 2, -span / 2, span, span);
      }
      ctx.restore();
    };

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => paint()) : null;
    observer?.observe(canvas);

    loadTransparentLotuses()
      .then((bundle) => {
        if (!mounted) return;
        patternCanvases = bundle.wheelPatternCanvases;
        paint();
      })
      .catch(() => {
        // Ignore if lotus asset fails to load
      });

    return () => {
      mounted = false;
      observer?.disconnect();
    };
  }, [index, opacity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
};
