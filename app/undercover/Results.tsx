"use client";
import { useState } from "react";
import { isSuit, Suit, suitNames, suits } from "../suits";
import { signed } from "./client";
import type { GuestState } from "./game";
import { Pip, PlayingCard } from "./parts";
import { agentName, Outcome } from "./rules";
import { points } from "./Stage";
type Data = NonNullable<GuestState["results"]>;
const outcomes: Record<Outcome, string> = {
  approved: "Completed",
  false: "False claim",
  incomplete: "Not completed",
  "": "Not completed",
};
const percent = (a: number, b: number) =>
  (b ? Math.round((a / b) * 100) : 0) + "%";
export default function Results({
  results,
  me,
}: {
  results: Data;
  me?: number;
}) {
  const { players, teams, guesses, awards } = results;
  const [team, setTeam] = useState<Suit | "">("");
  const mine = players.find((p) => p.id === me);
  const by = new Map(players.map((p) => [p.id, p]));
  const missions = new Map(players.map((p) => [p.mission.id, p.mission.title]));
  const won = awards.filter((a) => a.winners.some((w) => w.id === me));
  // Watchers start with everyone's accusations instead of their own.
  const [who, setWho] = useState(mine?.id || players[0].id);
  const guessed = (id: number, title?: string) =>
    title || missions.get(id) || "A spare mission";
  const person = by.get(who)!;
  return (
    <div className="results">
      <h1>{mine ? "Your night as an agent" : "Final results"}</h1>
      {mine && (
        <section className="mine">
          <PlayingCard {...mine} name={undefined} />
          <p className="kicker">{agentName(mine.rank, mine.suit)}</p>
          <p>
            Ranked {mine.place} of {players.length}. Team{" "}
            {suits[mine.suit].label} came{" "}
            {
              ["first", "second", "third", "fourth"][
                teams.find((t) => t.suit === mine.suit)!.place - 1
              ]
            }
            .
          </p>
          <table>
            <tbody>
              <tr>
                <td>
                  {mine.mission.title}
                  <small>{outcomes[mine.outcome]}</small>
                </td>
                <td className="num">{signed(mine.missionScore)}</td>
              </tr>
              <tr>
                <td>Correct guesses: {mine.correct}</td>
                <td className="num">{signed(mine.correct * 2)}</td>
              </tr>
              <tr>
                <td>Wrong guesses: {mine.wrong}</td>
                <td className="num">{signed(mine.wrong * -2)}</td>
              </tr>
              <tr>
                <td>{mine.hits ? "Uncovered" : "Never uncovered"}</td>
                <td className="num">{signed(mine.penalty)}</td>
              </tr>
              <tr className="total">
                <td>Final score</td>
                <td className="num">{signed(mine.total)}</td>
              </tr>
            </tbody>
          </table>
          {won.map((a) => (
            <p key={a.key} className="chip good">
              {a.title}
            </p>
          ))}
        </section>
      )}
      <h2>Teams</h2>
      {teams.map((t) => (
        <details key={t.suit} className="team-row">
          <summary>
            <span className="num">{t.place}</span>
            <Pip suit={t.suit} />
            <b>{suits[t.suit].label}</b>
            <span className="num">
              {t.average.toFixed(2).replace("-", "−")}
            </span>
          </summary>
          <p>
            {points(t.total)} from {t.size} agents. Missions completed:{" "}
            {percent(t.approved, t.size)}. Guesses right:{" "}
            {percent(t.correct, t.correct + t.wrong)}.
          </p>
          <ul>
            {players
              .filter((p) => p.suit === t.suit)
              .map((p) => (
                <li key={p.id}>
                  <b>{p.name}</b> <span className="num">{signed(p.total)}</span>
                </li>
              ))}
          </ul>
        </details>
      ))}
      <h2>Awards</h2>
      <div className="gallery">
        {awards.map((a) => (
          <div key={a.key}>
            <PlayingCard {...a.winners[0]} name={undefined} />
            <h3>{a.title}</h3>
            <b>{a.winners.map((w) => w.name).join(", ")}</b>
          </div>
        ))}
      </div>
      <h2>Everyone</h2>
      <label className="pick">
        Team
        <select
          value={team}
          onChange={(e) =>
            setTeam(isSuit(e.target.value) ? e.target.value : "")
          }
        >
          <option value="">All teams</option>
          {suitNames.map((s) => (
            <option key={s} value={s}>
              {suits[s].label}
            </option>
          ))}
        </select>
      </label>
      <ul className="list people">
        {players
          .filter((p) => !team || p.suit === team)
          .map((p) => (
            <li key={p.id} className={p.id === me ? "on" : ""}>
              <span className="num place">{p.place}</span>
              <div>
                <b>
                  {p.name} <Pip suit={p.suit} />
                  {p.rank}
                </b>
                <span>
                  {p.mission.title}: {outcomes[p.outcome].toLowerCase()}
                </span>
                <span className="num">
                  Mission {signed(p.missionScore)}, guesses{" "}
                  {signed(p.guessScore)}, uncovered {signed(p.penalty)}
                </span>
                <span>
                  Accused {p.hits + p.misses}{" "}
                  {p.hits + p.misses === 1 ? "time" : "times"}, {p.hits} correct
                </span>
              </div>
              <b className="num score">{signed(p.total)}</b>
            </li>
          ))}
      </ul>
      <h2>Who accused whom</h2>
      <label className="pick">
        Player
        <select
          className="named"
          value={who}
          onChange={(e) => setWho(Number(e.target.value))}
        >
          {[...players]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
      </label>
      {[
        {
          title: (
            <>
              <b>{person.name}</b> accused
            </>
          ),
          rows: guesses.filter((g) => g.accuser === who),
          other: "target" as const,
        },
        {
          title: (
            <>
              Accused <b>{person.name}</b>
            </>
          ),
          rows: guesses.filter((g) => g.target === who),
          other: "accuser" as const,
        },
      ].map(({ title, rows, other }) => (
        <div key={other}>
          <h3>{title}</h3>
          {!rows.length && <p className="muted">Nobody.</p>}
          <ul className="list">
            {rows.map((g) => (
              <li key={g.id}>
                <div>
                  <b>{by.get(g[other])!.name}</b>
                  <span>
                    Guessed {guessed(g.mission, g.title)}
                    {!g.right && `. It was ${by.get(g.target)!.mission.title}`}
                  </span>
                  {g.friendly && <em>Same team</em>}
                </div>
                <span className={"chip " + (g.right ? "good" : "bad")}>
                  {g.right ? "Correct +2" : "Wrong −2"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
