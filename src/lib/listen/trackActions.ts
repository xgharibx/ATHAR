/**
 * What can be done with a track, shared by its ⋯ in the apps (the phone's own
 * action sheet, here) and on the web (the shared sheet, TrackActions.tsx).
 */
import toast from "react-hot-toast";
import type { ListenTrack } from "@/lib/listen/catalog";
import { enqueue, playNext } from "@/lib/listen/player";
import { useListenStore } from "@/lib/listen/store";
import { canDownloadListening, downloadTracks, removeDownloadedTracks } from "@/lib/listen/downloads";
import { nativeChoose } from "@/lib/nativeUI";
import { askText } from "@/lib/appDialogs";

/** Starts saving a track for offline listening, with its notices. */
export function startDownload(track: ListenTrack) {
  void downloadTracks([track], { title: track.title }).then((r) => {
    if (r && r.saved >= r.total) toast.success(`حُفظت «${track.title}» للاستماع دون إنترنت`, { duration: 2200 });
    else if (r) toast.error("تعذّر التنزيل، أعد المحاولة عند توفر الاتصال");
  });
}

/**
 * In the iPhone and Android apps, a track's ⋯ is the phone's own action sheet
 * (then, for «إضافة إلى قائمة», a second one with the lists and «قائمة جديدة»,
 * which asks for a name with the phone's own alert). Resolves to false outside
 * the app, where the caller opens <TrackActions /> instead.
 */
export async function chooseTrackAction(track: ListenTrack, navigate: (to: string) => void): Promise<boolean> {
  const store = useListenStore.getState();
  const favorite = Boolean(store.favorites[track.id]);
  const downloaded = Boolean(store.downloads[track.id]);
  const notify = (message: string) => toast.success(message, { duration: 1600 });
  const actions: Array<{ label: string; destructive?: boolean; run: () => void | Promise<void> }> = [
    { label: "تشغيل بعد الحالي", run: () => { playNext(track); notify("سيُتلى بعد الحالي"); } },
    { label: "إضافة إلى قائمة التشغيل", run: () => { enqueue(track); notify("أُضيف إلى قائمة التشغيل"); } },
    { label: favorite ? "إزالة من المفضّلة" : "إضافة إلى المفضّلة", run: () => { store.toggleFavorite(track); notify(favorite ? "أُزيل من المفضّلة" : "أُضيف إلى المفضّلة"); } },
    { label: "إضافة إلى قائمة من قوائمك…", run: () => pickList(track) },
  ];
  if (canDownloadListening()) {
    actions.push(downloaded
      ? { label: "حذف التنزيل من الهاتف", destructive: true, run: () => { void removeDownloadedTracks([track]); notify("حُذف التنزيل"); } }
      : { label: "تنزيل للاستماع دون إنترنت", run: () => { notify("بدأ التنزيل — يكمل في الخلفية"); startDownload(track); } });
  }
  if (track.surah) actions.push({ label: "قراءتها في المصحف", run: () => navigate(`/quran/read/${track.surah}`) });
  const index = await nativeChoose({ title: `${track.title} · ${track.artist}`, actions });
  if (index === undefined) return false;
  if (index !== null) await actions[index]?.run();
  return true;
}

async function pickList(track: ListenTrack) {
  const { playlists, addToPlaylist, createPlaylist } = useListenStore.getState();
  const index = await nativeChoose({ title: "إضافة إلى قائمة", actions: [...playlists.map((p) => ({ label: p.name })), { label: "قائمة جديدة…" }] });
  if (index === null || index === undefined) return;
  const list = playlists[index];
  if (list) {
    addToPlaylist(list.id, track);
    toast.success(`أُضيف إلى «${list.name}»`, { duration: 1600 });
    return;
  }
  const name = (await askText({ title: "اسم القائمة الجديدة", placeholder: "مثل: سور الصباح", confirmLabel: "إنشاء" }))?.trim();
  if (!name) return;
  createPlaylist(name, [track]);
  toast.success(`أُنشئت «${name}»`, { duration: 1600 });
}
