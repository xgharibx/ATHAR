/**
 * «السماع» of the classic design (in place of the old floating radio): a small
 * panel with the recitation to resume, the four ways into the section (whole
 * surahs, the golden recordings, the night prayers of the two Harams, the
 * tawasheeh), and the live radio among them. The Quran's top bar opens it
 * (lib/mediaPanel); it no longer floats over the Quran's pages, where it
 * covered their buttons. While the radio is on, a floating button shows it
 * from every page, with the means to stop it.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, Headphones, Loader2, Moon, Music, Play, Radio, Sparkles, Square } from "lucide-react";
import "@/styles/listen.css";
import { getRadioState, playRadio, stopRadio, subscribeRadio } from "@/lib/radioPlayer";
import { playTracks } from "@/lib/listen/player";
import { resumable, useListenStore } from "@/lib/listen/store";
import { ListenEmblem } from "@/components/listen/ListenEmblem";
import { onOpenMediaPanel } from "@/lib/mediaPanel";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { useReread } from "@/hooks/useOnReturn";

function useRadioState() {
  const [state, setState] = useReread(getRadioState);
  React.useEffect(() => subscribeRadio(() => setState(getRadioState())), []);
  return state;
}

const WAYS = [
  { to: "/listen", title: "سور كاملة", sub: "بأصوات قرّاء العالم", icon: BookOpen },
  { to: "/listen/golden", title: "التسجيلات الذهبية", sub: "المصاحف المجوّدة", icon: Sparkles },
  { to: "/listen/qiyam", title: "قيام الليل", sub: "من الحرمين", icon: Moon },
  { to: "/listen/tawasheeh", title: "التواشيح", sub: "والابتهالات", icon: Music },
] as const;

const SPOT: React.CSSProperties = {
  bottom: "calc(var(--mobile-nav-height) + (var(--mobile-nav-gap) * 2) + var(--sab))",
  left: "16px",
};

export function FloatingMedia() {
  const [open, setOpen] = React.useState(false);
  const radio = useRadioState();
  const last = useListenStore((s) => resumable(s.history)[0]);
  const navigate = useNavigate();

  // Asked for from elsewhere (the Quran's top bar): on a phone or tablet only
  // (a wide screen has the sidebar). The shared sheet returns the focus to
  // whatever asked when it closes.
  React.useEffect(
    () =>
      onOpenMediaPanel(() => {
        if (window.matchMedia("(min-width: 1280px)").matches) return false;
        setOpen(true);
        return true;
      }),
    [],
  );

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  return (
    <>
      {/* Only the radio playing brings the button out; otherwise the panel
          opens when asked. */}
      {radio.playing ? (
        <button
          type="button"
          className="fab xl:hidden ring-2 ring-ok-60"
          style={SPOT}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label="السماع: راديو القرآن يُبث الآن"
        >
          {radio.loading ? (
            <Loader2 size={22} aria-hidden="true" className="animate-spin" />
          ) : (
            <span className="fm-eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </button>
      ) : null}
      <Modal open={open} onClose={() => setOpen(false)} ariaLabel="السماع">
        <div className="px-4 pt-1 pb-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Headphones size={17} aria-hidden="true" style={{ color: "var(--accent)" }} />
            <div className="text-[15px] font-bold">السماع</div>
          </div>
          <ModalCloseButton onClose={() => setOpen(false)} />
        </div>

        {radio.playing ? (
          <div className="flex items-center gap-3 rounded-2xl px-3 py-2.5 mb-2.5 border" style={{ background: "color-mix(in srgb, var(--ok) 12%, transparent)", borderColor: "color-mix(in srgb, var(--ok) 40%, transparent)" }}>
            <Radio size={18} aria-hidden="true" style={{ color: "var(--ok)" }} />
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-semibold">راديو القرآن</span>
              <span className="flex items-center gap-1 text-[11px]" style={{ color: "var(--ok)" }}>
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-(--ok) animate-pulse inline-block" /> بث مباشر
              </span>
            </span>
            <button type="button" onClick={() => stopRadio()} className="w-9 h-9 rounded-full grid place-items-center bg-(--card) border border-(--stroke)" aria-label="إيقاف البث">
              <Square size={13} fill="currentColor" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {last ? (
          <button
            type="button"
            className="w-full flex items-center gap-3 rounded-2xl px-3 py-2.5 mb-2.5 text-right bg-accent-15 border border-accent-50 press-effect"
            onClick={() => {
              setOpen(false);
              playTracks([last.track], 0, { resume: true });
            }}
            aria-label={`أكمل الاستماع: ${last.track.title}، ${last.track.artist}`}
          >
            <ListenEmblem size={40} />
            <span className="flex-1 min-w-0">
              <span className="block text-[11px] font-bold text-(--accent)">أكمل الاستماع</span>
              <span className="block text-[13px] font-semibold truncate">{last.track.title}</span>
              <span className="block text-[11px] text-(--muted) truncate">{last.track.artist}</span>
            </span>
            <Play size={18} fill="currentColor" className="text-(--accent) shrink-0" aria-hidden="true" />
          </button>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          {WAYS.map((w) => (
            <button key={w.to} type="button" className="fm-tile press-effect" onClick={() => go(w.to)}>
              <w.icon size={18} aria-hidden="true" />
              <b>{w.title}</b>
              <span>{w.sub}</span>
            </button>
          ))}
        </div>

        {!radio.playing ? (
          <button
            type="button"
            className="mt-2.5 w-full flex items-center justify-center gap-2 rounded-2xl py-2.5 text-[13px] bg-(--card) border border-(--stroke) press-effect"
            onClick={() => playRadio(radio.stationIdx)}
          >
            <Radio size={15} aria-hidden="true" /> راديو القرآن، بث مباشر
          </button>
        ) : null}
        </div>
      </Modal>
    </>
  );
}
