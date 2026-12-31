"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./kit";
// Change the version whenever the video files change.
const VERSION = 1;
const STORE = "how-to-play";
// The copy on this device, if it has one.
async function saved(src: string) {
  try {
    const found = await (await caches.open(STORE)).match(src);
    return found && URL.createObjectURL(await found.blob());
  } catch {}
}
// Keeps the video once it has all arrived, so watching again uses no data.
async function save(src: string) {
  try {
    const store = await caches.open(STORE);
    if (await store.match(src)) return;
    // The browser usually still has what it just played.
    const file = await fetch(src, { cache: "force-cache" });
    if (file.status !== 200) return;
    await store.put(src, file);
    for (const old of await store.keys())
      if (!old.url.endsWith(`?v=${VERSION}`)) await store.delete(old);
  } catch {}
}
// The how-to-play video over everything else. The big one is for a TV.
export default function Film({
  big,
  close,
}: {
  big?: boolean;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [failed, fail] = useState(false);
  const online = `/undercover/how-to-play-${big ? 1080 : 720}.mp4?v=${VERSION}`;
  const [src, setSrc] = useState<string>();
  const saving = useRef(false);
  useEffect(() => {
    dialog.current?.showModal();
    let copy: string | undefined;
    let closed = false;
    saved(online).then((found) => {
      copy = found;
      if (!closed) setSrc(found || online);
      else if (found) URL.revokeObjectURL(found);
    });
    return () => {
      closed = true;
      if (copy) URL.revokeObjectURL(copy);
    };
  }, [online]);
  useEffect(() => {
    // If the browser won't start it by itself, the play button is right there.
    if (src) video.current?.play().catch(() => {});
  }, [src]);
  function arrived() {
    const v = video.current!;
    const all =
      v.buffered.length === 1 && v.buffered.end(0) >= v.duration - 0.5;
    if (!all || src !== online || saving.current) return;
    saving.current = true;
    save(online);
  }
  return (
    <dialog
      ref={dialog}
      className="film"
      aria-label="How to play video"
      onClose={close}
    >
      <video
        ref={video}
        src={src}
        poster="/undercover/how-to-play.webp"
        controls
        autoFocus
        playsInline
        onProgress={arrived}
        onEnded={() => {
          arrived();
          close();
        }}
        onError={() => fail(true)}
      />
      {failed && (
        <p role="alert">The video didn't load. Check your connection.</p>
      )}
      <button className="round close" aria-label="Close video" onClick={close}>
        <Icon name="close" size={28} />
      </button>
    </dialog>
  );
}
