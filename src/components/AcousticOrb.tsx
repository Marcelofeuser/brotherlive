import { useEffect, useRef } from 'react';

export type OrbVisualState = 'idle' | 'standby' | 'listening' | 'thinking' | 'speaking';

interface AcousticOrbProps {
  state: OrbVisualState;
  level: number;
  bands?: number[];
  size?: number;
  onClick?: () => void;
  ariaLabel?: string;
  id?: string;
}

export function AcousticOrb({
  state,
  level,
  bands,
  size = 260,
  onClick,
  ariaLabel = 'Esfera acústica do BrotherLive',
  id = 'acoustic-orb',
}: AcousticOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const levelRef = useRef(level);
  const bandsRef = useRef(bands);

  useEffect(() => {
    stateRef.current = state;
    levelRef.current = level;
    bandsRef.current = bands;
  }, [state, level, bands]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let smoothLevel = 0;
    const startTime = performance.now();

    const draw = (now: number) => {
      const t = (now - startTime) / 1000;
      const curState = stateRef.current;
      const targetLevel = Math.max(0, Math.min(1, levelRef.current));
      smoothLevel += (targetLevel - smoothLevel) * 0.16;

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = size * 0.27;

      const isSage = curState === 'standby';
      const primaryRgb = isSage ? '75, 176, 123' : '235, 122, 52';
      const highlightRgb = isSage ? '159, 224, 186' : '243, 163, 85';

      const breath =
        curState === 'speaking'
          ? Math.sin(t * 7.2) * (6 + smoothLevel * 12)
          : curState === 'listening'
            ? smoothLevel * 18 + Math.sin(t * 4.5) * 3
            : curState === 'thinking'
              ? Math.sin(t * 5) * 4
              : Math.sin(t * 1.8) * 3.5;

      // Ambient outer radial wash
      const outerGlow = ctx.createRadialGradient(
        cx,
        cy,
        baseRadius * 0.4,
        cx,
        cy,
        size * 0.48
      );
      const glowAlpha = curState === 'speaking' ? 0.26 : curState === 'listening' ? 0.22 : 0.11;
      outerGlow.addColorStop(0, `rgba(${primaryRgb}, ${glowAlpha + smoothLevel * 0.14})`);
      outerGlow.addColorStop(0.65, `rgba(${primaryRgb}, 0.04)`);
      outerGlow.addColorStop(1, 'rgba(19, 17, 15, 0)');
      ctx.fillStyle = outerGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Concentric acoustic hardware rings
      const ringCount = 3;
      for (let r = 0; r < ringCount; r++) {
        const ringRadius =
          baseRadius + 16 + r * 15 + breath * (0.45 + r * 0.25) + smoothLevel * (8 + r * 4);
        const alpha =
          curState === 'idle'
            ? 0.12 - r * 0.03
            : 0.26 - r * 0.06 + smoothLevel * 0.18;
        ctx.strokeStyle = `rgba(${highlightRgb}, ${Math.max(0.05, alpha)})`;
        ctx.lineWidth = r === 0 ? 1.5 : 1;
        ctx.beginPath();
        ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Organic frequency-modulated ring
      const points = 64;
      const spectrum = bandsRef.current;
      ctx.beginPath();
      for (let i = 0; i <= points; i++) {
        const angle = (i / points) * Math.PI * 2;
        const bandVal =
          spectrum && spectrum.length > 0
            ? spectrum[i % spectrum.length]
            : (Math.sin(angle * 3 + t * 3.4) * 0.5 + 0.5) * (0.25 + smoothLevel);

        const modAmplitude =
          curState === 'speaking'
            ? 4 + bandVal * (14 + smoothLevel * 14)
            : curState === 'listening'
              ? 3 + bandVal * (18 + smoothLevel * 16)
              : curState === 'thinking'
                ? 3 + Math.sin(angle * 4 - t * 6) * 4
                : 1.5 + Math.sin(angle * 2 + t * 1.7) * 2;

        const radius = baseRadius + breath * 0.45 + modAmplitude;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      const coreGrad = ctx.createRadialGradient(
        cx - baseRadius * 0.25,
        cy - baseRadius * 0.25,
        baseRadius * 0.12,
        cx,
        cy,
        baseRadius + 24
      );
      coreGrad.addColorStop(0, `rgba(${highlightRgb}, 0.95)`);
      coreGrad.addColorStop(0.55, `rgba(${primaryRgb}, 0.85)`);
      coreGrad.addColorStop(1, 'rgba(37, 33, 29, 0.96)');

      ctx.fillStyle = coreGrad;
      ctx.fill();
      ctx.strokeStyle = `rgba(${highlightRgb}, 0.48)`;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Inner tactile core dot
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * (0.34 + smoothLevel * 0.08), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(245, 241, 234, ${curState === 'speaking' ? 0.28 : 0.14})`;
      ctx.fill();

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="orb-button-wrap"
      style={{ width: size, height: size }}
    >
      <canvas ref={canvasRef} className="orb-canvas" style={{ width: size, height: size }} />
    </button>
  );
}
