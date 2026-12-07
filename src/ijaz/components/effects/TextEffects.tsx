
import * as React from 'react';

// =============================================
// Cinematic typewriter text component
// =============================================
//
// Types each phrase, holds it, erases it and types the next. It was
// react-type-animation, whose loop kept typing after its page had closed: a
// visit to الإعجاز left a hidden typewriter (and its animation frames)
// running on every screen afterwards. This one stops with its page, and
// waits while it is off screen or the app is in the background.

interface CinematicTypewriterProps {
  /** Phrases, each optionally followed by how long to hold it, in ms. */
  sequences: (string | number)[];
  className?: string;
  /** 1–99, higher is faster: a letter every (100 − speed) ms. */
  speed?: number;
  cursor?: boolean;
  /** How many times to go through the phrases (Infinity: for as long as it is seen). */
  repeat?: number;
  wrapper?: 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'div';
}

function phrasesOf(sequences: (string | number)[]): Array<{ text: string; hold: number }> {
  const out: Array<{ text: string; hold: number }> = [];
  for (const step of sequences) {
    if (typeof step === 'string') out.push({ text: step, hold: 1500 });
    else if (out.length) out[out.length - 1].hold = step;
  }
  return out;
}

export function CinematicTypewriter({
  sequences,
  className = '',
  speed = 50,
  cursor = true,
  repeat = Infinity,
  wrapper: Wrapper = 'span',
}: CinematicTypewriterProps) {
  // Keyed by content: the page passes a new array on every render, and
  // restarting would retype the phrase each time the page redraws.
  const key = JSON.stringify(sequences);
  const phrases = React.useMemo(() => phrasesOf(JSON.parse(key) as (string | number)[]), [key]);
  const ref = React.useRef<HTMLElement>(null);
  const [shown, setShown] = React.useState('');
  const reduce = React.useMemo(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    [],
  );

  React.useEffect(() => {
    // With reduced motion the first phrase simply stands (see the render).
    if (!phrases.length || reduce) return;
    const step = Math.max(10, 100 - Math.min(99, Math.max(1, speed)));
    let timer: number | undefined;
    let visible = true;
    let waiting = false;
    let phrase = 0;
    let length = 0;
    let erasing = false;
    let rounds = 0;

    const schedule = (ms: number) => {
      timer = window.setTimeout(tick, ms);
    };
    const tick = () => {
      timer = undefined;
      if (!visible || document.hidden) {
        waiting = true;
        return;
      }
      const text = phrases[phrase].text;
      if (!erasing) {
        if (length < text.length) {
          length += 1;
          setShown(text.slice(0, length));
          schedule(step);
          return;
        }
        const last = phrase === phrases.length - 1;
        if (last && rounds + 1 >= repeat) return; // done: rest on the last phrase
        erasing = true;
        schedule(phrases[phrase].hold);
        return;
      }
      if (length > 0) {
        length -= 1;
        setShown(text.slice(0, length));
        schedule(step);
        return;
      }
      erasing = false;
      phrase += 1;
      if (phrase >= phrases.length) {
        phrase = 0;
        rounds += 1;
      }
      schedule(step * 4);
    };
    const resume = () => {
      if (waiting && visible && !document.hidden) {
        waiting = false;
        schedule(step);
      }
    };

    const el = ref.current;
    const io =
      el && typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            visible = entries.some((e) => e.isIntersecting);
            resume();
          })
        : null;
    if (io && el) io.observe(el);
    document.addEventListener('visibilitychange', resume);
    schedule(step);

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      io?.disconnect();
      document.removeEventListener('visibilitychange', resume);
    };
  }, [phrases, speed, repeat, reduce]);

  return (
    <Wrapper ref={ref as React.Ref<never>} className={className}>
      <span className="sr-only">{phrases.map((p) => p.text).join('، ')}</span>
      <span aria-hidden="true">
        {reduce ? (phrases[0]?.text ?? '') : shown}
        {cursor && !reduce ? <span className="typewriter-cursor">|</span> : null}
      </span>
    </Wrapper>
  );
}

// =============================================
// Glitch Text Effect
// =============================================

interface GlitchTextProps {
  text: string;
  className?: string;
}

export function GlitchText({ text, className = '' }: GlitchTextProps) {
  return (
    <span className={`glitch-text ${className}`} data-text={text}>
      {text}
    </span>
  );
}

// =============================================
// Gradient Text with Animation
// =============================================

interface AnimatedGradientTextProps {
  children: React.ReactNode;
  className?: string;
  colors?: string[];
}

export function AnimatedGradientText({
  children,
  className = '',
  colors = ['#6366f1', '#a5b4fc', '#e879f9', '#2dd4a8', '#a5b4fc', '#6366f1'],
}: AnimatedGradientTextProps) {
  const gradient = colors.join(', ');
  
  return (
    <span
      className={`animated-gradient-text ${className}`}
      style={{
        backgroundImage: `linear-gradient(90deg, ${gradient})`,
        backgroundSize: '300% 100%',
        backgroundClip: 'text',
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        animation: 'gradient-shift 8s ease infinite',
      }}
    >
      {children}
    </span>
  );
}

// =============================================
// Morphing Number Display
// =============================================

interface MorphingNumberProps {
  value: number;
  className?: string;
  suffix?: string;
  prefix?: string;
}

export function MorphingNumber({
  value,
  className = '',
  suffix = '',
  prefix = '',
}: MorphingNumberProps) {
  const digits = value.toString().split('');
  
  return (
    <span className={`inline-flex items-baseline ${className}`}>
      {prefix && <span className="text-[0.5em] opacity-70 ml-1">{prefix}</span>}
      {digits.map((digit, i) => (
        <span
          key={`${i}-${digit}`}
          className="inline-block morphing-digit"
          style={{
            animationDelay: `${i * 0.1}s`,
          }}
        >
          {digit}
        </span>
      ))}
      {suffix && <span className="text-[0.5em] opacity-70 mr-1">{suffix}</span>}
    </span>
  );
}

// =============================================
// Floating Label
// =============================================

interface FloatingLabelProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

export function FloatingLabel({ children, className = '', delay = 0 }: FloatingLabelProps) {
  return (
    <span
      className={`inline-block floating-label ${className}`}
      style={{ animationDelay: `${delay}s` }}
    >
      {children}
    </span>
  );
}
