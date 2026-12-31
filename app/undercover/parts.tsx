"use client";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { Suit, suits } from "../suits";
import Film from "./Film";
import { calm, clock, useNow } from "./client";
import { art, Icon, look, star } from "./kit";
import { agentName, Message, ranks } from "./rules";
export function Pip({
  suit,
  className,
  big,
}: {
  suit: Suit;
  className?: string;
  // The hand-drawn version from the aces.
  big?: boolean;
}) {
  const { ink, path } = look[suit];
  if (big)
    return (
      <img
        src={art("pip-" + suit)}
        className={"pip " + (className || "")}
        alt={suits[suit].label}
      />
    );
  return (
    <svg
      viewBox="-34 -34 68 68"
      className={"pip " + (className || "")}
      role="img"
      aria-label={suits[suit].label}
    >
      <path d={path} fill={ink} />
    </svg>
  );
}
// The four aces. They stand for the game, so they give no team away.
export function Fan() {
  return (
    <div className="fan" aria-hidden="true">
      {["hearts", "spades", "diamonds", "clubs"].map((suit) => (
        <img key={suit} src={art(suit + "-A")} alt="" draggable={false} />
      ))}
    </div>
  );
}
// Fetches the pictures early, so no card turns over blank.
export function useArt() {
  useEffect(() => {
    const faces = Object.keys(suits).flatMap((s) =>
      ranks.map((rank) => `${s}-${rank}`),
    );
    const pips = Object.keys(suits).map((s) => "pip-" + s);
    for (const name of ["back", "name", ...pips, ...faces])
      new Image().src = art(name);
  }, []);
}
export function Logo() {
  return <span className="logo">Undercover</span>;
}
// Shrinks a name until its longest word fits on one line of the card.
const fit = (name: string) =>
  Math.min(
    name.length > 22 ? 0.62 : 1,
    7 / Math.max(...name.split(/[\s-]+/).map((word) => word.length), 1),
  );
export function PlayingCard({
  suit,
  rank,
  name,
  down,
  turn,
  delay = 0,
  className = "",
}: {
  suit?: Suit;
  rank?: string;
  name?: string;
  down?: boolean;
  // Plays the flip from back to front once, after the delay in ms.
  turn?: boolean;
  delay?: number;
  className?: string;
}) {
  const label = name && (
    <b
      className={"pc-name" + (suit ? "" : " alone")}
      style={{ "--fit": fit(name) } as CSSProperties}
    >
      {name}
      {suit && rank && <span className="sr">, {agentName(rank, suit)}</span>}
    </b>
  );
  return (
    <div
      className={`pc ${down ? "down" : ""} ${turn ? "turn" : ""} ${className}`}
      style={{ "--d": delay + "ms" } as CSSProperties}
    >
      <div className="pc-in">
        <div
          className="pc-front"
          aria-hidden={down}
          style={
            down
              ? undefined
              : {
                  backgroundImage: `url("${art(suit ? `${suit}-${rank}` : "name")}")`,
                }
          }
        >
          {!down && !suit && label}
        </div>
        <div className="pc-back" />
      </div>
      {!down && suit && label}
    </div>
  );
}
const flavour = [
  "Everyone has something to hide.",
  "Pay attention.",
  "The room is watching.",
];
export function Ticker({ list, rows = 1 }: { list: Message[]; rows?: number }) {
  const [at, setAt] = useState(0);
  const newest = list[0]?.id;
  useEffect(() => {
    setAt(0);
    const timer = setInterval(() => setAt((n) => n + 1), 5500);
    return () => clearInterval(timer);
  }, [newest]);
  // Small screens take turns through the latest few messages.
  const shown = !list.length
    ? [
        {
          id: "f" + (at % flavour.length),
          kind: "flavour",
          text: flavour[at % flavour.length],
          suit: undefined,
        },
      ]
    : rows > 1
      ? list.slice(0, rows)
      : [list[at % Math.min(4, list.length)]];
  return (
    <div className="ticker" aria-label="Live activity">
      <span className={"live" + (list.length ? "" : " idle")}>
        {list.length ? "Live" : "Quiet"}
      </span>
      <ul>
        {shown.map((m) => (
          <li key={m.id + (rows > 1 ? "" : "-" + at)} className={m.kind}>
            {m.kind === "host" && <b>Host</b>}
            {m.suit && <Pip suit={m.suit as Suit} big />}
            <span>{m.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
export function Countdown({ to, offset }: { to: number; offset: number }) {
  const now = useNow(offset);
  return <time className="num">{clock(to - now)}</time>;
}
export function Counter({
  to,
  places = 0,
  delay = 0,
}: {
  to: number;
  places?: number;
  delay?: number;
}) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (calm()) return setValue(to);
    let frame = 0;
    const from = performance.now() + delay;
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - from) / 1100));
      setValue(to * (1 - (1 - p) ** 3));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to, delay]);
  return <>{value.toFixed(places).replace("-", "−")}</>;
}
export function Confetti({
  colours,
  shapes,
  delay = 0,
  big,
}: {
  colours: string[];
  shapes: Suit[];
  delay?: number;
  big?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const looks = colours.join() + "|" + shapes.join();
  useEffect(() => {
    if (calm()) return;
    const [inkList, shapeList] = looks.split("|");
    const inksIn = [...inkList.split(","), "#d5a44c", "#ca3525"];
    const paths = shapeList
      .split(",")
      .map((s) => look[s as Suit].path)
      .concat(star)
      .map((path) => new Path2D(path));
    let frame = 0;
    const el = canvas.current!;
    const start = () => {
      const g = el.getContext("2d")!;
      const ratio = Math.min(2, devicePixelRatio);
      const [w, h] = [innerWidth, innerHeight];
      el.width = w * ratio;
      el.height = h * ratio;
      el.dataset.fired = "yes";
      const life = big ? 4500 : 2400;
      const bits = Array.from({ length: big ? 260 : 120 }, (_, i) => {
        const left = i % 2 === 0;
        const power = Math.sqrt(h) * (0.9 + Math.random() * 0.95);
        const angle = (Math.PI / 180) * (50 + Math.random() * 38);
        return {
          x: left ? 0 : w,
          y: h,
          vx: Math.cos(angle) * power * (left ? 1 : -1) * Math.max(0.7, w / h),
          vy: -Math.sin(angle) * power * 1.35,
          spin: Math.random() * 6,
          rate: (Math.random() - 0.5) * 0.35,
          size: 6 + Math.random() * 8 + w / 300,
          colour: inksIn[i % inksIn.length],
          kind: i % 3,
          wait: Math.random() * (big ? 1100 : 250),
        };
      });
      const begin = performance.now();
      let last = begin;
      const draw = (now: number) => {
        const age = now - begin;
        const dt = Math.min(3, (now - last) / 16.7);
        last = now;
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        g.clearRect(0, 0, w, h);
        if (age > life) return;
        g.globalAlpha = Math.min(1, (life - age) / 600);
        for (const b of bits) {
          if (age < b.wait) continue;
          b.vy += (h / 1000) * 0.75 * dt;
          b.vx *= 0.985 ** dt;
          b.vy *= 0.985 ** dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.spin += b.rate * dt;
          g.save();
          g.translate(b.x, b.y);
          g.rotate(b.spin);
          g.fillStyle = b.colour;
          if (b.kind === 0) {
            g.scale(b.size / 36, b.size / 36);
            g.fill(paths[Math.floor(b.size) % paths.length]);
          } else {
            g.scale(1, Math.cos(b.spin * 2));
            const thin = b.kind === 1 ? 0.35 : 0.8;
            g.fillRect(
              -b.size / 2,
              (-b.size * thin) / 2,
              b.size,
              b.size * thin,
            );
          }
          g.restore();
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    };
    const timer = setTimeout(start, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [looks, delay, big]);
  return <canvas ref={canvas} className="confetti" aria-hidden="true" />;
}
export function Watch() {
  const [film, showFilm] = useState(false);
  return (
    <>
      <button className="share watch" onClick={() => showFilm(true)}>
        <Icon name="play" size={28} />
        Watch how to play (3 min)
      </button>
      {film && <Film close={() => showFilm(false)} />}
    </>
  );
}
export function Rules() {
  return (
    <div className="rules">
      <p className="tag">Trust no one. Not even your teammates.</p>
      <Watch />
      <h3>
        <Icon name="conceal" size={40} />
        Your identity
      </h3>
      <ul>
        <li>You belong to one of four secret teams.</li>
        <li>You don't know who your teammates are.</li>
        <li>Keep your suit and your mission secret.</li>
      </ul>
      <h3>
        <Icon name="mission" size={40} />
        Your mission
      </h3>
      <ul>
        <li>You have 10 minutes to accept it.</li>
        <li>You can ask for a second one, once, and pick between the two.</li>
        <li>Arrived late? You can still join, and get your own 10 minutes.</li>
        <li>Keep proof or a witness ready for the host.</li>
      </ul>
      <h3>
        <Icon name="investigate" size={40} />
        Your investigation
      </h3>
      <ul>
        <li>You have three guesses. Name a guest and their mission.</li>
        <li>You can't accuse the same person twice.</li>
        <li>Guesses are final, and you find out at the reveal.</li>
      </ul>
      <h3>
        <Icon name="chip" size={40} />
        Scoring
      </h3>
      <table>
        <tbody>
          {[
            ["Complete your mission", "+3"],
            ["Correct guess", "+2"],
            ["Wrong guess", "−2"],
            ["Get uncovered", "−2"],
            ["False completion claim", "−1"],
          ].map(([what, points]) => (
            <tr key={what}>
              <td>{what}</td>
              <td className="num">{points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        You only lose points for being uncovered once, however many people work
        you out.
      </p>
      <h3>
        <Icon name="verified" size={40} />
        Fair play
      </h3>
      <ul>
        <li>Don't share your screen, suit, mission or guesses.</li>
        <li>Respect everyone's boundaries.</li>
        <li>Being in a photo or video is always optional.</li>
        <li>Nobody gets eliminated.</li>
      </ul>
      <h3>
        <Icon name="awards" size={40} />
        Winning
      </h3>
      <p>The team with the highest average score wins.</p>
    </div>
  );
}
