import { motion } from 'framer-motion';
import type { MiracleVisualProps } from '../MiracleVisualRegistry';
import { CURVE } from "@/lib/motion";

// 📜 البشارة في الإنجيل — The Gospel's promise of "the Paraclete" → Periklytos → Ahmad ﷺ
// Unfurling Gospel scroll + word-by-word highlight + transliteration match cards (same design as Isaiah 40).

type Tok = { t: string; c?: string };
const VERSE: Tok[] = [
  { t: 'And I will ask the Father, and he will give you another' },
  { t: 'باراكليتوس', c: '#d4a853' }, { t: ', to be with you' },
  { t: 'forever', c: '#2dd4a8' }, { t: '.' },
];

const MATCHES = [
  { ref: 'يوحنا ١٤:١٦', text: '«معزّيًا آخر»', match: 'παράκλητος Paraklētos = المُعزِّي', color: '#d4a853' },
  { ref: 'Greek', text: 'περικλυτός (المحمود)', match: 'الأكثر حمدًا، المُمَجَّد', color: '#f472b6' },
  { ref: 'الصف ٦', text: '“اسمه أحمد”', match: 'أحمد ﷺ = الأكثر حمدًا (= Periklytos)', color: '#2dd4a8' },
];

export default function ProphecyBibleVisual({ className }: MiracleVisualProps) {
  return (
    <div className={`relative w-full h-full flex flex-col items-center justify-center gap-3 px-5 py-6 select-none overflow-hidden ${className || ''}`}>
      {/* Background */}
      <div className="absolute inset-0 bg-linear-to-br from-[#0c0a16] via-deep-navy to-[#0a1010] pointer-events-none" />
      {/* Soft glow behind scroll */}
      <motion.div
        className="absolute left-1/2 top-[40%] -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none"
        style={{ width: 360, height: 240, background: 'radial-gradient(ellipse at center, rgba(168,140,255,0.14), transparent 70%)' }}
        animate={{ opacity: [0.5, 0.85, 0.5] }}
        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Title */}
      <motion.p
        initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
        className="relative z-10 font-tajawal text-[11px] tracking-[0.25em]" style={{ color: 'rgba(212,168,83,0.7)' }}
      >
        إنجيل يوحنا، البشارة بالمُعزِّي
      </motion.p>

      {/* ── Unfurling scroll ── */}
      <div className="relative z-10 w-full max-w-md flex items-stretch justify-center">
        <div className="w-3.5 rounded-l-sm shrink-0" style={{ background: 'linear-gradient(90deg,#4a2f5e,#7a5aa0 40%,#5b3d80)' }} />
        <motion.div
          initial={{ scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ duration: 1.1, ease: CURVE.out, delay: 0.2 }}
          style={{ transformOrigin: 'center', background: 'linear-gradient(180deg,#f0e9da,#e6dcc6 55%,#dccfb2)', boxShadow: 'inset 0 0 26px rgba(90,70,120,0.3)' }}
          className="flex-1 px-4 py-4 relative"
        >
          <div className="absolute inset-y-0 left-0 w-4 pointer-events-none" style={{ background: 'linear-gradient(90deg,rgba(70,50,100,0.32),transparent)' }} />
          <div className="absolute inset-y-0 right-0 w-4 pointer-events-none" style={{ background: 'linear-gradient(270deg,rgba(70,50,100,0.32),transparent)' }} />

          <p className="text-center leading-relaxed text-[13px] md:text-sm font-serif" style={{ color: '#332a44' }}>
            {VERSE.map((tok, i) => (
              <motion.span
                key={i}
                initial={{ opacity: 0 }}
                animate={tok.c
                  ? { opacity: 1, color: [tok.c, '#332a44', tok.c], textShadow: ['0 0 0px transparent', `0 0 10px ${tok.c}99`, '0 0 0px transparent'] }
                  : { opacity: 1 }}
                transition={tok.c
                  ? { opacity: { delay: 0.9 + i * 0.16, duration: 0.4 }, default: { delay: 1.6, duration: 3.2, repeat: Infinity, repeatDelay: 1.5 } }
                  : { delay: 0.9 + i * 0.16, duration: 0.4 }}
                style={{ fontWeight: tok.c ? 700 : 400 }}
              >
                {tok.t}{' '}
              </motion.span>
            ))}
          </p>
        </motion.div>
        <div className="w-3.5 rounded-r-sm shrink-0" style={{ background: 'linear-gradient(270deg,#4a2f5e,#7a5aa0 40%,#5b3d80)' }} />
      </div>

      {/* Prophecy matches */}
      <div className="relative z-10 flex flex-col gap-2 w-full max-w-md">
        {MATCHES.map((m, i) => (
          <motion.div
            key={m.ref + i}
            initial={{ opacity: 0, x: -18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 2.2 + i * 0.25, duration: 0.5 }}
            className="rounded-lg p-2.5"
            style={{ background: m.color + '12', border: `1px solid ${m.color}30` }}
          >
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-sm shrink-0" style={{ background: m.color + '25', color: m.color }}>
                {m.ref}
              </span>
              <span className="text-gray-300 text-[11px] italic truncate">{m.text}</span>
            </div>
            <p className="text-[11px] font-tajawal font-medium flex items-center gap-1.5" dir="rtl" style={{ color: m.color }}>
              <span className="font-amiri">↩</span>
              <span>{m.match}</span>
            </p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
