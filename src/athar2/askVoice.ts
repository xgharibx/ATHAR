/** The phone's own ear (AskVoicePlugin.java, AskVoice.swift). It only hears: nothing on the phone reads an answer aloud. Null in a browser. */
import { Capacitor, type PluginListenerHandle, registerPlugin } from "@capacitor/core";

export type Sound = { type: string; /** In base 64. */ data: string };
type AskVoice = {
  can(): Promise<{ hears?: boolean }>;
  /** `keepSound`: only for the server's ear (ear.ts). Without it an iPhone keeps none. */
  listen(options: { locale: string; hints?: string[]; silenceMs?: number; keepSound?: boolean }): Promise<void>;
  /** Finishes what it is hearing. */
  hush(): Promise<void>;
  drop(): Promise<void>;
  /** `sound`: what was heard, only from an iPhone that was asked to keep it. */
  addListener(event: "heard", heard: (e: { text?: string; others?: string[]; final?: boolean; sound?: Sound }) => void): Promise<PluginListenerHandle>;
  addListener(event: "level", heard: (e: { level?: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: "ear", heard: (e: { state?: string }) => void): Promise<PluginListenerHandle>;
};
let plugin: AskVoice | null = null;
export const askVoice = (): AskVoice | null => (Capacitor.isNativePlatform() ? (plugin ??= registerPlugin<AskVoice>("AskVoice")) : null);
