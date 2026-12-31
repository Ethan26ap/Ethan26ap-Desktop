import React, { useEffect, useRef } from 'react';

type MotionStyle = 'glide-up' | 'pop-up' | 'fly-left' | 'fly-right' | 'lift-scale' | 'zoom-soft';

const SEQUENCE_STYLES: MotionStyle[] = [
  'glide-up',
  'fly-left',
  'fly-right',
  'zoom-soft',
  'lift-scale',
];

function isUnsafeToAnimate(el: HTMLElement): boolean {
  if (el.closest('[data-fly-ignore]')) return true;
  if (el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true') return true;
  if (el.classList.contains('fixed') || el.classList.contains('sticky')) return true;
  // Never wrap a subtree that directly mounts a fixed modal overlay
  if (el.querySelector('.fixed')) return true;
  const tag = el.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') return true;
  return false;
}

interface TargetSpec {
  el: HTMLElement;
  style: MotionStyle;
  staggerMs: number;
}

function collectSheetTargets(root: HTMLElement): TargetSpec[] {
  const seen = new Set<HTMLElement>();
  const specs: TargetSpec[] = [];

  const pushSpec = (el: HTMLElement, style: MotionStyle, staggerMs = 0) => {
    if (seen.has(el) || isUnsafeToAnimate(el)) return;
    if (el.offsetHeight === 0 && el.offsetWidth === 0) return;
    seen.add(el);
    specs.push({ el, style, staggerMs });
  };

  // Unwrap the sheet's outermost single root container (e.g. <div className="space-y-6">)
  const sheetRoot = root.firstElementChild as HTMLElement | null;
  if (!sheetRoot) return specs;

  const topBlocks: HTMLElement[] = [];
  const children = Array.from(sheetRoot.children) as HTMLElement[];

  for (const child of children) {
    // If a sheet wraps its sections inside a single <form className="space-y-*">
    if (child.tagName === 'FORM' && child.className.includes('space-y-')) {
      const formChildren = Array.from(child.children) as HTMLElement[];
      topBlocks.push(...formChildren);
    } else {
      topBlocks.push(child);
    }
  }

  let seqIndex = 0;

  for (const block of topBlocks) {
    if (isUnsafeToAnimate(block)) continue;

    // Multi-column grid rows (KPI card rows, 2-col chart rows, 4-col summaries)
    const isGridRow = block.classList.contains('grid');
    if (isGridRow) {
      const gridItems = (Array.from(block.children) as HTMLElement[]).filter(
        (item) => !isUnsafeToAnimate(item)
      );
      if (gridItems.length === 2) {
        pushSpec(gridItems[0], 'fly-left', 0);
        pushSpec(gridItems[1], 'fly-right', 90);
        continue;
      }
      if (gridItems.length >= 3) {
        gridItems.forEach((item, i) => {
          pushSpec(item, 'pop-up', Math.min(i * 65, 260));
        });
        continue;
      }
    }

    // Architectural lift for data tables or entry forms
    const hasTableOrForm = Boolean(block.querySelector('table') || block.tagName === 'FORM');
    if (seqIndex === 0) {
      pushSpec(block, 'glide-up', 0);
    } else if (hasTableOrForm) {
      pushSpec(block, 'lift-scale', 0);
    } else {
      pushSpec(block, SEQUENCE_STYLES[seqIndex % SEQUENCE_STYLES.length], 0);
    }
    seqIndex += 1;
  }

  return specs;
}

interface ScrollFlyInProps {
  /** Changing this key resets motion choreography when switching tabs */
  resetKey: string;
  children: React.ReactNode;
}

/**
 * Automatically applies choreographed scroll-triggered fly-in motion styles
 * to every tab in the workbook (Dashboards, POS, and Data Entry sheets).
 * Clears transforms after reveal (`data-fly="done"`) so fixed modals are never trapped.
 */
export const ScrollFlyIn: React.FC<ScrollFlyInProps> = ({ resetKey, children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const isFirstMount = useRef(true);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    // On real tab switches, return smoothly to top so the user experiences the fly-ins scrolling down
    if (isFirstMount.current) {
      isFirstMount.current = false;
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const markDoneTimer = new Map<HTMLElement, number>();

    const activeAnims = new Map<HTMLElement, Animation>();

    const getInitialTransform = (style: MotionStyle | undefined): string => {
      switch (style) {
        case 'pop-up':
          return 'translate3d(0, 22px, 0) scale(0.95)';
        case 'fly-left':
          return 'translate3d(-34px, 18px, 0) scale(0.985)';
        case 'fly-right':
          return 'translate3d(34px, 18px, 0) scale(0.985)';
        case 'lift-scale':
          return 'translate3d(0, 44px, 0) scale(0.972)';
        case 'zoom-soft':
          return 'translate3d(0, 16px, 0) scale(0.945)';
        case 'glide-up':
        default:
          return 'translate3d(0, 34px, 0) scale(0.985)';
      }
    };

    const reveal = (el: HTMLElement, delayMs = 0) => {
      const state = el.dataset.fly;
      if (state === 'in' || state === 'done') return;

      el.dataset.fly = 'in';

      if (typeof el.animate === 'function') {
        const fromTransform = getInitialTransform(el.dataset.flyStyle as MotionStyle | undefined);
        const anim = el.animate(
          [
            { opacity: 0, transform: fromTransform },
            { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
          ],
          {
            duration: 620,
            delay: delayMs,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'both',
          }
        );
        activeAnims.set(el, anim);
        const finish = () => {
          el.dataset.fly = 'done';
          el.style.opacity = '';
          el.style.transform = '';
          activeAnims.delete(el);
        };
        anim.onfinish = finish;
        anim.oncancel = () => activeAnims.delete(el);
      } else {
        el.style.transitionDelay = delayMs > 0 ? `${delayMs}ms` : '';
        const prevTimer = markDoneTimer.get(el);
        if (prevTimer) window.clearTimeout(prevTimer);

        const timer = window.setTimeout(() => {
          if (el.dataset.fly === 'in') {
            el.dataset.fly = 'done';
            el.style.transitionDelay = '';
          }
          markDoneTimer.delete(el);
        }, delayMs + 680);
        markDoneTimer.set(el, timer);
      }
    };

    const specsNow = () => collectSheetTargets(root);

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      for (const { el } of specsNow()) {
        el.dataset.fly = 'done';
      }
      if (progressRef.current) progressRef.current.style.transform = 'scaleX(0)';
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        let waveIdx = 0;
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight * 0.94) {
            const baseStagger = Number(el.dataset.flyStagger || '0');
            const delay = baseStagger > 0 ? baseStagger : Math.min(waveIdx * 65, 260);
            reveal(el, delay);
            waveIdx += 1;
            observer.unobserve(el);
          }
        }
      },
      {
        threshold: 0.05,
        rootMargin: '0px 0px -28px 0px',
      }
    );

    const register = () => {
      const specs = specsNow();
      const foldLine = window.innerHeight * 0.95;
      let aboveWave = 0;

      for (const { el, style, staggerMs } of specs) {
        if (el.dataset.fly === 'pending' || el.dataset.fly === 'in' || el.dataset.fly === 'done') {
          continue;
        }
        el.dataset.flyStyle = style;
        el.dataset.flyStagger = String(staggerMs);

        const rect = el.getBoundingClientRect();
        if (rect.top < foldLine) {
          el.dataset.fly = 'pending';
          const delay = staggerMs > 0 ? Math.min(staggerMs, 260) : Math.min(aboveWave * 65, 240);
          aboveWave += 1;
          requestAnimationFrame(() => {
            requestAnimationFrame(() => reveal(el, delay));
          });
        } else {
          el.dataset.fly = 'pending';
          observer.observe(el);
        }
      }
    };

    // Wait one frame so newly switched tab DOM finishes measuring cleanly
    const initRaf = requestAnimationFrame(() => register());

    // Observe dynamic DOM updates (async Firestore data, Audit sub-tabs, expanding rows)
    let mutRaf = 0;
    const mutationObserver = new MutationObserver(() => {
      if (mutRaf) return;
      mutRaf = requestAnimationFrame(() => {
        mutRaf = 0;
        register();
        updateProgress();
      });
    });
    mutationObserver.observe(root, { childList: true, subtree: true });

    // Direct DOM scroll-progress bar + fast-scroll safety reveal (zero React re-renders)
    const updateProgress = () => {
      const bar = progressRef.current;
      if (!bar) return;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll <= 60) {
        bar.style.opacity = '0';
        bar.style.transform = 'scaleX(0)';
        return;
      }
      const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      bar.style.opacity = '1';
      bar.style.transform = `scaleX(${ratio})`;
    };

    let scrollRaf = 0;
    const handleScroll = () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        updateProgress();
        const limit = window.innerHeight * 0.98;
        for (const { el } of specsNow()) {
          if (el.dataset.fly === 'pending' && el.getBoundingClientRect().top < limit) {
            reveal(el, Number(el.dataset.flyStagger || '0'));
            observer.unobserve(el);
          }
        }
      });
    };

    let pointerRaf = 0;
    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReduced || pointerRaf) return;
      const target = e.target as HTMLElement | null;
      const card = target?.closest('.v32-card, .v32-kpi-card') as HTMLElement | null;
      if (!card) return;
      const cx = e.clientX;
      const cy = e.clientY;
      pointerRaf = requestAnimationFrame(() => {
        pointerRaf = 0;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--gx', `${(cx - rect.left).toFixed(1)}px`);
        card.style.setProperty('--gy', `${(cy - rect.top).toFixed(1)}px`);
      });
    };

    updateProgress();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    root.addEventListener('pointermove', handlePointerMove, { passive: true });

    return () => {
      cancelAnimationFrame(initRaf);
      if (mutRaf) cancelAnimationFrame(mutRaf);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      if (pointerRaf) cancelAnimationFrame(pointerRaf);
      observer.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      root.removeEventListener('pointermove', handlePointerMove);
      for (const anim of activeAnims.values()) anim.cancel();
      activeAnims.clear();
      for (const t of markDoneTimer.values()) window.clearTimeout(t);
      markDoneTimer.clear();
    };
  }, [resetKey]);

  return (
    <>
      <div
        ref={progressRef}
        aria-hidden="true"
        className="fixed top-14 left-0 right-0 h-[2px] z-30 origin-left bg-gradient-to-r from-orange-700 via-orange-500 to-amber-400 pointer-events-none transition-opacity duration-200 shadow-[0_0_8px_rgba(234,88,12,0.5)]"
        style={{ transform: 'scaleX(0)', opacity: 0 }}
      />
      <div ref={containerRef} key={resetKey} className="scroll-fly-scope overflow-x-clip">
        {children}
      </div>
    </>
  );
};
