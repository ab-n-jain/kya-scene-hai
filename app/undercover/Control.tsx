"use client";
import { ReactNode, useEffect, useState } from "react";
import {
  Maximize,
  MonitorPlay,
  Pencil,
  RotateCcw,
  Send,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { shortTitle } from "../event";
import { isSuit, suitNames, suits } from "../suits";
import { enableSound, useGame } from "./client";
import type { HostState } from "./game";
import { Icon, look } from "./kit";
import {
  Countdown,
  Fan,
  Logo,
  Pip,
  PlayingCard,
  Rules,
  Ticker,
  useArt,
} from "./parts";
import Film from "./Film";
import { PastGames } from "./Past";
import { Sheet, Top } from "./Play";
import Stage, { Opening } from "./Stage";
import { agentName, Outcome, Phase } from "./rules";
import "./undercover.css";
type Person = HostState["people"][number];
const phases: Record<Phase, string> = {
  LOBBY: "Lobby is open",
  OPENING: "Opening sequence",
  MISSION_SELECTION: "Guests are choosing missions",
  ACTIVE: "Game in progress",
  VERIFICATION: "Checking claims",
  REVEAL: "Grand reveal",
  COMPLETED: "Game finished",
};
const words: Partial<Record<Phase, string>> = {
  LOBBY: "Agents are checking in",
  MISSION_SELECTION: "Missions are being accepted",
  ACTIVE: "The game is on",
  VERIFICATION: "The investigation is over",
  COMPLETED: "Case closed",
};
// Party view between the big moments. Everything here is safe for guests.
function Board({ state, offset }: { state: HostState; offset: number }) {
  const { phase } = state;
  return (
    <main className="board">
      <div>
        <div className="script">{shortTitle(state.title)}</div>
        <h1>
          <Logo />
        </h1>
        <p className="sub">{words[phase]}</p>
      </div>
      {state.teams ? (
        <ol className="podium">
          {state.teams.map((t) => (
            <li key={t.suit}>
              <span className="num">{t.place}</span>
              <Pip suit={t.suit} />
              <b>{suits[t.suit].label}</b>
              <span className="num">
                {t.average.toFixed(2).replace("-", "−")}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <>
          <Fan />
          <div className="figures">
            <div>
              <b className="num">{state.players}</b>
              {state.players === 1 ? "agent" : "agents"}
              {phase === "LOBBY" && " ready"}
            </div>
            {phase !== "LOBBY" && (
              <>
                <div>
                  <b className="num">{state.counts.claims}</b>
                  claims
                </div>
                <div>
                  <b className="num">{state.counts.accusations}</b>
                  accusations
                </div>
              </>
            )}
            {phase === "MISSION_SELECTION" && (
              <div>
                <b>
                  <Countdown to={state.selectionEnds} offset={offset} />
                </b>
                to choose
              </div>
            )}
            {phase === "ACTIVE" && state.ends && (
              <div>
                <b>
                  <Countdown to={state.ends} offset={offset} />
                </b>
                left
              </div>
            )}
          </div>
          <Ticker list={state.ticker} rows={3} />
        </>
      )}
    </main>
  );
}
const agents = (n: number) => `${n} ${n === 1 ? "agent" : "agents"}`;
// Which view this device was left in.
const SAVED = "undercover-view";
const time = (at: number) =>
  new Date(at).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
const WhatsApp = () => (
  <svg
    viewBox="0 0 24 24"
    width={21}
    height={21}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
    <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
  </svg>
);
type Confirm = { title: string; text: string; yes: string; body?: object };
export default function Control({ party }: { party: string }) {
  const { state, problem, online, offset, act } = useGame<HostState>(
    `/api/rsvp/undercover?event=${party}&host`,
    true,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [asking, ask] = useState<Confirm>();
  const [rules, showRules] = useState(false);
  const [film, showFilm] = useState(false);
  const [renaming, rename] = useState<Person>();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState("waiting");
  const [search, find] = useState("");
  const [minutes, setMinutes] = useState("60");
  // Party view comes first, so logging in on a TV never flashes a secret.
  const [partyView, setParty] = useState(true);
  const [sound, setSound] = useState(false);
  const [canFill, setCanFill] = useState(false);
  useArt();
  useEffect(() => {
    try {
      setParty(localStorage.getItem(SAVED) !== "controls");
    } catch {}
    setCanFill(Boolean(document.fullscreenEnabled));
    // Keeps the screen from dimming mid-party.
    const stay = () => {
      if (!document.hidden)
        navigator.wakeLock?.request("screen").catch(() => {});
    };
    stay();
    document.addEventListener("visibilitychange", stay);
    return () => document.removeEventListener("visibilitychange", stay);
  }, []);
  function view(next: "party" | "controls") {
    setParty(next === "party");
    try {
      localStorage.setItem(SAVED, next);
    } catch {}
    scrollTo(0, 0);
  }
  const reveal = state?.reveal;
  const move = (to: string) =>
    run({ action: "reveal", move: to, version: reveal!.version });
  // Arrow keys, for laptops, clickers and TV remotes.
  useEffect(() => {
    if (!reveal || busy) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (["ArrowRight", "PageDown"].includes(e.key)) move("next");
      if (["ArrowLeft", "PageUp"].includes(e.key)) move("back");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [reveal?.version, busy]);
  async function run(body: object) {
    setBusy(true);
    setError("");
    setNote("");
    const failed = await act(body);
    setError(failed || "");
    setBusy(false);
    return !failed;
  }
  if (!state)
    return (
      <div className="uc">
        <main className="middle-page">
          <PlayingCard down className="tilt" />
          <p>{problem || (online ? "Loading…" : "Reconnecting…")}</p>
          {problem && (
            <a className="primary" href="/host">
              Go to my scenes
            </a>
          )}
        </main>
      </div>
    );
  const off = busy || !online;
  const { phase, people } = state;
  const lobby = phase === "LOBBY";
  const live = phase === "MISSION_SELECTION" || phase === "ACTIVE";
  const players = people.filter((p) => p.playing);
  const waiting = players.filter((p) => p.claimed && !p.outcome);
  const starting: Confirm = {
    title: "Ready to go undercover?",
    text: `${agents(players.length)} will get ${players.length === 1 ? "a secret mission" : "secret missions"}. Anyone who comes later can still join.`,
    yes: "Start game",
    body: { action: "start" },
  };
  const revealing: Confirm = {
    title: "Begin the grand reveal?",
    text: "This locks the scores. You can't change any claims after this.",
    yes: "Begin reveal",
    body: { action: "finalise" },
  };
  const matches = (p: Person) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase());
  const claims = players
    .filter(matches)
    .filter((p) =>
      filter === "all"
        ? true
        : filter === "none"
          ? !p.claimed
          : filter === "waiting"
            ? p.claimed && !p.outcome
            : p.outcome === filter,
    )
    .sort((a, b) => (a.claimed || Infinity) - (b.claimed || Infinity));
  const decide = (p: Person, outcome: Outcome) =>
    run({ action: "verify", player: p.id, outcome });
  let main: ReactNode = null;
  if (lobby)
    main = (
      <>
        <button
          className="primary"
          disabled={off || state.problems.length > 0}
          onClick={() => ask(starting)}
        >
          Start game
        </button>
      </>
    );
  if (live)
    main = (
      <>
        {phase === "MISSION_SELECTION" && (
          <p>
            Guessing opens in{" "}
            <b>
              <Countdown to={state.selectionEnds} offset={offset} />
            </b>
          </p>
        )}
        <div className="row-form">
          <label>
            {state.ends ? (
              <>
                Ends in{" "}
                <b>
                  <Countdown to={state.ends} offset={offset} />
                </b>
              </>
            ) : (
              "No end time. End it yourself, or in minutes:"
            )}
            <input
              type="number"
              min={1}
              max={600}
              aria-label="Minutes from now"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
          <button
            className="share"
            disabled={off}
            onClick={() =>
              run({ action: "end-time", minutes: Number(minutes) })
            }
          >
            {state.ends ? "Change" : "Set timer"}
          </button>
          {state.ends && (
            <button
              className="share"
              disabled={off}
              onClick={() => run({ action: "end-time", minutes: null })}
            >
              Remove
            </button>
          )}
        </div>
        <button
          className="share"
          disabled={off}
          onClick={() =>
            ask({
              title: "End gameplay?",
              text: "Players won't be able to submit missions or guesses. You can still check claims before the reveal.",
              yes: "End gameplay",
              body: { action: "close" },
            })
          }
        >
          End gameplay
        </button>
      </>
    );
  if (phase === "VERIFICATION")
    main = (
      <>
        <p>
          {waiting.length
            ? `Check ${waiting.length} more ${waiting.length === 1 ? "claim" : "claims"} below, then start the reveal.`
            : "Every claim is checked. Start the reveal when everyone is watching."}
        </p>
        <button
          className="primary"
          disabled={off || waiting.length > 0}
          onClick={() => ask(revealing)}
        >
          Begin grand reveal
        </button>
      </>
    );
  if (phase === "COMPLETED")
    main = (
      <a className="primary" href={`/invite/${party}/games`}>
        See the results
      </a>
    );
  const sheets = (
    <>
      {film && <Film big close={() => showFilm(false)} />}
      {rules && (
        <Sheet title="How to play" close={() => showRules(false)}>
          <Rules />
        </Sheet>
      )}
      {asking && (
        <Sheet title={asking.title} close={() => ask(undefined)}>
          <p>{asking.text}</p>
          <button
            className="primary"
            disabled={off}
            onClick={async () => {
              if (asking.body) await run(asking.body);
              else view("controls");
              ask(undefined);
            }}
          >
            {asking.yes}
          </button>
          <button className="share" onClick={() => ask(undefined)}>
            Go back
          </button>
        </Sheet>
      )}
      {renaming && (
        <Sheet title="Change name" close={() => rename(undefined)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const name = new FormData(e.currentTarget).get("name");
              if (await run({ action: "rename", guest: renaming.guest, name }))
                rename(undefined);
            }}
          >
            <label className="pick">
              Real name
              <input
                name="name"
                required
                maxLength={60}
                defaultValue={renaming.name}
              />
            </label>
            <p className="muted">
              It also changes on your guest list and on their RSVP.
            </p>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button className="primary" disabled={off}>
              Save name
            </button>
          </form>
        </Sheet>
      )}
    </>
  );
  const lost = !online && (
    <p className="offline">Connection lost. Reconnecting…</p>
  );
  // The opening and the reveal take over the page in either view.
  const opening = phase === "OPENING";
  if (opening || reveal || partyView)
    return (
      <div className="uc hosted">
        {lost}
        {opening ? (
          <Opening
            started={state.started}
            offset={offset}
            players={state.players}
            names={state.names}
          />
        ) : reveal ? (
          <Stage step={reveal.step} version={reveal.version} />
        ) : (
          <Board state={state} offset={offset} />
        )}
        <div className="remote" role="toolbar" aria-label="Host">
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {reveal && (
            <>
              <button
                className="round"
                aria-label="Back"
                disabled={off || reveal.at === 1}
                onClick={() => move("back")}
              >
                <Icon name="back" size={28} />
              </button>
              <button
                className="round"
                aria-label="Replay"
                disabled={off}
                onClick={() => move("replay")}
              >
                <RotateCcw size={18} />
              </button>
              <button
                className="primary"
                autoFocus
                // Stays focusable while busy, so a TV remote keeps its place.
                aria-disabled={off}
                onClick={() => !off && move("next")}
              >
                Next
              </button>
              <button
                className="round"
                aria-label="Skip part"
                disabled={off}
                onClick={() => move("skip")}
              >
                <SkipForward size={18} />
              </button>
            </>
          )}
          {opening && (
            <button
              className="share"
              disabled={off}
              onClick={() => run({ action: "skip-opening" })}
            >
              Skip the opening
            </button>
          )}
          {!opening && !reveal && (
            <>
              {lobby && !state.problems.length && (
                <button
                  className="primary"
                  disabled={off}
                  onClick={() => ask(starting)}
                >
                  Start game
                </button>
              )}
              {phase === "VERIFICATION" && !waiting.length && (
                <button
                  className="primary"
                  disabled={off}
                  onClick={() => ask(revealing)}
                >
                  Begin reveal
                </button>
              )}
              {lobby && (
                <button
                  className="share"
                  aria-label="How to play"
                  onClick={() => showFilm(true)}
                >
                  <Icon name="play" size={24} />
                  <span className="wide">How to play</span>
                </button>
              )}
              <button
                className="share"
                aria-label="Host controls"
                onClick={() =>
                  ask({
                    title: "Open host controls?",
                    text: "They show everyone's team and mission. Make sure guests can't see this screen, and stop casting first.",
                    yes: "Open controls",
                  })
                }
              >
                <span className="wide">Host controls</span>
                <span className="narrow">Controls</span>
              </button>
            </>
          )}
          <button
            className="round"
            aria-label={sound ? "Turn sound off" : "Turn sound on"}
            onClick={() => {
              enableSound(!sound);
              setSound(!sound);
            }}
          >
            {sound ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </button>
          {canFill && (
            <button
              className="round"
              aria-label="Full screen"
              onClick={() =>
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen().catch(() => {})
              }
            >
              <Maximize size={18} />
            </button>
          )}
        </div>
        {sheets}
      </div>
    );
  return (
    <div className="uc">
      <Top back="/host" label="My scenes" rules={() => showRules(true)} />
      {lost}
      <main className="uc-main control">
        <div className="script">{shortTitle(state.title)}</div>
        <h1>{phases[phase]}</h1>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <p role="status" className="muted">
          {note}
        </p>
        <section className="panel">
          {phase !== "COMPLETED" &&
            state.problems.map((p) => (
              <p key={p} className="note">
                {p}
              </p>
            ))}
          {phase !== "COMPLETED" &&
            state.sharedNames.map((name) => (
              <p key={name} className="note">
                More than one player is called <b>{name}</b>. Change one name so
                guests can tell them apart.
              </p>
            ))}
          {main}
        </section>
        {phase !== "COMPLETED" && (
          <div className="figures">
            {(lobby
              ? [
                  [
                    players.length,
                    players.length === 1 ? "agent ready" : "agents ready",
                  ],
                  [people.length, "going"],
                ]
              : [
                  [players.length, "players"],
                  [players.filter((p) => p.accepted).length, "accepted"],
                  [players.filter((p) => p.claimed).length, "claims"],
                  [waiting.length, "to check"],
                  [state.guesses, "guesses"],
                ]
            ).map(([n, label]) => (
              <div key={label}>
                <b className="num">{n}</b>
                {label}
              </div>
            ))}
          </div>
        )}
        <section className="panel">
          <h2>Party view</h2>
          <p className="muted">
            For the big screen: cast this phone, upright or sideways, or log in
            on a TV. It hides everyone's secrets. The opening and the reveal
            play here on their own.
          </p>
          <button className="share" onClick={() => view("party")}>
            <MonitorPlay size={18} />
            Switch to party view
          </button>
          <button className="share" onClick={() => showFilm(true)}>
            <Icon name="play" size={24} />
            Play the how-to-play video
          </button>
        </section>
        {(lobby || live || phase === "VERIFICATION") && (
          <section className="panel">
            <h2>Message everyone</h2>
            <form
              className="row-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await run({ action: "announce", text })) {
                  setText("");
                  setNote("Message is live.");
                }
              }}
            >
              <label>
                Shows in the live ticker straight away
                <input
                  value={text}
                  required
                  maxLength={140}
                  placeholder="Cake in five minutes!"
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              <button className="share" disabled={off || !text.trim()}>
                <Send size={17} />
                Send
              </button>
            </form>
            <ul className="list">
              {state.ticker
                .filter((m) => m.kind === "host")
                .map((m) => (
                  <li key={m.id}>
                    <div>{m.text}</div>
                    <button
                      className="quiet"
                      aria-label={"Remove message: " + m.text}
                      disabled={off}
                      onClick={() => run({ action: "unannounce", id: m.id })}
                    >
                      <Icon name="close" size={24} />
                    </button>
                  </li>
                ))}
            </ul>
            {!lobby && <Ticker list={state.ticker} />}
          </section>
        )}
        {(live || phase === "VERIFICATION") && (
          <section className="panel">
            <h2>Claims</h2>
            <div className="row-form">
              <select
                aria-label="Show"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="waiting">To check ({waiting.length})</option>
                <option value="approved">Approved</option>
                <option value="incomplete">Incomplete</option>
                <option value="false">False claims</option>
                <option value="none">No claim yet</option>
                <option value="all">Everyone</option>
              </select>
              <input
                type="search"
                aria-label="Find a player"
                placeholder="Find a player"
                value={search}
                onChange={(e) => find(e.target.value)}
              />
            </div>
            {!claims.length && <p className="muted">Nobody here.</p>}
            <ul className="list claims">
              {claims.map((p) => (
                <li key={p.guest}>
                  <div>
                    <b>{p.name}</b>
                    <span>
                      {agentName(p.rank, p.suit)}
                      {p.claimed && `, claimed at ${time(p.claimed)}`}
                    </span>
                    <p>
                      <b>{p.mission?.title}</b>
                      <br />
                      {p.mission?.text}
                    </p>
                    {p.claimed && !p.outcome && (
                      <div className="thirds">
                        <button
                          className="share good"
                          disabled={off}
                          onClick={() => decide(p, "approved")}
                        >
                          Approve +3
                        </button>
                        <button
                          className="share"
                          disabled={off}
                          onClick={() => decide(p, "incomplete")}
                        >
                          Not done 0
                        </button>
                        <button
                          className="share bad"
                          disabled={off}
                          onClick={() =>
                            ask({
                              title: `False claim by ${p.name}?`,
                              text: "This takes 1 point away. You can undo it until the reveal.",
                              yes: "Mark as false",
                              body: {
                                action: "verify",
                                player: p.id,
                                outcome: "false",
                              },
                            })
                          }
                        >
                          False −1
                        </button>
                      </div>
                    )}
                    {p.outcome && (
                      <p>
                        <span
                          className={
                            "chip " +
                            (p.outcome === "approved"
                              ? "good"
                              : p.outcome === "false"
                                ? "bad"
                                : "")
                          }
                        >
                          {p.outcome === "approved"
                            ? "Approved"
                            : p.outcome === "false"
                              ? "False claim"
                              : "Incomplete"}
                        </span>{" "}
                        <button
                          className="link"
                          disabled={off}
                          aria-label={"Undo decision for " + p.name}
                          onClick={() => decide(p, "")}
                        >
                          Undo
                        </button>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {phase !== "COMPLETED" && (
          <section className="panel">
            <h2>Players</h2>
            {live && (
              <p className="muted">
                Latecomers can join from the joystick on their invite, or you
                can add them here.
              </p>
            )}
            {lobby && (
              <>
                <div className="figures small">
                  {suitNames.map((s) => (
                    <div key={s}>
                      <Pip suit={s} />
                      <b className="num" style={{ color: look[s].ink }}>
                        {players.filter((p) => p.suit === s).length}
                      </b>
                    </div>
                  ))}
                </div>
                <p className="muted">
                  Anyone without a team joins the smallest one when you start.
                </p>
              </>
            )}
            <ul className="list">
              {people.map((p) => (
                <li key={p.guest}>
                  <div>
                    <b>
                      <i
                        className={"dot" + (p.online && p.playing ? " on" : "")}
                        title={p.online ? "Online" : "Away"}
                      />
                      {p.name}
                    </b>
                    {lobby ? (
                      p.host ? (
                        <span>You, running the game</span>
                      ) : (
                        <select
                          aria-label={"Team for " + p.name}
                          value={p.suit}
                          disabled={off}
                          onChange={(e) =>
                            run({
                              action: "team",
                              guest: p.guest,
                              suit: e.target.value,
                            })
                          }
                        >
                          {!isSuit(p.suit) && <option value="">No team</option>}
                          {suitNames.map((s) => (
                            <option key={s} value={s}>
                              {suits[s].label}
                            </option>
                          ))}
                        </select>
                      )
                    ) : (
                      <span>
                        {p.playing
                          ? agentName(p.rank, p.suit)
                          : p.host
                            ? "You, running the game"
                            : "Not playing"}
                      </span>
                    )}
                  </div>
                  <a
                    className="quiet"
                    href={"https://wa.me/91" + p.phone}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={"WhatsApp " + p.name}
                  >
                    <WhatsApp />
                  </a>
                  <button
                    className="quiet"
                    aria-label={"Change name of " + p.name}
                    onClick={() => rename(p)}
                  >
                    <Pencil size={17} />
                  </button>
                  {live && !p.playing && !p.host && (
                    <button
                      className="link"
                      aria-label={"Add " + p.name + " to the game"}
                      disabled={off}
                      onClick={() =>
                        run({ action: "include", guest: p.guest, on: true })
                      }
                    >
                      Add
                    </button>
                  )}
                  {lobby && !p.host && (
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label={p.name + " is playing"}
                      checked={p.playing}
                      disabled={off}
                      onChange={(e) =>
                        run({
                          action: "include",
                          guest: p.guest,
                          on: e.target.checked,
                        })
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        <PastGames
          party={party}
          title={state.title}
          games={state.past}
          extra={(g, name) => (
            <button
              className="link"
              disabled={off}
              aria-label={"Delete results from " + name}
              onClick={() =>
                ask({
                  title: "Delete these results?",
                  text: `Nobody will be able to see the game from ${name} again. You can't undo this.`,
                  yes: "Delete results",
                  body: { action: "forget", game: g.id },
                })
              }
            >
              Delete
            </button>
          )}
        />
        {!lobby && (
          <button
            className="quiet reset"
            disabled={off}
            onClick={() =>
              ask({
                title: "Reset the game?",
                text:
                  phase === "REVEAL" || phase === "COMPLETED"
                    ? "This opens a new lobby. Guests can still see this game's results under Previous games."
                    : "This ends the current game for everyone and opens a new lobby. It has no results yet, so nothing from it will be saved.",
                yes: "Reset game",
                body: { action: "reset" },
              })
            }
          >
            Reset game
          </button>
        )}
      </main>
      {sheets}
    </div>
  );
}
