"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Phase } from "./rules";
const pace: Record<Phase, number> = {
  LOBBY: 4000,
  OPENING: 1000,
  MISSION_SELECTION: 5000,
  ACTIVE: 6000,
  VERIFICATION: 5000,
  REVEAL: 1500,
  COMPLETED: 30000,
};
type Timed = {
  now: number;
  phase: Phase;
  openingEnds: number | null;
  selectionEnds: number | null;
  ends: number | null;
};
// Follows a game by asking the server every few seconds. The server's answer
// is always the truth, so refreshing or reconnecting picks up where it was.
export function useGame<T extends Timed>(url: string, quick = false) {
  const [state, setState] = useState<T | null>(null);
  const [problem, setProblem] = useState("");
  const [online, setOnline] = useState(true);
  const [offset, setOffset] = useState(0);
  const latest = useRef<T | null>(null);
  const apply = useCallback((next: T) => {
    // Answers can arrive out of order.
    if (latest.current && next.now < latest.current.now) return;
    latest.current = next;
    setOffset(next.now - Date.now());
    setState(next);
    setProblem("");
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    async function poll() {
      clearTimeout(timer);
      if (document.hidden) return;
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
        const body = await r.json();
        if (stopped) return;
        setOnline(r.status < 500);
        if (r.ok) apply(body);
        else if (r.status < 500) setProblem(body.error);
      } catch {
        if (!stopped) setOnline(false);
      }
      if (stopped) return;
      const s = latest.current;
      let wait = s ? pace[s.phase] : 4000;
      if (quick) wait = Math.min(wait, s?.phase === "REVEAL" ? 1000 : 2500);
      // Wake up right on a deadline.
      for (const at of [s?.openingEnds, s?.selectionEnds, s?.ends])
        if (s && at && at > s.now) wait = Math.min(wait, at - s.now + 150);
      clearTimeout(timer);
      timer = setTimeout(poll, wait);
    }
    poll();
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("online", poll);
    };
  }, [url, quick, apply]);
  const act = useCallback(
    async (body: object): Promise<string | undefined> => {
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const result = await r.json();
        if (!r.ok) return result.error;
        apply(result);
      } catch {
        return "That didn't reach the server. Check your connection and try again.";
      }
    },
    [url, apply],
  );
  return { state, problem, online, offset, act };
}
export function useNow(offset: number, every = 1000) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const timer = setInterval(tick, every);
    return () => clearInterval(timer);
  }, [offset, every]);
  return now;
}
export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const two = (n: number) => String(n).padStart(2, "0");
  return h
    ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
    : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
};
export const signed = (n: number) => (n > 0 ? "+" + n : n < 0 ? "−" + -n : "0");
export const calm = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;
// Small made-up sounds, so there are no files to load or license. Only the big
// screen turns them on, from a button press.
let audio: AudioContext | undefined;
export function enableSound(on: boolean) {
  if (!on) {
    audio?.close();
    audio = undefined;
  } else audio ??= new AudioContext();
}
export function play(kind: "deal" | "hit" | "win") {
  if (!audio) return;
  const t = audio.currentTime;
  const tone = (hz: number, at: number, length: number, loud: number) => {
    const o = audio!.createOscillator();
    const g = audio!.createGain();
    o.type = "triangle";
    o.frequency.value = hz;
    g.gain.setValueAtTime(loud, t + at);
    g.gain.exponentialRampToValueAtTime(0.001, t + at + length);
    o.connect(g).connect(audio!.destination);
    o.start(t + at);
    o.stop(t + at + length);
  };
  if (kind === "deal") tone(190, 0, 0.09, 0.2);
  if (kind === "hit") {
    tone(65, 0, 1.2, 0.6);
    tone(98, 0, 0.9, 0.3);
  }
  if (kind === "win")
    [523, 659, 784, 1047].forEach((hz, i) => tone(hz, i * 0.1, 0.7, 0.22));
}
