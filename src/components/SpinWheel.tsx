import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { Student, WHEEL_PALETTES, WheelPaletteId } from '../types';
import { loadTransparentLotuses } from '../utils/lotusAssets';
import { soundFx } from '../utils/sound';

interface SpinWheelProps {
  students: Student[];
  paletteId: WheelPaletteId;
  disabled?: boolean;
  isDarkBg?: boolean;
  isPaused?: boolean;
  onSpinStart?: () => void;
  onSpinComplete: (student: Student) => void;
  spinTriggerRef?: React.MutableRefObject<{
    spin: () => void;
    stop: () => void;
    isSpinning: () => boolean;
  } | null>;
}

const TWO_PI = Math.PI * 2;
const POINTER_ANGLE = -Math.PI / 2; // Top 12 o'clock
const MARQUEE_COLORS = ['#FDE047', '#FB7185', '#38BDF8', '#34D399'];

function secureRandomFloat(): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  }
  return Math.random();
}

function getIndexAtRotation(rotation: number, count: number): number {
  if (count <= 0) return -1;
  const sliceAngle = TWO_PI / count;
  const localAngle = (((POINTER_ANGLE - rotation) % TWO_PI) + TWO_PI) % TWO_PI;
  return Math.floor(localAngle / sliceAngle) % count;
}

function easeInOutQuint(t: number): number {
  if (t < 0.16) {
    const p = t / 0.16;
    return 0.14 * (p * p);
  }
  const p = (t - 0.16) / 0.84;
  return 0.14 + 0.86 * (1 - Math.pow(1 - p, 4));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerRadius: number,
  innerRadius: number,
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.closePath();
}

export const SpinWheel: React.FC<SpinWheelProps> = ({
  students,
  paletteId,
  disabled = false,
  isDarkBg = false,
  isPaused = false,
  onSpinStart,
  onSpinComplete,
  spinTriggerRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState(520);
  const [spinning, setSpinning] = useState(false);
  const [stoppingEarly, setStoppingEarly] = useState(false);

  const rotationRef = useRef(0);
  const animFrameRef = useRef<number | null>(null);
  const spinningRef = useRef(false);
  const pointerTiltRef = useRef(0);
  const lastSegmentRef = useRef(-1);
  const bulbPhaseRef = useRef(0);
  const lotusRef = useRef<{
    blue: HTMLCanvasElement;
    pink: HTMLCanvasElement;
    patterns: HTMLCanvasElement[];
  } | null>(null);

  const spinStateRef = useRef<{
    startRotation: number;
    targetRotation: number;
    startTime: number;
    duration: number;
    earlyStop: boolean;
    targetStudentId: string;
  } | null>(null);

  const studentsRef = useRef(students);
  studentsRef.current = students;

  useEffect(() => {
    const updateSize = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const maxAvailable = Math.min(rect.width - 16, window.innerHeight * 0.64, 560);
      setCanvasSize(Math.max(280, Math.floor(maxAvailable)));
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const drawWheel = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const logicalSize = canvasSize;
    if (canvas.width !== logicalSize * dpr || canvas.height !== logicalSize * dpr) {
      canvas.width = logicalSize * dpr;
      canvas.height = logicalSize * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, logicalSize, logicalSize);

    const cx = logicalSize / 2;
    const cy = logicalSize / 2;
    const outerRadius = logicalSize / 2 - 22;
    const wheelRadius = outerRadius - 18;
    const palette = WHEEL_PALETTES[paletteId] ?? WHEEL_PALETTES.festive_rainbow;

    // Festive subtle radial stage aura behind the rim
    const auraGrad = ctx.createRadialGradient(cx, cy, wheelRadius * 0.6, cx, cy, outerRadius + 16);
    auraGrad.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
    auraGrad.addColorStop(0.65, 'rgba(251, 191, 36, 0.18)');
    auraGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius + 16, 0, TWO_PI);
    ctx.fillStyle = auraGrad;
    ctx.fill();

    // Outer royal navy/violet festive bezel with drop shadow
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, TWO_PI);
    const bezelGrad = ctx.createLinearGradient(cx - outerRadius, cy - outerRadius, cx + outerRadius, cy + outerRadius);
    bezelGrad.addColorStop(0, '#312E81');
    bezelGrad.addColorStop(0.5, '#1E1B4B');
    bezelGrad.addColorStop(1, '#1E3A8A');
    ctx.fillStyle = bezelGrad;
    ctx.shadowColor = 'rgba(15, 23, 42, 0.34)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fill();
    ctx.restore();

    // Gold decorative outer stroke
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius - 1, 0, TWO_PI);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FBBF24';
    ctx.stroke();

    // Inner bright golden border ring around slices
    const innerRingGrad = ctx.createLinearGradient(cx, cy - wheelRadius, cx, cy + wheelRadius);
    innerRingGrad.addColorStop(0, '#FDE047');
    innerRingGrad.addColorStop(0.5, '#F59E0B');
    innerRingGrad.addColorStop(1, '#FDE047');
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius + 4, 0, TWO_PI);
    ctx.fillStyle = innerRingGrad;
    ctx.fill();

    const list = studentsRef.current;
    const count = list.length;

    if (count === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, wheelRadius, 0, TWO_PI);
      const emptyGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, wheelRadius);
      emptyGrad.addColorStop(0, isDarkBg ? '#334155' : '#F1F5F9');
      emptyGrad.addColorStop(1, isDarkBg ? '#1E293B' : '#CBD5E1');
      ctx.fillStyle = emptyGrad;
      ctx.fill();

      ctx.fillStyle = isDarkBg ? '#E2E8F0' : '#334155';
      ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Chưa có danh sách học sinh', cx, cy - 12);
      ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = isDarkBg ? '#94A3B8' : '#64748B';
      ctx.fillText('Hãy chọn lớp hoặc thêm học sinh để quay', cx, cy + 16);
    } else {
      const sliceAngle = TWO_PI / count;
      const currentRot = rotationRef.current;

      for (let i = 0; i < count; i++) {
        const startAngle = currentRot + i * sliceAngle;
        const endAngle = startAngle + sliceAngle;
        const baseColor = palette.colors[i % palette.colors.length];

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, wheelRadius, startAngle, endAngle);
        ctx.closePath();

        // Glossy radial sheen on each slice
        const sliceGrad = ctx.createRadialGradient(cx, cy, wheelRadius * 0.14, cx, cy, wheelRadius);
        sliceGrad.addColorStop(0, baseColor);
        sliceGrad.addColorStop(0.7, baseColor);
        sliceGrad.addColorStop(1, baseColor);
        ctx.fillStyle = sliceGrad;
        ctx.fill();

        // Subtle luminous highlight & rotating lotus motif fill covering the entire slice
        ctx.save();
        ctx.clip();

        const lotusImgs = lotusRef.current;
        if (lotusImgs && lotusImgs.patterns.length > 0) {
          const patternCanvas = lotusImgs.patterns[i % lotusImgs.patterns.length];
          const pattern = ctx.createPattern(patternCanvas, 'repeat');
          if (pattern) {
            ctx.save();
            ctx.translate(cx, cy);
            // Rotate pattern along the slice centerline & cycle rotation offset per slice
            ctx.rotate(startAngle + sliceAngle / 2 + (i % 4) * 0.28);
            ctx.fillStyle = pattern;
            ctx.fillRect(-wheelRadius, -wheelRadius, wheelRadius * 2, wheelRadius * 2);
            ctx.restore();
          }
        }

        const sheenGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, wheelRadius);
        sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
        sheenGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.04)');
        sheenGrad.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
        ctx.fillStyle = sheenGrad;
        ctx.fill();
        ctx.restore();

        // Crisp white divider lines
        ctx.lineWidth = count > 40 ? 1.2 : 2.2;
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.stroke();

        // Draw student name & prominent lotus ornament along slice radius
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(startAngle + sliceAngle / 2);

        const lotusSize =
          count <= 10
            ? Math.round(wheelRadius * 0.125)
            : count <= 18
              ? Math.round(wheelRadius * 0.095)
              : count <= 30
                ? Math.round(wheelRadius * 0.072)
                : 0;

        if (lotusImgs && lotusSize > 0) {
          const lotusCanvas = i % 2 === 0 ? lotusImgs.pink : lotusImgs.blue;
          const lx = wheelRadius - lotusSize / 2 - 8;
          const ly = 0;

          ctx.save();
          ctx.beginPath();
          ctx.arc(lx, ly, lotusSize * 0.54, 0, TWO_PI);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.fill();
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(
            lotusCanvas,
            -lotusSize / 2,
            -lx - lotusSize / 2,
            lotusSize,
            lotusSize,
          );
          ctx.restore();
        }

        const fontSize =
          count <= 8
            ? Math.max(15, Math.floor(wheelRadius * 0.088))
            : count <= 18
              ? Math.max(12, Math.floor(wheelRadius * 0.068))
              : count <= 36
                ? Math.max(10, Math.floor(wheelRadius * 0.052))
                : 9;

        ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        const textRightEdge = lotusSize > 0 ? wheelRadius - lotusSize - 16 : wheelRadius - 18;
        const maxTextWidth = Math.max(40, textRightEdge - wheelRadius * 0.24);
        let label = list[i].name;
        if (ctx.measureText(label).width > maxTextWidth) {
          while (label.length > 3 && ctx.measureText(`${label}…`).width > maxTextWidth) {
            label = label.slice(0, -1);
          }
          label = `${label}…`;
        }

        // High-contrast outline + shadow so student names stay sharp over floral motifs
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.22));
        ctx.strokeStyle =
          palette.textColor === '#FFFFFF'
            ? 'rgba(15, 23, 42, 0.68)'
            : 'rgba(255, 255, 255, 0.92)';
        ctx.strokeText(label, textRightEdge, 0);

        ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
        ctx.shadowBlur = 3;
        ctx.shadowOffsetY = 1;
        ctx.fillStyle = palette.textColor;
        ctx.fillText(label, textRightEdge, 0);
        ctx.restore();
      }
    }

    // 24 Glowing colorful marquee bulbs on outer bezel
    const bulbCount = 24;
    const bulbPhase = bulbPhaseRef.current;
    for (let b = 0; b < bulbCount; b++) {
      const a = rotationRef.current * 0.5 + (b * TWO_PI) / bulbCount;
      const bx = cx + Math.cos(a) * (outerRadius - 9);
      const by = cy + Math.sin(a) * (outerRadius - 9);
      const isLit = (b + bulbPhase) % 2 === 0 || spinningRef.current;
      const bulbColor = MARQUEE_COLORS[(b + bulbPhase) % MARQUEE_COLORS.length];

      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, isLit ? 4.4 : 3.4, 0, TWO_PI);
      ctx.fillStyle = isLit ? bulbColor : 'rgba(255, 255, 255, 0.35)';
      if (isLit) {
        ctx.shadowColor = bulbColor;
        ctx.shadowBlur = 8;
      }
      ctx.fill();
      ctx.restore();
    }

    // Festive Golden Center Hub with Star Emblem
    const hubRadius = Math.max(28, wheelRadius * 0.145);
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius + 5, 0, TWO_PI);
    ctx.fillStyle = '#FBBF24';
    ctx.shadowColor = 'rgba(15,23,42,0.3)';
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;

    const hubGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, hubRadius);
    hubGrad.addColorStop(0, '#38BDF8');
    hubGrad.addColorStop(0.6, '#2563EB');
    hubGrad.addColorStop(1, '#1E3A8A');
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius, 0, TWO_PI);
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Star emblem inside hub
    drawStar(ctx, cx, cy, 5, hubRadius * 0.55, hubRadius * 0.25);
    ctx.fillStyle = '#FDE047';
    ctx.fill();

    // Top Jewel Pointer (12 o'clock) with mechanical deflection
    ctx.save();
    ctx.translate(cx, cy - outerRadius + 3);
    ctx.rotate(pointerTiltRef.current);

    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.lineTo(-16, -12);
    ctx.quadraticCurveTo(0, -20, 16, -12);
    ctx.closePath();

    const pointerGrad = ctx.createLinearGradient(0, -18, 0, 26);
    pointerGrad.addColorStop(0, '#FB7185');
    pointerGrad.addColorStop(0.5, '#EF4444');
    pointerGrad.addColorStop(1, '#B91C1C');
    ctx.fillStyle = pointerGrad;
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#FDE047';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -5, 5, 0, TWO_PI);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }, [canvasSize, paletteId, isDarkBg]);

  // Gentle festive marquee light twinkle when idle
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      if (!spinningRef.current) {
        bulbPhaseRef.current = (bulbPhaseRef.current + 1) % MARQUEE_COLORS.length;
        drawWheel();
      }
    }, 450);

    return () => window.clearInterval(timer);
  }, [drawWheel]);

  useEffect(() => {
    let mounted = true;
    loadTransparentLotuses()
      .then((res) => {
        if (!mounted) return;
        lotusRef.current = {
          blue: res.blueCanvas,
          pink: res.pinkCanvas,
          patterns: res.wheelPatternCanvases,
        };
        drawWheel();
      })
      .catch(() => {
        // Ignore if lotus asset fails to load
      });
    return () => {
      mounted = false;
    };
  }, [drawWheel]);

  useEffect(() => {
    drawWheel();
  }, [drawWheel, students]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, []);

  const computeTargetRotation = (
    currentRotation: number,
    targetIndex: number,
    count: number,
    minSpins: number,
    maxSpins: number,
  ): number => {
    const sliceAngle = TWO_PI / count;
    const jitter = (secureRandomFloat() - 0.5) * 0.65;
    const targetLocalCenter = (targetIndex + 0.5 + jitter) * sliceAngle;
    const desiredMod = (((POINTER_ANGLE - targetLocalCenter) % TWO_PI) + TWO_PI) % TWO_PI;
    const currentMod = ((currentRotation % TWO_PI) + TWO_PI) % TWO_PI;
    const deltaMod = (desiredMod - currentMod + TWO_PI) % TWO_PI;
    const spins = minSpins + Math.floor(secureRandomFloat() * (maxSpins - minSpins + 1));
    return currentRotation + spins * TWO_PI + deltaMod;
  };

  const startAnimationLoop = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
    }

    let frameCounter = 0;

    const step = (now: number) => {
      const state = spinStateRef.current;
      if (!state) return;

      const elapsed = now - state.startTime;
      const t = Math.min(1, elapsed / state.duration);
      const eased = state.earlyStop ? easeOutCubic(t) : easeInOutQuint(t);
      const nextRot =
        state.startRotation + (state.targetRotation - state.startRotation) * eased;

      rotationRef.current = nextRot;

      frameCounter++;
      if (frameCounter % 4 === 0) {
        bulbPhaseRef.current = (bulbPhaseRef.current + 1) % MARQUEE_COLORS.length;
      }

      const count = studentsRef.current.length;
      if (count > 0) {
        const currentSeg = getIndexAtRotation(nextRot, count);
        if (currentSeg !== lastSegmentRef.current && t < 0.995) {
          lastSegmentRef.current = currentSeg;
          pointerTiltRef.current = -0.28;
          soundFx.playTick(0.95 + (1 - t) * 0.25);
        }
      }

      pointerTiltRef.current *= 0.82;
      drawWheel();

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        pointerTiltRef.current = 0;
        rotationRef.current = state.targetRotation;
        drawWheel();
        spinningRef.current = false;
        setSpinning(false);
        setStoppingEarly(false);
        spinStateRef.current = null;

        const finalIdx = getIndexAtRotation(rotationRef.current, studentsRef.current.length);
        const picked =
          studentsRef.current[finalIdx] ??
          studentsRef.current.find((s) => s.id === state.targetStudentId) ??
          studentsRef.current[0];

        if (picked) {
          soundFx.playWheelStop();
          onSpinComplete(picked);
        }
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [drawWheel, onSpinComplete]);

  const handleSpin = useCallback(() => {
    if (disabled || isPaused || spinningRef.current) return;
    const list = studentsRef.current;
    if (list.length === 0) return;

    soundFx.unlockAndStartBgmIfEnabled();

    const targetIndex = Math.floor(secureRandomFloat() * list.length);
    const targetStudent = list[targetIndex];
    const targetRotation = computeTargetRotation(rotationRef.current, targetIndex, list.length, 6, 9);

    spinningRef.current = true;
    setSpinning(true);
    setStoppingEarly(false);
    lastSegmentRef.current = getIndexAtRotation(rotationRef.current, list.length);

    spinStateRef.current = {
      startRotation: rotationRef.current,
      targetRotation,
      startTime: performance.now(),
      duration: 4600 + Math.floor(secureRandomFloat() * 900),
      earlyStop: false,
      targetStudentId: targetStudent.id,
    };

    onSpinStart?.();
    startAnimationLoop();
  }, [disabled, isPaused, onSpinStart, startAnimationLoop]);

  const handleEarlyStop = useCallback(() => {
    if (!spinningRef.current || !spinStateRef.current || spinStateRef.current.earlyStop) return;
    const list = studentsRef.current;
    if (list.length === 0) return;

    const targetIndex = Math.floor(secureRandomFloat() * list.length);
    const targetStudent = list[targetIndex];
    const targetRotation = computeTargetRotation(rotationRef.current, targetIndex, list.length, 1, 2);

    setStoppingEarly(true);
    spinStateRef.current = {
      startRotation: rotationRef.current,
      targetRotation,
      startTime: performance.now(),
      duration: 1200,
      earlyStop: true,
      targetStudentId: targetStudent.id,
    };
  }, []);

  useEffect(() => {
    if (spinTriggerRef) {
      spinTriggerRef.current = {
        spin: handleSpin,
        stop: handleEarlyStop,
        isSpinning: () => spinningRef.current,
      };
    }
  }, [spinTriggerRef, handleSpin, handleEarlyStop]);

  return (
    <div ref={containerRef} className="flex flex-col items-center justify-center w-full">
      <div className="relative flex items-center justify-center">
        <canvas
          ref={canvasRef}
          style={{ width: canvasSize, height: canvasSize }}
          className="block select-none"
          aria-label="Vòng quay gọi tên học sinh rực rỡ sắc màu"
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleSpin}
          disabled={disabled || isPaused || spinning || students.length === 0}
          className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-white font-bold text-base shadow-lg shadow-indigo-600/30 hover:brightness-110 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="h-5 w-5 fill-current" />
          <span>{spinning ? 'Đang quay...' : 'BẮT ĐẦU QUAY'}</span>
        </button>

        {spinning && (
          <button
            type="button"
            onClick={handleEarlyStop}
            disabled={stoppingEarly}
            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-rose-600 text-white font-bold text-base shadow-lg shadow-rose-600/25 hover:bg-rose-700 active:scale-[0.98] disabled:opacity-50 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="h-4 w-4 fill-current" />
            <span>{stoppingEarly ? 'Đang dừng...' : 'DỪNG QUAY'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
