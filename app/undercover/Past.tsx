"use client";
import { ReactNode, useEffect, useState } from "react";
import { shortTitle } from "../event";
import { suits } from "../suits";
import type { PastGame, PastState } from "./game";
import { Icon } from "./kit";
import { PlayingCard, Rules } from "./parts";
import { Sheet, Top } from "./Play";
import Results from "./Results";
import "./undercover.css";
const when = (at: number) =>
  new Date(at).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
// Games the host has reset since, each with its own results page.
export function PastGames({
  party,
  title,
  games,
  extra,
}: {
  party: string;
  title: string;
  games: PastGame[];
  extra?: (game: PastGame, name: string) => ReactNode;
}) {
  if (!games.length) return null;
  return (
    <section className="past">
      <h2>Previous games</h2>
      <ul className="list">
        {games.map((g) => (
          <li key={g.id}>
            <Icon name="awards" size={40} />
            <div>
              <b>{shortTitle(title)}</b>
              <span>{when(g.at)}</span>
              <span>
                {g.winners.map((s) => suits[s].label).join(" and ")} won.{" "}
                {g.players} {g.players === 1 ? "agent" : "agents"}.
              </span>
              <a
                className="link"
                href={`/invite/${party}/games?results=${g.id}`}
                aria-label={"See results from " + when(g.at)}
              >
                See results
              </a>
            </div>
            {extra?.(g, when(g.at))}
          </li>
        ))}
      </ul>
    </section>
  );
}
export default function Past({
  party,
  title,
  game,
}: {
  party: string;
  title: string;
  game: string;
}) {
  const [state, setState] = useState<PastState>();
  const [problem, setProblem] = useState("");
  const [rules, showRules] = useState(false);
  useEffect(() => {
    fetch(
      `/api/rsvp/undercover?event=${party}&past=${encodeURIComponent(game)}`,
    )
      .then(async (r) => {
        const body = await r.json();
        if (r.ok) setState(body);
        else setProblem(body.error);
      })
      .catch(() =>
        setProblem("Couldn't load the results. Check your connection."),
      );
  }, [party, game]);
  return (
    <div className="uc">
      <Top
        back={`/invite/${party}/games`}
        label="Back to the game"
        games={party}
        rules={() => showRules(true)}
      />
      <main className="uc-main">
        <div className="script">{shortTitle(title)}</div>
        {state && <p className="muted played">{when(state.at)}</p>}
        {state ? (
          <Results results={state.results} me={state.me} />
        ) : (
          <div className="middle-page">
            <PlayingCard down className="tilt" />
            <p role={problem ? "alert" : undefined}>
              {problem || "Opening the case file…"}
            </p>
          </div>
        )}
      </main>
      {rules && (
        <Sheet title="How to play" close={() => showRules(false)}>
          <Rules />
        </Sheet>
      )}
    </div>
  );
}
