"use client";
import { CSSProperties, ReactNode, useEffect, useState } from "react";
import { Suit, suitNames, suits } from "../suits";
import { play, useNow } from "./client";
import { Icon, look } from "./kit";
import { Confetti, Counter, Fan, Logo, Pip, PlayingCard } from "./parts";
import { agentName } from "./rules";
import type { Step } from "./score";
const tint = (suit: Suit) =>
  ({ "--team": look[suit].ink, "--face": look[suit].face }) as CSSProperties;
// Cards laid out in a grid that gather into a deck, shuffle and fly away, or do
// the reverse. Elapsed time is an offset, so late screens join in step.
function Field({
  names,
  count,
  mode,
  elapsed = 0,
}: {
  names?: string[] | null;
  count: number;
  mode: "open" | "return";
  elapsed?: number;
}) {
  const [size, setSize] = useState<[number, number] | null>(null);
  const [from] = useState(elapsed);
  useEffect(() => {
    const read = () => setSize([innerWidth, innerHeight]);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  if (!size) return null;
  const [w, h] = size;
  // The column count that allows the largest cards.
  let best = { cols: 1, card: 0 };
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const card = Math.min(
      (w * 0.94) / cols - 10,
      (((h * 0.86) / rows - 10) * 5) / 7,
      200,
    );
    if (card > best.card) best = { cols, card };
  }
  const rows = Math.ceil(count / best.cols);
  return (
    <div
      className={"field " + mode}
      style={{ "--w": best.card + "px" } as CSSProperties}
    >
      {Array.from({ length: count }, (_, i) => {
        const row = Math.floor(i / best.cols);
        const inRow = row === rows - 1 ? count - row * best.cols : best.cols;
        const x = ((i % best.cols) - (inRow - 1) / 2) * (best.card + 10);
        const y = (row - (rows - 1) / 2) * (best.card * 1.4 + 10);
        // Golden-angle spread, so cards leave by every edge.
        const angle = i * 2.4;
        const far = Math.hypot(w, h) * 0.75 + best.card * 2;
        return (
          <div
            key={i}
            className="flyer"
            style={
              {
                "--x": x + "px",
                "--y": y + "px",
                "--ox": Math.cos(angle) * far + "px",
                "--oy": Math.sin(angle) * far + "px",
                "--r": ((i * 37) % 7) - 3 + "deg",
                "--spin": ((i * 83) % 500) - 250 + "deg",
                "--s": i % 3 === 0 ? 2.2 : i % 3 === 1 ? 0.5 : 1,
                "--side": i % 2 ? 1 : -1,
                "--i": i,
                "--from": -from + "ms",
                "--lag": i * Math.min(60, 1300 / count) + "ms",
              } as CSSProperties
            }
          >
            <PlayingCard name={names?.[i] || undefined} down={!names} />
          </div>
        );
      })}
    </div>
  );
}
export function Opening({
  started,
  offset,
  players,
  missionCount,
  names,
}: {
  started: number;
  offset: number;
  players: number;
  missionCount: number;
  names?: string[] | null;
}) {
  const now = useNow(offset, 200);
  const elapsed = now - started;
  const lines = [
    `${players} ${players === 1 ? "player" : "players"}.`,
    "4 secret teams.",
    `${missionCount} possible missions.`,
    "3 chances to expose someone.",
    "Trust no one.",
  ];
  const at = Math.floor((elapsed - 14800) / 850);
  useEffect(() => {
    if (at >= 0) play("hit");
  }, [at >= 5, Math.min(5, at)]);
  return (
    <div className="stage-full opening">
      {elapsed < 15400 && (
        <Field
          mode="open"
          names={names}
          count={names ? names.length : Math.min(12, players)}
          elapsed={elapsed}
        />
      )}
      {at >= 0 && at < 5 && (
        <p className="line" key={at}>
          {lines[at]}
        </p>
      )}
      {at >= 5 && (
        <div className="finale">
          <Fan />
          <h1>
            <Logo />
          </h1>
          <p>Your assignment is ready.</p>
        </div>
      )}
    </div>
  );
}
function Inside({ step }: { step: Extract<Step, { kind: "inside" }> }) {
  return (
    <>
      <h2 className="title">An inside job</h2>
      <Pip suit={step.from.suit} className="shadow" />
      <div className="versus">
        <div className="from-left">
          <PlayingCard {...step.from} turn delay={900} />
          <p className="late" style={{ "--d": "2600ms" } as CSSProperties}>
            <b className="good">+2</b>
          </p>
        </div>
        <p className="late middle" style={{ "--d": "1800ms" } as CSSProperties}>
          <Icon name="gun" />
          <span className="sr">uncovered</span>
        </p>
        <div className="from-right">
          <PlayingCard {...step.to} turn delay={1300} />
          <p className="late" style={{ "--d": "2600ms" } as CSSProperties}>
            {step.first ? (
              <b className="bad">−2</b>
            ) : (
              <span>Already uncovered</span>
            )}
          </p>
        </div>
      </div>
      <p className="late punch" style={{ "--d": "3000ms" } as CSSProperties}>
        They were on the same team.
      </p>
    </>
  );
}
// Smaller cards when lots of guests share a moment.
const crowd = (n: number) => (n > 10 ? " crowd mob" : n > 6 ? " crowd" : "");
const teamCount = (n: number, kind = "") =>
  `${["No", "One", "Two", "Three", "Four"][n]} ${kind}team${n === 1 ? "" : "s"}`;
function body(step: Step): ReactNode {
  switch (step.kind) {
    case "title":
      return step.lines.map((line, i) => (
        <p
          key={line}
          className={"late " + (i ? "sub" : "headline")}
          style={{ "--d": 300 + i * 1500 + "ms" } as CSSProperties}
        >
          {line}
        </p>
      ));
    case "stat":
      return (
        <div className="stat-big">
          <b className="num">
            <Counter to={step.value} />
            {step.suffix}
          </b>
          <p>{step.text}</p>
        </div>
      );
    case "gather":
      return (
        <Field mode="return" names={step.names} count={step.names.length} />
      );
    case "teams": {
      const latest = step.shown.length - 1;
      const most = Math.max(...step.sizes);
      const cols = most < 2 ? 1 : most < 5 ? 2 : most < 10 ? 3 : 4;
      return (
        <>
          <h2 className="title">
            {step.shown.length === step.sizes.length
              ? "Meet your teammates."
              : teamCount(step.sizes.length, "secret ")}
          </h2>
          <div
            className={"squads" + (most > 6 ? " full" : "")}
            style={
              {
                "--rows": most,
                "--cols": cols,
                "--lines": Math.ceil(most / cols),
              } as CSSProperties
            }
          >
            {step.sizes.map((size, i) => {
              const squad = step.shown[i];
              return (
                <section
                  key={i}
                  className={
                    (i === latest ? "now " : "") + (squad ? "known" : "")
                  }
                  style={squad && tint(squad.suit)}
                >
                  <h3>
                    {squad ? (
                      <>
                        <Pip suit={squad.suit} big />
                        <span>{suits[squad.suit].label}</span>
                      </>
                    ) : (
                      "?"
                    )}
                  </h3>
                  <div>
                    {Array.from({ length: size }, (_, n) => {
                      const member = squad?.agents[n];
                      return (
                        <PlayingCard
                          key={n}
                          {...(member || { down: true })}
                          turn={i === latest}
                          // The ace, last in line, takes a moment longer.
                          delay={600 + n * 260 + (n === size - 1 ? 600 : 0)}
                        />
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      );
    }
    case "inside":
      return <Inside step={step} />;
    case "spotlight":
      return (
        <>
          <h2 className="title">{step.title}</h2>
          <p className="sub">{step.line}</p>
          <div className={"hand" + crowd(step.agents.length)}>
            {step.suits?.map((s) => (
              <Pip key={s} suit={s} big className="huge" />
            ))}
            {step.agents.map((a, i) => (
              <PlayingCard key={a.id} {...a} turn delay={700 + i * 200} />
            ))}
          </div>
          <div className="late" style={{ "--d": "1700ms" } as CSSProperties}>
            {(step.facts.length > 6 ? [] : step.facts).map((f) => (
              <p key={f} className="fact">
                {f}
              </p>
            ))}
            {!!step.shots?.length && step.shots.length <= 6 && (
              <ul className="shots">
                {step.shots.map((s) => (
                  <li key={s.by}>
                    <b>{s.by}</b>
                    <Icon name="gun" />
                    <span className="sr"> uncovered </span>
                    <b>
                      {s.hit.map((name, i) => (
                        <span key={i}>
                          {name}
                          {i < s.hit.length - 1 && ","}{" "}
                        </span>
                      ))}
                    </b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      );
    case "award": {
      const { award } = step;
      const one = award.winners.length === 1 && award.winners[0];
      return (
        <>
          <h2 className="title">
            <Icon name="awards" />
            {award.title}
          </h2>
          <p className="sub">{award.line}</p>
          <div
            className={"hand" + (one ? " one" : crowd(award.winners.length))}
          >
            {award.winners.map((w) => (
              <PlayingCard
                key={w.id}
                {...w}
                name={one ? undefined : w.name}
                turn
                delay={2000}
              />
            ))}
          </div>
          <div
            className="late award-facts"
            style={{ "--d": "2900ms" } as CSSProperties}
          >
            {one ? (
              <>
                <h3>{one.name}</h3>
                <p>{agentName(one.rank, one.suit)}</p>
                <p className="brief">
                  <b>{one.mission.title}</b>
                  <span>{one.mission.text}</span>
                </p>
                <p className="fact">{one.fact}</p>
                <p className="points num">{points(one.total)}</p>
              </>
            ) : (
              <>
                <p className="fact">{award.winners[0].fact}</p>
                {award.winners.length <= 6 && (
                  <ul>
                    {award.winners.map((w) => (
                      <li key={w.id}>
                        <b>{w.name}</b> {w.mission.title}{" "}
                        <span className="num">{points(w.total)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          <Confetti
            delay={2200}
            colours={award.winners.map((w) => look[w.suit].ink)}
            shapes={award.winners.map((w) => w.suit)}
          />
        </>
      );
    }
    case "finalists":
      return (
        <>
          <p className="headline late">
            {teamCount((step.teams || suitNames).length)}.
          </p>
          <div className="finalists">
            {(step.teams || suitNames).map((s, i) => (
              <Pip key={s} suit={s} big className={"huge pulse p" + i} />
            ))}
          </div>
          <p
            className="headline late"
            style={{ "--d": "1600ms" } as CSSProperties}
          >
            {step.joint ? "And it's a tie." : "One winner."}
          </p>
        </>
      );
    case "winner":
      return (
        <>
          <h2 className="title">The Royal Flush</h2>
          <div className="champions">
            {step.teams.map((t) => (
              <section key={t.suit} style={tint(t.suit)}>
                <Pip suit={t.suit} big className="champ" />
                <h1>{suits[t.suit].label}</h1>
                <p className="points num">
                  <Counter to={t.average} places={2} delay={900} />
                </p>
                <p className="sub">points per agent</p>
                <dl
                  className="late"
                  style={{ "--d": "2200ms" } as CSSProperties}
                >
                  {[
                    ["Agents", t.size],
                    ["Missions done", t.approved],
                    ["Right guesses", t.correct],
                    ["Wrong guesses", t.wrong],
                    ["Uncovered", t.exposed],
                    ["False claims", t.falseClaims],
                    ["Total points", t.total],
                  ].map(([label, n]) => (
                    <div key={label}>
                      <dd className="num">{String(n).replace("-", "−")}</dd>
                      <dt>{label}</dt>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <Confetti
            big
            delay={900}
            colours={step.teams.map((t) => look[t.suit].ink)}
            shapes={step.teams.map((t) => t.suit)}
          />
        </>
      );
    case "winners":
      return (
        <>
          <h2 className="title">Well played, agents.</h2>
          <div
            className={"hand many" + (step.agents.length > 7 ? " full" : "")}
          >
            {step.agents.map((a, i) => (
              <div key={a.id}>
                <PlayingCard {...a} turn delay={300 + i * 130} />
                <p className="num">{points(a.total)}</p>
                <small>
                  {a.outcome === "approved" ? "Mission done" : "Mission missed"}
                </small>
              </div>
            ))}
          </div>
          <Confetti
            delay={1200}
            colours={step.agents.map((a) => look[a.suit].ink)}
            shapes={step.agents.map((a) => a.suit)}
          />
        </>
      );
  }
}
export const points = (n: number) =>
  `${String(n).replace("-", "−")} ${Math.abs(n) === 1 ? "point" : "points"}`;
// One moment of the reveal. Every device shows the same thing, sized to fit.
export default function Stage({
  step,
  version,
}: {
  step: Step;
  version: number;
}) {
  useEffect(() => {
    play(step.kind === "title" || step.kind === "stat" ? "hit" : "deal");
    if (!["award", "winner", "winners"].includes(step.kind)) return;
    const timer = setTimeout(
      () => play("win"),
      step.kind === "award" ? 2200 : 900,
    );
    return () => clearTimeout(timer);
  }, [version]);
  return (
    <div
      className={"stage-full reveal " + step.kind}
      key={version}
      data-step={version}
      aria-live="polite"
    >
      <div className="moment">{body(step)}</div>
    </div>
  );
}
