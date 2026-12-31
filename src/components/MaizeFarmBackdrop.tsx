import React, { useEffect, useRef } from 'react';
import grainStoreImg from '../assets/images/grain_produce_store.jpg';

interface PollenMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  hue: 'gold' | 'orange' | 'white';
}

interface MistWisp {
  x: number;
  yRatio: number;
  widthRatio: number;
  height: number;
  speed: number;
  alpha: number;
}

interface MaizeBlade {
  side: 'left' | 'right';
  offsetRatio: number;
  heightRatio: number;
  width: number;
  lean: number;
  phase: number;
  freq: number;
  color: string;
}

interface GlassPane {
  xRatio: number;
  yRatio: number;
  w: number;
  h: number;
  angle: number;
  rotSpeed: number;
  driftX: number;
  driftY: number;
  phase: number;
  alpha: number;
}

/**
 * Automatic JavaScript-driven equatorial green maize farm backdrop.
 * Uses requestAnimationFrame for continuous Ken Burns photo drift,
 * volumetric golden sunbeams, drifting morning mist, sunlit pollen motes,
 * and wind-swaying foreground maize leaf blades.
 */
export const MaizeFarmBackdrop: React.FC = () => {
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    // Seed sunlit pollen & morning dew motes
    const moteCount = width < 768 ? 24 : 44;
    const motes: PollenMote[] = Array.from({ length: moteCount }, (_, i) => {
      const r = i / moteCount;
      const hue: PollenMote['hue'] = i % 5 === 0 ? 'orange' : i % 3 === 0 ? 'white' : 'gold';
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: 0.14 + Math.random() * 0.28,
        vy: -0.06 - Math.random() * 0.14,
        radius: 1.2 + Math.random() * 2.8,
        baseAlpha: 0.22 + (1 - Math.abs(r - 0.5)) * 0.36,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.1,
        hue,
      };
    });

    // Seed soft warm sunlit haze wisps drifting through the store windows
    const wisps: MistWisp[] = [
      { x: 0.1 * width, yRatio: 0.24, widthRatio: 0.42, height: 78, speed: 9, alpha: 0.18 },
      { x: 0.58 * width, yRatio: 0.29, widthRatio: 0.46, height: 92, speed: 6.5, alpha: 0.15 },
      { x: 0.32 * width, yRatio: 0.36, widthRatio: 0.38, height: 64, speed: 12, alpha: 0.11 },
    ];

    // Seed subtle warm amber-tinted grain stalks swaying softly along lower corners
    const blades: MaizeBlade[] = [
      { side: 'left', offsetRatio: 0.01, heightRatio: 0.26, width: 20, lean: 44, phase: 0.0, freq: 0.88, color: 'rgba(154, 52, 18, 0.16)' },
      { side: 'left', offsetRatio: 0.04, heightRatio: 0.2, width: 16, lean: 58, phase: 1.1, freq: 1.05, color: 'rgba(217, 119, 6, 0.14)' },
      { side: 'right', offsetRatio: 0.01, heightRatio: 0.28, width: 22, lean: -46, phase: 0.6, freq: 0.82, color: 'rgba(154, 52, 18, 0.16)' },
      { side: 'right', offsetRatio: 0.045, heightRatio: 0.21, width: 16, lean: -60, phase: 1.8, freq: 1.04, color: 'rgba(217, 119, 6, 0.13)' },
    ];

    // Seed subtle V22 drifting translucent glass refraction panes
    const glassPanes: GlassPane[] = [
      { xRatio: 0.16, yRatio: 0.24, w: 190, h: 120, angle: -0.22, rotSpeed: 0.045, driftX: 28, driftY: 16, phase: 0.2, alpha: 0.14 },
      { xRatio: 0.78, yRatio: 0.18, w: 240, h: 140, angle: 0.18, rotSpeed: -0.038, driftX: -32, driftY: 18, phase: 1.7, alpha: 0.12 },
      { xRatio: 0.62, yRatio: 0.74, w: 220, h: 132, angle: -0.14, rotSpeed: 0.032, driftX: 22, driftY: -20, phase: 3.1, alpha: 0.11 },
      { xRatio: 0.28, yRatio: 0.8, w: 170, h: 108, angle: 0.24, rotSpeed: -0.04, driftX: -18, driftY: -16, phase: 4.5, alpha: 0.12 },
    ];

    const traceRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
      const cr = Math.min(r, w * 0.5, h * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + cr, y);
      ctx.lineTo(x + w - cr, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
      ctx.lineTo(x + w, y + h - cr);
      ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
      ctx.lineTo(x + cr, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
      ctx.lineTo(x, y + cr);
      ctx.quadraticCurveTo(x, y, x + cr, y);
      ctx.closePath();
    };

    const drawFrame = (tSec: number, dtSec: number) => {
      // 1. Slow automatic JS Ken Burns camera drift on the maize farm photo
      if (img && !prefersReduced) {
        const panX = Math.sin(tSec * 0.085) * 1.6;
        const panY = Math.cos(tSec * 0.062) * 1.1;
        const zoom = 1.06 + Math.sin(tSec * 0.07) * 0.025;
        img.style.transform = `translate3d(${panX.toFixed(3)}%, ${panY.toFixed(3)}%, 0) scale(${zoom.toFixed(4)})`;
      }

      ctx.clearRect(0, 0, width, height);

      // 2. Shifting golden equatorial morning sunbeams from top-right
      const originX = width * 0.84 + Math.sin(tSec * 0.18) * width * 0.04;
      const originY = -height * 0.08;
      const rayConfigs = [
        { angleOffset: -0.52, spread: 0.16, alpha: 0.1 },
        { angleOffset: -0.26, spread: 0.14, alpha: 0.085 },
        { angleOffset: 0.02, spread: 0.19, alpha: 0.075 },
        { angleOffset: 0.3, spread: 0.13, alpha: 0.06 },
      ];
      const rayLen = Math.hypot(width, height) * 1.05;

      for (let i = 0; i < rayConfigs.length; i += 1) {
        const rc = rayConfigs[i];
        const sway = Math.sin(tSec * 0.22 + i * 1.35) * 0.055;
        const pulse = 0.72 + Math.sin(tSec * 0.38 + i * 1.9) * 0.28;
        const a1 = Math.PI * 0.58 + rc.angleOffset + sway;
        const a2 = a1 + rc.spread;

        const grad = ctx.createLinearGradient(
          originX,
          originY,
          originX + Math.cos((a1 + a2) * 0.5) * rayLen * 0.72,
          originY + Math.sin((a1 + a2) * 0.5) * rayLen * 0.72
        );
        grad.addColorStop(0, `rgba(254, 249, 195, ${(rc.alpha * pulse).toFixed(4)})`);
        grad.addColorStop(0.55, `rgba(236, 253, 245, ${(rc.alpha * 0.4 * pulse).toFixed(4)})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(originX + Math.cos(a1) * rayLen, originY + Math.sin(a1) * rayLen);
        ctx.lineTo(originX + Math.cos(a2) * rayLen, originY + Math.sin(a2) * rayLen);
        ctx.closePath();
        ctx.fill();
      }

      // 3. Drifting morning mist wisps across the distant hills
      for (const w of wisps) {
        if (!prefersReduced) {
          w.x += w.speed * dtSec;
          const fullW = w.widthRatio * width;
          if (w.x > width + fullW * 0.55) {
            w.x = -fullW * 0.55;
          }
        }
        const rx = w.widthRatio * width * 0.5;
        const cy = w.yRatio * height + Math.sin(tSec * 0.25 + w.yRatio * 10) * 6;
        const mistGrad = ctx.createRadialGradient(w.x, cy, rx * 0.08, w.x, cy, rx);
        mistGrad.addColorStop(0, `rgba(255, 255, 255, ${w.alpha})`);
        mistGrad.addColorStop(0.6, `rgba(236, 253, 245, ${w.alpha * 0.42})`);
        mistGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        ctx.save();
        ctx.translate(w.x, cy);
        ctx.scale(1, w.height / Math.max(rx, 1));
        ctx.fillStyle = mistGrad;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Wind-swaying equatorial maize blades along lower corners
      const gust = 0.65 + Math.sin(tSec * 0.34) * 0.35;
      for (const b of blades) {
        const baseX = b.side === 'left' ? b.offsetRatio * width : width - b.offsetRatio * width;
        const baseY = height + 8;
        const bladeH = b.heightRatio * height;
        const sway =
          (Math.sin(tSec * b.freq + b.phase) * 18 + Math.sin(tSec * (b.freq * 1.9) + b.phase) * 6) *
          gust;
        const tipX = baseX + b.lean + sway;
        const tipY = baseY - bladeH + Math.abs(sway) * 0.14;
        const ctrlX = baseX + b.lean * 0.42 + sway * 0.45;
        const ctrlY = baseY - bladeH * 0.56;

        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(baseX - b.width * 0.5, baseY);
        ctx.quadraticCurveTo(ctrlX - b.width * 0.32, ctrlY, tipX, tipY);
        ctx.quadraticCurveTo(ctrlX + b.width * 0.36, ctrlY + 10, baseX + b.width * 0.5, baseY);
        ctx.closePath();
        ctx.fill();
      }

      // 5. Floating sunlit pollen & morning dew motes
      for (const m of motes) {
        if (!prefersReduced) {
          const breeze = Math.sin(tSec * 0.6 + m.phase) * 0.28 + 0.18;
          m.x += (m.vx + breeze) * dtSec * 30;
          m.y += (m.vy + Math.cos(tSec * 0.5 + m.phase) * 0.08) * dtSec * 30;

          if (m.x > width + 20) m.x = -20;
          if (m.x < -20) m.x = width + 20;
          if (m.y < -20) {
            m.y = height + 20;
            m.x = Math.random() * width;
          }
        }

        const twinkle = 0.55 + Math.sin(tSec * m.speed * 1.7 + m.phase) * 0.45;
        const alpha = m.baseAlpha * twinkle;
        const rOuter = m.radius * 3.1;
        const pGrad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, rOuter);

        if (m.hue === 'gold') {
          pGrad.addColorStop(0, `rgba(254, 240, 138, ${alpha.toFixed(3)})`);
          pGrad.addColorStop(0.45, `rgba(251, 191, 36, ${(alpha * 0.34).toFixed(3)})`);
          pGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
        } else if (m.hue === 'orange') {
          pGrad.addColorStop(0, `rgba(253, 186, 116, ${alpha.toFixed(3)})`);
          pGrad.addColorStop(0.45, `rgba(249, 115, 22, ${(alpha * 0.3).toFixed(3)})`);
          pGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        } else {
          pGrad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
          pGrad.addColorStop(0.5, `rgba(255, 237, 213, ${(alpha * 0.3).toFixed(3)})`);
          pGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        }

        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(m.x, m.y, rOuter, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. V22 drifting translucent glass refraction panes with specular rims
      for (const pane of glassPanes) {
        const px = pane.xRatio * width + Math.sin(tSec * 0.16 + pane.phase) * pane.driftX;
        const py = pane.yRatio * height + Math.cos(tSec * 0.13 + pane.phase) * pane.driftY;
        const rot = pane.angle + Math.sin(tSec * 0.12 + pane.phase) * pane.rotSpeed * 3.2;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);

        const gFill = ctx.createLinearGradient(-pane.w * 0.5, -pane.h * 0.5, pane.w * 0.5, pane.h * 0.5);
        gFill.addColorStop(0, `rgba(255, 255, 255, ${(pane.alpha * 1.15).toFixed(3)})`);
        gFill.addColorStop(0.55, `rgba(255, 237, 213, ${(pane.alpha * 0.45).toFixed(3)})`);
        gFill.addColorStop(1, `rgba(251, 146, 60, ${(pane.alpha * 0.28).toFixed(3)})`);

        traceRoundRect(-pane.w * 0.5, -pane.h * 0.5, pane.w, pane.h, 24);
        ctx.fillStyle = gFill;
        ctx.fill();

        const gStroke = ctx.createLinearGradient(-pane.w * 0.5, -pane.h * 0.5, pane.w * 0.5, pane.h * 0.5);
        gStroke.addColorStop(0, `rgba(255, 255, 255, ${(pane.alpha * 3.2).toFixed(3)})`);
        gStroke.addColorStop(0.5, `rgba(255, 237, 213, ${(pane.alpha * 1.3).toFixed(3)})`);
        gStroke.addColorStop(1, `rgba(251, 146, 60, ${(pane.alpha * 1.6).toFixed(3)})`);
        ctx.strokeStyle = gStroke;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        ctx.restore();
      }
    };

    let rafId = 0;
    let startMs = performance.now();
    let lastMs = startMs;

    if (prefersReduced) {
      drawFrame(0, 0);
    } else {
      const tick = (nowMs: number) => {
        if (document.visibilityState === 'visible') {
          const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
          const tSec = (nowMs - startMs) / 1000;
          drawFrame(tSec, dtSec);
        }
        lastMs = nowMs;
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    const onResize = () => {
      resize();
      if (prefersReduced) drawFrame(0, 0);
    };

    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-[#fdf3e7]"
    >
      {/* Full-bleed grain & produce store — dimmed glare, sharp and clearly visible */}
      <img
        ref={imgRef}
        src={grainStoreImg}
        alt=""
        className="w-full h-full object-cover object-center will-change-transform brightness-[0.74] contrast-[1.08] saturate-[1.06]"
        style={{ transform: 'scale(1.06)' }}
      />
      {/* Subtle warm dark scrim to tame harsh window light without washing out image clarity */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(44, 22, 10, 0.24) 0%, rgba(36, 18, 8, 0.16) 50%, rgba(44, 22, 10, 0.28) 100%)',
        }}
      />
      {/* Gentle warm amber depth tint (low glare) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 45% at 15% 0%, rgba(194, 65, 12, 0.12) 0%, rgba(194, 65, 12, 0) 70%), radial-gradient(45% 40% at 88% 8%, rgba(217, 119, 6, 0.08) 0%, rgba(217, 119, 6, 0) 70%)',
        }}
      />
      {/* Automatic JS glass refraction & canvas animation layer (keeps photo sharp and low-glare) */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block opacity-55" />
    </div>
  );
};
