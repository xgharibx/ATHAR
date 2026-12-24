/**
 * One language of icons for the whole app, in every design. Write the emoji as
 * before, inside this: `<SkyIcon>📿</SkyIcon>`. What shows is a window onto the sky
 * drawn by the app (skyWindows.ts), or a line icon in the same frame, so it looks the
 * same on every phone. It is as large as the text round it unless told.
 */
import * as React from "react";
import {
  AlarmClock, Bell, BicepsFlexed, BowArrow, Brain, Car, Castle, ChartColumn, CircleCheck, Coins, Crown, DoorOpen, Footprints, Gem, Globe, GraduationCap,
  Hand, Headphones, Heart, KeyRound, Lightbulb, Mail, MapPin, Medal, Mic, Mountain, PartyPopper, Pickaxe, RotateCw, ScanFace, Search, Settings, Ship, Star,
  Bookmark, BookOpen, Circle, CloudRain, CloudSun, Droplet, Leaf, LibraryBig, Moon, PenLine, ScrollText, Sparkles, Sprout, Sun, Sunrise, Sunset,
  Swords, Timer, TriangleAlert, Trophy, Video, Volume2, Waves, Zap, Flame, type LucideIcon,
} from "lucide-react";
import { finishWindows, onSkyWindows, skyWindowPicture, type SkyWindow } from "./skyWindows";
import "@/styles/skyIcon.css";

/** Emoji and the window each one opens. */
const WINDOWS: Record<string, SkyWindow> = {
  "🌅": "dawn", "☀": "dawn", "🌇": "dusk", "🌆": "dusk", "🌙": "dusk", "🌕": "dusk", "🌑": "night", "🌌": "night", "🌠": "night", "💤": "night", "🌄": "firstlight", "🌤": "firstlight",
  "📿": "beads", "🕌": "dome", "🧎": "arch", "💧": "drop", "🚿": "drop", "📖": "mushaf", "📗": "mushaf", "📚": "books", "📜": "scroll", "🤲": "hands", "👐": "hands", "🙌": "hands",
  "🛡": "lantern", "🕯": "lantern", "🧭": "guide", "🕋": "kaaba", "🏡": "home", "🏠": "home", "📣": "minaret", "🍽": "dates", "⭐": "star", "🌟": "star", "🏅": "star",
  "✨": "many", "💫": "many", "✦": "pen", "✏": "pen", "📝": "pen", "☪": "lattice", "🌿": "branch", "🌱": "branch", "🌸": "branch", "🌹": "branch", "💐": "branch", "🕊": "branch",
  "🤝": "branch", "💛": "heart", "🤍": "heart", "❤": "heart", "🏜": "palm", "🐪": "palm", "🗺": "palm", "🐑": "kaaba",
};

const [EMBER, GOLD, ROSE, SKY, TEAL, VIOLET, STONE] = ["#f97316", "#eab308", "#f43f5e", "#3b82f6", "#10b981", "#8b5cf6", "#94a3b8"];
/** Emoji that are a sign more than a place: a line icon, and the colour of its light. */
const SIGNS: Record<string, readonly [LucideIcon, string]> = {
  "🔥": [Flame, EMBER], "⚡": [Zap, GOLD], "🏆": [Trophy, GOLD], "🥇": [Medal, "#f5b942"], "🥈": [Medal, "#b8c4d4"], "🥉": [Medal, "#cd8b52"], "💎": [Gem, VIOLET], "👑": [Crown, GOLD],
  "🎓": [GraduationCap, SKY], "🎙": [Mic, VIOLET], "🎧": [Headphones, VIOLET], "🎵": [Volume2, VIOLET], "🔔": [Bell, GOLD], "🔍": [Search, SKY], "📊": [ChartColumn, TEAL], "⚙": [Settings, STONE],
  "✅": [CircleCheck, TEAL], "💡": [Lightbulb, GOLD], "🎉": [PartyPopper, ROSE], "📍": [MapPin, ROSE], "🔖": [Bookmark, GOLD], "🌋": [Mountain, EMBER], "👶": [Heart, ROSE], "👤": [Star, STONE], "⏰": [AlarmClock, SKY], "⏱": [Timer, SKY], "⚠": [TriangleAlert, EMBER], "🔄": [RotateCw, SKY],
  "🎥": [Video, ROSE], "🧠": [Brain, VIOLET], "💪": [BicepsFlexed, EMBER], "🦶": [Footprints, SKY], "👆": [Hand, SKY], "😌": [ScanFace, SKY], "🫀": [Heart, ROSE], "🙏": [Hand, TEAL],
  "⚔": [Swords, STONE], "🗡": [Swords, STONE], "🏹": [BowArrow, EMBER], "🦁": [Star, GOLD], "💰": [Coins, GOLD], "🌍": [Globe, SKY], "🌏": [Globe, SKY], "🌐": [Globe, SKY], "🔐": [KeyRound, GOLD],
  "✉": [Mail, SKY], "⛰": [Mountain, STONE], "🏰": [Castle, STONE], "⛏": [Pickaxe, STONE], "⛵": [Ship, SKY], "🌊": [Waves, SKY], "🚪": [DoorOpen, EMBER], "🚗": [Car, SKY],
};

/** Among words a whole window is too much: there these are line icons too. */
const FLAT: Record<string, readonly [LucideIcon, string]> = {
  "✨": [Sparkles, GOLD], "💫": [Sparkles, GOLD], "📖": [BookOpen, TEAL], "📗": [BookOpen, TEAL], "📚": [LibraryBig, SKY], "📜": [ScrollText, GOLD], "🌙": [Moon, VIOLET], "💤": [Moon, VIOLET], "☀": [Sun, GOLD], "🌤": [CloudSun, SKY],
  "🌇": [Sunset, EMBER], "🌆": [Sunset, EMBER], "🌅": [Sunrise, EMBER], "🌿": [Leaf, TEAL], "🌱": [Sprout, TEAL], "🍂": [Leaf, EMBER], "⭐": [Star, GOLD], "🌟": [Star, GOLD], "❤": [Heart, ROSE], "💛": [Heart, GOLD], "🤍": [Heart, STONE],
  "🔖": [Bookmark, GOLD], "💧": [Droplet, SKY], "😟": [CloudRain, SKY], "⚪": [Circle, "#e2e8f0"], "⚫": [Circle, "#64748b"], "📝": [PenLine, VIOLET], "✏": [PenLine, VIOLET],
};

/** The same sign with or without its colour mark (U+FE0F). */
const plain = (emoji: string) => emoji.replace(/\uFE0F/g, "").trim();

/** What is drawn for this emoji, or null where the app has nothing of its own. */
export function drawnFor(emoji: string): { window: SkyWindow } | { sign: LucideIcon; light: string } | null {
  const key = plain(emoji);
  if (WINDOWS[key]) return { window: WINDOWS[key] };
  const sign = SIGNS[key];
  return sign ? { sign: sign[0], light: sign[1] } : null;
}

type Props = {
  /** The emoji. */
  children: string;
  /** A window of its own, where the emoji alone does not tell (one 🕌 for a prayer, another for a mosque). */
  art?: SkyWindow;
  /** Pixels. Left out, it follows the text. */
  size?: number;
  /** Beside words on a line of its own colour: only the line icon, with no frame. */
  flat?: boolean;
  className?: string;
};

function WindowPicture({ name, className, style }: { name: SkyWindow; className: string; style?: React.CSSProperties }) {
  React.useEffect(() => finishWindows(name), [name]);
  const now = () => skyWindowPicture(name);
  const src = React.useSyncExternalStore(onSkyWindows, now, now);
  return <img src={src} alt="" aria-hidden="true" draggable={false} decoding="async" className={`sky-icon ${className}`} style={style} />;
}

export function SkyIcon({ children, art, size, flat = false, className = "" }: Props) {
  const among = flat && !art ? FLAT[plain(children)] : undefined;
  const drawn = art ? { window: art } : among ? { sign: among[0], light: among[1] } : drawnFor(children);
  const style = size ? ({ "--sky-icon": `${size}px` } as React.CSSProperties) : undefined;
  if (plain(children) === "ﷺ") return <span className={`sky-icon sky-sign is-name ${className}`} style={{ ...style, "--light": "#b8861f" } as React.CSSProperties} aria-hidden="true"><b>ﷺ</b></span>;
  if (!drawn) return <>{children}</>;
  if ("window" in drawn) return <WindowPicture name={drawn.window} className={className} style={style} />;
  const { sign: Sign, light } = drawn;
  if (flat) return <Sign className={`sky-flat ${className}`} style={{ ...style, color: light }} aria-hidden="true" />;
  return <span className={`sky-icon sky-sign ${className}`} style={{ ...style, "--light": light } as React.CSSProperties} aria-hidden="true"><Sign /></span>;
}

const EMOJI = /(\p{Extended_Pictographic}\uFE0F?)/gu;
/** A sentence that carries emoji among its words: each is drawn where it stands. */
export function SkyText({ children }: { children: string }) {
  return <>{children.split(EMOJI).map((part, i) => (i % 2 ? <SkyIcon key={i} flat>{part}</SkyIcon> : part))}</>;
}
