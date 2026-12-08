import { Fragment, useEffect, useRef } from 'react';
import { arNum } from '@/lib/formatNumber';
import { gsap } from 'gsap';
import { onceInView } from '@/ijaz/lib/onceInView';

// =============================================
// Reveal-on-scroll, without a frame loop
// =============================================
//
// These used GSAP's ScrollTrigger. Once registered, ScrollTrigger keeps an
// empty requestAnimationFrame loop running for as long as it is enabled (a
// workaround for an old Firefox repaint bug). That loop outlived the section:
// after one visit to الإعجاز, every screen of the app kept producing 60
// frames a second while nothing moved. An IntersectionObserver tells us the
// same thing with no loop at all, and the reveal itself is a plain tween.

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'fade-up' | 'fade-down' | 'fade-left' | 'fade-right' | 'scale' | 'rotate' | 'split' | 'blur';
  delay?: number;
  duration?: number;
}

// Where each variant starts. «blur» used to animate a 20px blur filter, which
// redraws the whole section on every frame of the reveal while the list
// scrolls; it now rises and settles like the others, a little softer.
const REVEAL_FROM: Record<NonNullable<ScrollRevealProps['variant']>, gsap.TweenVars> = {
  'fade-up': { y: 60, opacity: 0 },
  'fade-down': { y: -60, opacity: 0 },
  'fade-left': { x: 80, opacity: 0 },
  'fade-right': { x: -80, opacity: 0 },
  'scale': { scale: 0.8, opacity: 0 },
  'rotate': { rotation: 10, opacity: 0, y: 40 },
  'split': { clipPath: 'inset(50% 0 50% 0)', opacity: 0 },
  'blur': { y: 30, scale: 0.97, opacity: 0 },
};

const REVEAL_TO: Record<string, string | number> = {
  opacity: 1,
  scale: 1,
  clipPath: 'inset(0% 0 0% 0)',
};

export function ScrollReveal({
  children,
  className = '',
  variant = 'fade-up',
  delay = 0,
  duration = 1,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;

    const from = REVEAL_FROM[variant] ?? REVEAL_FROM['fade-up'];
    gsap.set(el, from);
    let tween: gsap.core.Tween | null = null;
    const stop = onceInView(el, 0.85, () => {
      tween = gsap.to(el, {
        ...Object.fromEntries(Object.keys(from).map((key) => [key, REVEAL_TO[key] ?? 0])),
        duration,
        delay,
        ease: 'power3.out',
        // A transform left behind would make the section the containing
        // block of anything fixed inside it.
        clearProps: 'transform,opacity,clipPath',
      });
    });

    return () => {
      stop();
      tween?.kill();
    };
  }, [variant, delay, duration]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

// =============================================
// Text Reveal Animation
// =============================================

interface TextRevealProps {
  text: string;
  className?: string;
  tag?: 'h1' | 'h2' | 'h3' | 'p' | 'span';
  stagger?: number;
  delay?: number;
}

export function TextReveal({
  text,
  className = '',
  tag: Tag = 'h2',
  stagger = 0.03,
  delay = 0,
}: TextRevealProps) {
  const containerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || prefersReducedMotion()) return;

    const words = el.querySelectorAll('.word');
    gsap.set(words, { y: '100%', opacity: 0 });
    let tween: gsap.core.Tween | null = null;
    const stop = onceInView(el, 0.8, () => {
      tween = gsap.to(words, {
        y: '0%',
        opacity: 1,
        duration: 0.8,
        stagger,
        delay,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    });

    return () => {
      stop();
      tween?.kill();
    };
  }, [stagger, delay]);

  // A real space between the words, so the heading reads (and copies, and is
  // spoken) as words, not one run of letters.
  const words = text.split(' ').map((word, i) => (
    <Fragment key={i}>
      {i > 0 ? ' ' : null}
      <span className="inline-block overflow-hidden">
        <span className="word inline-block">{word}</span>
      </span>
    </Fragment>
  ));

  return (
    <Tag ref={containerRef as React.Ref<never>} className={className}>
      {words}
    </Tag>
  );
}

// =============================================
// Counter Animation
// =============================================

interface AnimatedCounterProps {
  target: number;
  suffix?: string;
  prefix?: string;
  className?: string;
  duration?: number;
}

export function AnimatedCounter({
  target,
  suffix = '',
  prefix = '',
  className = '',
  duration = 2,
}: AnimatedCounterProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;

    const count = { value: 0 };
    let tween: gsap.core.Tween | null = null;
    const stop = onceInView(el, 0.8, () => {
      tween = gsap.to(count, {
        value: target,
        duration,
        ease: 'power2.out',
        onUpdate: () => {
          el.textContent = `${prefix}${arNum(Math.round(count.value))}${suffix}`;
        },
      });
    });

    return () => {
      stop();
      tween?.kill();
    };
  }, [target, suffix, prefix, duration]);

  // The real number until the count-up starts, so it never reads «0».
  return <span ref={ref} className={className}>{`${prefix}${arNum(target)}${suffix}`}</span>;
}
