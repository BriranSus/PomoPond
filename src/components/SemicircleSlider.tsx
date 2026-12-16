import React, { useEffect, useRef, useState } from 'react';

interface SemicircleSliderProps<T extends number> {
  /** The selectable values, left to right; the knob always settles on one of them */
  values: readonly T[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Accent color of the filled arc and the knob */
  accent: string;
  /** Accessible name, e.g. "Focus length" */
  label: string;
  /** Text after each value in the stop labels / screen reader text */
  unit?: string;
  /** Rendered in the middle of the arc (e.g. the countdown) */
  children?: React.ReactNode;
}

// SVG geometry (viewBox units): a half circle opening downwards. Labels of the two end stops
// sit under their dots and the others outside the arc, so every label stays inside the view.
const VIEW_W = 280;
const VIEW_H = 156;
const CX = 140;
const CY = 128;
const R = 104;
const LABEL_R = R + 17;
const SETTLE_MS = 260;

/** Angle (radians, π = left end, 0 = right end) of stop `index` out of `count`. */
function stopAngle(index: number, count: number): number {
  if (count <= 1) return Math.PI / 2;
  return Math.PI - (index / (count - 1)) * Math.PI;
}

/** Nearest stop to an angle. */
function nearestIndex(angle: number, count: number): number {
  if (count <= 1) return 0;
  return Math.round(((Math.PI - angle) / Math.PI) * (count - 1));
}

function pointAt(angle: number, radius: number): { x: number; y: number } {
  return { x: CX + radius * Math.cos(angle), y: CY - radius * Math.sin(angle) };
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Half-circle slider with fixed stops (the timer presets). While dragging, the knob follows
 * the pointer freely; on release it glides to the nearest preset. Clicking the arc or using
 * the arrow keys glides to a preset as well.
 */
export function SemicircleSlider<T extends number>({
  values,
  value,
  onChange,
  disabled = false,
  accent,
  label,
  unit = 'm',
  children,
}: SemicircleSliderProps<T>) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const count = values.length;
  const index = Math.max(0, values.indexOf(value));
  const targetAngle = stopAngle(index, count);

  // Angle drawn on screen: follows the pointer while dragging, otherwise animates to the target
  const [angle, setAngle] = useState(targetAngle);
  const angleRef = useRef(targetAngle);
  const [dragging, setDragging] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;

  const showAngle = (a: number) => {
    angleRef.current = a;
    setAngle(a);
  };

  // Glide to the selected preset whenever we are not dragging
  useEffect(() => {
    if (dragging) return;
    const from = angleRef.current;
    const to = targetAngle;
    if (Math.abs(from - to) < 0.0005) {
      showAngle(to);
      return;
    }
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      showAngle(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / SETTLE_MS);
      showAngle(from + (to - from) * easeOutCubic(t));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetAngle, dragging]);

  const selectIndex = (i: number) => {
    const clamped = Math.max(0, Math.min(count - 1, i));
    const next = values[clamped];
    if (next !== valueRef.current) onChangeRef.current(next);
  };

  /** Continuous angle (0..π) under the pointer. */
  const angleFromPointer = (clientX: number, clientY: number): number => {
    const svg = svgRef.current;
    if (!svg) return angleRef.current;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((clientY - rect.top) / rect.height) * VIEW_H;
    const a = Math.atan2(CY - y, x - CX);
    // Below the baseline: clamp to the nearer end
    if (a < 0) return x < CX ? Math.PI : 0;
    return a;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    const a = angleFromPointer(e.clientX, e.clientY);
    showAngle(a);
    selectIndex(nearestIndex(a, count));
  };
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || disabled) return;
    const a = angleFromPointer(e.clientX, e.clientY);
    showAngle(a);
    // Live preview: the countdown follows the nearest preset while dragging
    selectIndex(nearestIndex(a, count));
  };
  const endDrag = () => {
    if (!dragging) return;
    selectIndex(nearestIndex(angleRef.current, count));
    setDragging(false); // the effect then glides the knob onto the preset
  };

  const handleKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (disabled) return;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = index + 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = index - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    if (next === null) return;
    e.preventDefault();
    selectIndex(next);
  };

  const start = pointAt(Math.PI, R);
  const end = pointAt(0, R);
  const knob = pointAt(angle, R);
  const trackPath = `M ${start.x} ${start.y} A ${R} ${R} 0 0 1 ${end.x} ${end.y}`;
  const fillPath = `M ${start.x} ${start.y} A ${R} ${R} 0 0 1 ${knob.x} ${knob.y}`;
  const highlighted = dragging ? nearestIndex(angle, count) : index;

  return (
    <div className="relative w-full max-w-[280px] mx-auto select-none">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className={`w-full h-auto block touch-none outline-none rounded-xl focus-visible:ring-2 focus-visible:ring-white/30 ${
          disabled ? 'cursor-not-allowed' : dragging ? 'cursor-grabbing' : 'cursor-pointer'
        }`}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-disabled={disabled || undefined}
        aria-valuemin={values[0]}
        aria-valuemax={values[count - 1]}
        aria-valuenow={value}
        aria-valuetext={`${value}${unit}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={handleKeyDown}
      >
        {/* Track + filled part up to the knob */}
        <path d={trackPath} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={10} strokeLinecap="round" />
        <path
          d={fillPath}
          fill="none"
          stroke={accent}
          strokeOpacity={disabled ? 0.35 : 0.75}
          strokeWidth={10}
          strokeLinecap="round"
        />

        {/* Preset stops + their labels */}
        {values.map((v, i) => {
          const a = stopAngle(i, count);
          const dot = pointAt(a, R);
          const isEnd = i === 0 || i === count - 1;
          const text = isEnd ? { x: dot.x, y: dot.y + 22 } : pointAt(a, LABEL_R);
          const active = i === highlighted;
          const anchor = isEnd || Math.abs(Math.cos(a)) < 0.2 ? 'middle' : Math.cos(a) < 0 ? 'end' : 'start';
          return (
            <g key={v}>
              <circle
                cx={dot.x}
                cy={dot.y}
                r={3}
                fill={a >= angle - 0.001 ? '#0b1a22' : 'rgba(255,255,255,0.35)'}
              />
              <text
                x={text.x}
                y={text.y + 4}
                textAnchor={anchor}
                fontSize={12}
                fontWeight={active ? 700 : 500}
                fill={active ? accent : 'rgba(203,213,225,0.7)'}
                className="font-sans"
              >
                {v}
                {unit}
              </text>
            </g>
          );
        })}

        {/* Knob (slightly larger while dragging) */}
        <circle
          cx={knob.x}
          cy={knob.y}
          r={dragging ? 12 : 10}
          fill={accent}
          fillOpacity={disabled ? 0.45 : 1}
          stroke="#0b1a22"
          strokeWidth={3}
        />
      </svg>

      {/* Center content (countdown); clicks pass through to the slider */}
      {children && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center">
          {children}
        </div>
      )}
    </div>
  );
}
