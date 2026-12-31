"use client";
import { KeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";
import type { Party } from "../event";
import Header from "../Header";
import { useGame } from "./client";
import type { GuestState } from "./game";
import { Icon, look } from "./kit";
import {
  Countdown,
  Fan,
  PlayingCard,
  Rules,
  Ticker,
  Watch,
  useArt,
} from "./parts";
import { PastGames } from "./Past";
import Results from "./Results";
import { agentName, Mission, RULES } from "./rules";
import { Suit } from "../suits";
import Stage, { Opening } from "./Stage";
import "./undercover.css";
export function Top({
  back,
  label,
  games,
  rules,
}: {
  back: string;
  label: string;
  games?: string;
  rules: () => void;
}) {
  return (
    <>
      <Header games={games} />
      <div className="uc-top">
        <a className="back" href={back}>
          <Icon name="back" size={28} />
          {label}
        </a>
        <button className="share" onClick={rules}>
          Rules
        </button>
      </div>
    </>
  );
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={title}
      onClose={close}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <article>
        <button className="round close" aria-label="Close" onClick={close}>
          <Icon name="close" size={28} />
        </button>
        <h2>{title}</h2>
        {children}
      </article>
    </dialog>
  );
}
type Tab = "home" | "missions" | "guesses";
type Act = (body: object) => Promise<string | undefined>;
type Me = NonNullable<GuestState["me"]>;
export default function Play({ party }: { party: Party }) {
  const url = "/api/rsvp/undercover?event=" + party.id;
  const { state, problem, online, offset, act } = useGame<GuestState>(url);
  useArt();
  const [tab, setTab] = useState<Tab>("home");
  const [rules, showRules] = useState(false);
  const [saved, setSaved] = useState(true);
  const [picked, pickMission] = useState<number>();
  useEffect(() => {
    // Whether this guest could log back in on another phone.
    fetch("/api/rsvp?event=" + party.id)
      .then((r) => r.json())
      .then((r) => setSaved(Boolean(r.account)))
      .catch(() => {});
  }, [party.id]);
  const phase = state?.phase;
  const me = state?.me;
  useEffect(() => {
    if (phase && phase !== "ACTIVE") setTab("home");
  }, [phase]);
  if (state && phase === "OPENING")
    return (
      <div className="uc">
        <Opening
          started={state.started}
          offset={offset}
          players={state.players}
        />
      </div>
    );
  if (state?.reveal)
    return (
      <div className="uc">
        {!online && <p className="offline">Connection lost. Reconnecting…</p>}
        <Stage {...state.reveal} />
      </div>
    );
  // Latecomers choose their mission while everyone else plays.
  const choosing = me && !me.accepted;
  const tabs = me?.accepted && phase === "ACTIVE";
  const go = (next: Tab) => {
    setTab(next);
    scrollTo(0, 0);
  };
  return (
    <div className={"uc" + (tabs ? " tabbed" : "")}>
      <Top
        back={"/invite/" + party.id}
        label="Back to the invite"
        games={party.id}
        rules={() => showRules(true)}
      />
      {!online && <p className="offline">Connection lost. Reconnecting…</p>}
      <main className="uc-main">
        {state && phase !== "COMPLETED" && phase !== "LOBBY" && (
          <Ticker list={state.ticker} />
        )}
        <div className="script">Undercover</div>
        {!state ? (
          <div className="middle-page">
            <PlayingCard down className="tilt" />
            <p>{problem || "Making contact…"}</p>
            {problem && (
              <a className="primary" href={"/invite/" + party.id}>
                Open the invite
              </a>
            )}
          </div>
        ) : state.results ? (
          <Results results={state.results} me={me?.id} />
        ) : phase === "LOBBY" ? (
          <Lobby
            state={state}
            act={act}
            online={online}
            save={saved ? "" : `/invite/${party.id}?save`}
            host={"/host/undercover/" + party.id}
          />
        ) : !me && !state.host && phase !== "VERIFICATION" ? (
          <JoinLate state={state} act={act} online={online} />
        ) : !me ? (
          <div className="middle-page">
            <PlayingCard down className="tilt" />
            <h1>
              {state.host ? "The game is on" : "You're watching this one"}
            </h1>
            <p>
              {state.host
                ? "Run it from your host page."
                : "Gameplay has ended. You'll see the reveal here."}
            </p>
            {state.host && (
              <a className="primary" href={"/host/undercover/" + party.id}>
                Run the game
              </a>
            )}
          </div>
        ) : phase === "MISSION_SELECTION" ||
          (phase === "ACTIVE" && choosing) ? (
          <Assignment
            me={me}
            act={act}
            online={online}
            timer={
              <Countdown
                to={choosing ? me.chooseBy : state.selectionEnds}
                offset={offset}
              />
            }
          />
        ) : phase === "VERIFICATION" ? (
          <div className="middle-page">
            <Fan />
            <h1>The investigation is over.</h1>
            <p>
              Your secrets won't stay secret much longer. The host is checking
              the last claims.
            </p>
            {me.claimed && (
              <p className="chip">
                <Icon name="time" size={24} /> Your claim is in
              </p>
            )}
          </div>
        ) : tab === "missions" ? (
          <>
            <h1>Missions</h1>
            <p className="muted">
              Every mission in the game. Some belong to nobody.
            </p>
            <Finder
              missions={state.directory!}
              mine={me.mission!.id}
              choose={
                me.guessesLeft
                  ? (id) => {
                      pickMission(id);
                      go("guesses");
                    }
                  : undefined
              }
            />
            <p className="muted">
              {me.guessesLeft
                ? "Spotted someone at it? Tap their mission to make a guess."
                : "You're out of guesses, but you can still look."}
            </p>
          </>
        ) : tab === "guesses" ? (
          <>
            <Accuse
              url={url}
              me={me}
              act={act}
              online={online}
              missions={state.directory!}
              mission={picked}
              setMission={pickMission}
            />
            <Guesses me={me} />
          </>
        ) : (
          <Home
            me={me}
            act={act}
            online={online}
            guess={() => go("guesses")}
            ends={
              state.ends ? (
                <p className="muted">
                  <Countdown to={state.ends} offset={offset} /> left to play
                </p>
              ) : null
            }
          />
        )}
        {state && !tabs && (
          <PastGames party={party.id} title={party.title} games={state.past} />
        )}
      </main>
      {tabs && (
        <nav className="tabs" aria-label="Game">
          {(
            [
              ["home", "Home", "home"],
              ["missions", "Missions", "mission"],
              ["guesses", "Guesses", "investigate"],
            ] as const
          ).map(([key, label, icon]) => (
            <button
              key={key}
              aria-current={tab === key ? "page" : undefined}
              onClick={() => go(key)}
            >
              <Icon name={icon} size={32} />
              {label}
            </button>
          ))}
        </nav>
      )}
      {rules && (
        <Sheet title="How to play" close={() => showRules(false)}>
          <Rules />
        </Sheet>
      )}
    </div>
  );
}
// Runs one action at a time and shows why it failed.
function useAct(act: Act, online: boolean) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return {
    off: busy || !online,
    error: error ? (
      <p role="alert" className="error">
        {error}
      </p>
    ) : null,
    run: async (body: object) => {
      setBusy(true);
      setError("");
      const failed = await act(body);
      setError(failed || "");
      setBusy(false);
      return !failed;
    },
  };
}
function Lobby({
  state,
  act,
  online,
  save,
  host,
}: {
  state: GuestState;
  act: Act;
  online: boolean;
  save: string;
  host: string;
}) {
  const { off, error, run } = useAct(act, online);
  return (
    <div className="middle-page">
      <Fan />
      {state.joined ? (
        <>
          <h1>You're in.</h1>
          <p>
            Your assignment will arrive shortly.
            <br />
            Until then, act normal.
          </p>
        </>
      ) : (
        <>
          <h1>Everyone has a secret.</h1>
          <p>Your job is to keep yours and uncover theirs.</p>
        </>
      )}
      <p className="chip">
        {state.players} {state.players === 1 ? "agent" : "agents"} ready
      </p>
      {state.host ? (
        <a className="primary" href={host}>
          Run the game
        </a>
      ) : state.excluded ? (
        <p>The host has left you out of this game.</p>
      ) : !state.joined ? (
        <button
          className="primary"
          disabled={off}
          onClick={() => run({ action: "join" })}
        >
          Join game
        </button>
      ) : (
        <>
          <p className="muted">Waiting for the host to start.</p>
          <Watch />
        </>
      )}
      {error}
      {state.joined && save && (
        <p className="note">
          Phone might run out of battery? <a href={save}>Set a password</a> so
          you can carry on from another one.
        </p>
      )}
    </div>
  );
}
function JoinLate({
  state,
  act,
  online,
}: {
  state: GuestState;
  act: Act;
  online: boolean;
}) {
  const { off, error, run } = useAct(act, online);
  return (
    <div className="middle-page">
      <Fan />
      <h1>The game is on.</h1>
      {state.excluded ? (
        <p>The host has left you out of this game.</p>
      ) : (
        <>
          <p>
            There's still a card for you. You get 10 minutes to accept your
            mission. You can change it only once.
          </p>
          <button
            className="primary"
            disabled={off}
            onClick={() => run({ action: "join" })}
          >
            Join game
          </button>
          <Watch />
        </>
      )}
      {error}
    </div>
  );
}
// Face down until tapped, and again whenever the phone is put away.
function Identity({
  me,
  brief,
  children,
}: {
  me: Me;
  // Shown in place of the mission.
  brief?: ReactNode;
  children?: ReactNode;
}) {
  const [shown, show] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const hide = () => show(false);
    const away = () => document.hidden && hide();
    let timer = setTimeout(hide, 60000);
    const touched = () => {
      clearTimeout(timer);
      timer = setTimeout(hide, 60000);
    };
    document.addEventListener("visibilitychange", away);
    document.addEventListener("pointerdown", touched);
    window.addEventListener("pagehide", hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", away);
      document.removeEventListener("pointerdown", touched);
      window.removeEventListener("pagehide", hide);
    };
  }, [shown]);
  return (
    <div className="identity">
      <button
        className="identity-card"
        aria-label={shown ? "Hide your card" : "Reveal your card"}
        onClick={() => show(!shown)}
      >
        <PlayingCard
          key={String(shown)}
          suit={me.suit as Suit}
          rank={me.rank}
          down={!shown}
          turn={shown}
        />
        {!shown && <span className="tap-here">Tap</span>}
      </button>
      {shown ? (
        <div className="brief-in">
          <p className="alias" style={{ color: look[me.suit as Suit].ink }}>
            {agentName(me.rank, me.suit)}
          </p>
          {brief || (
            <>
              <h2>{me.mission!.title}</h2>
              <p>{me.mission!.text}</p>
            </>
          )}
          {children}
          <button className="quiet" onClick={() => show(false)}>
            <Icon name="conceal" size={32} />
            Hide
          </button>
        </div>
      ) : (
        <p className="muted">Tap the card. Make sure nobody's looking.</p>
      )}
    </div>
  );
}
function Assignment({
  me,
  act,
  online,
  timer,
}: {
  me: Me;
  act: Act;
  online: boolean;
  timer: ReactNode;
}) {
  const { off, error, run } = useAct(act, online);
  const [asking, ask] = useState<"swap" | "claim">();
  const [kept, keep] = useState<number>();
  return (
    <>
      <div className="bar">
        <span>{me.accepted ? "Guessing opens in" : "Time to choose"}</span>
        <b>{timer}</b>
      </div>
      <h1>{me.accepted ? "Try to act natural." : "Your identity awaits."}</h1>
      <Identity
        me={me}
        brief={
          me.offer && (
            <Choice
              missions={[me.mission!, me.offer]}
              kept={kept}
              keep={keep}
              off={off}
              accept={() => run({ action: "accept", mission: kept })}
            />
          )
        }
      >
        {!me.accepted && !me.offer && (
          <div className="stack">
            <button
              className="primary"
              disabled={off}
              onClick={() => run({ action: "accept" })}
            >
              Accept mission
            </button>
            <button
              className="share"
              disabled={off || !me.changesLeft}
              onClick={() => ask("swap")}
            >
              {me.changesLeft
                ? "Change mission (only once)"
                : "No changes left"}
            </button>
          </div>
        )}
      </Identity>
      {error}
      {me.accepted && (
        <>
          <p className="chip">Assignment accepted</p>
          <Claim me={me} off={off} ask={() => ask("claim")} />
          <p className="note">
            You can start your mission now. The mission list and guessing unlock
            when the timer ends.
          </p>
        </>
      )}
      {asking === "swap" && (
        <Sheet title="Change your assignment?" close={() => ask(undefined)}>
          <p>
            You'll get a second random mission and choose between the two. You
            can only do this once.
          </p>
          <button
            className="primary"
            disabled={off}
            onClick={async () => {
              await run({ action: "swap" });
              ask(undefined);
            }}
          >
            Show me another
          </button>
        </Sheet>
      )}
      {asking === "claim" && (
        <ClaimSheet off={off} run={run} close={() => ask(undefined)} />
      )}
    </>
  );
}
// Both missions are on hold for this guest until they take one.
function Choice({
  missions,
  kept,
  keep,
  off,
  accept,
}: {
  missions: Mission[];
  kept?: number;
  keep: (id: number) => void;
  off: boolean;
  accept: () => void;
}) {
  return (
    <div className="choice">
      <h2 id="choice">Which one will you take?</h2>
      <div role="radiogroup" aria-labelledby="choice">
        {missions.map((m, i) => (
          <label key={m.id}>
            <input
              type="radio"
              name="mission"
              checked={kept === m.id}
              disabled={off}
              onChange={() => keep(m.id)}
            />
            <small>{i ? "New mission" : "First mission"}</small>
            <b>{m.title}</b>
            <span>{m.text}</span>
          </label>
        ))}
      </div>
      <button className="primary" disabled={off || !kept} onClick={accept}>
        {kept ? "Accept this mission" : "Tap a mission to choose it"}
      </button>
      <p className="muted">
        Both are on hold for you. The one you leave can go to someone else. If
        time runs out, you keep the first one.
      </p>
    </div>
  );
}
function Claim({ me, off, ask }: { me: Me; off: boolean; ask: () => void }) {
  return me.claimed ? (
    <p className="chip good">Claim submitted. Awaiting the host.</p>
  ) : (
    <button className="primary" disabled={off} onClick={ask}>
      Mission accomplished
    </button>
  );
}
function ClaimSheet({
  off,
  run,
  close,
}: {
  off: boolean;
  run: (body: object) => Promise<boolean>;
  close: () => void;
}) {
  return (
    <Sheet title="Mission accomplished?" close={close}>
      <p>Be ready to show the host proof or bring a witness.</p>
      <p className="muted">False claims cost 1 point.</p>
      <button
        className="primary"
        disabled={off}
        onClick={async () => {
          await run({ action: "claim" });
          close();
        }}
      >
        Yes, it's done
      </button>
      <button className="share" onClick={close}>
        Not yet
      </button>
    </Sheet>
  );
}
function Home({
  me,
  act,
  online,
  guess,
  ends,
}: {
  me: Me;
  act: Act;
  online: boolean;
  guess: () => void;
  ends: ReactNode;
}) {
  const { off, error, run } = useAct(act, online);
  const [asking, ask] = useState(false);
  return (
    <>
      <Identity me={me} />
      <div className="tokens">
        <span>Guesses left</span>
        <span
          className="dots"
          role="img"
          aria-label={`${me.guessesLeft} of ${RULES.guesses}`}
        >
          {Array.from({ length: RULES.guesses }, (_, i) => (
            <Icon
              key={i}
              name="chip"
              size={36}
              className={i < me.guessesLeft ? "" : "spent"}
            />
          ))}
        </span>
      </div>
      {ends}
      <div className="stack">
        <Claim me={me} off={off} ask={() => ask(true)} />
        <button className="share" disabled={!me.guessesLeft} onClick={guess}>
          {me.guessesLeft ? "Make a guess" : "You're out of guesses"}
        </button>
      </div>
      {error}
      {asking && <ClaimSheet off={off} run={run} close={() => ask(false)} />}
    </>
  );
}
// A search box that opens the whole list. Typing narrows it down.
function Finder({
  missions,
  mine,
  choose,
  focus,
}: {
  missions: Mission[];
  mine: number;
  // Without this, the list is only for reading.
  choose?: (id: number) => void;
  focus?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, find] = useState("");
  const [at, setAt] = useState(-1);
  const words = search.trim().toLowerCase();
  const shown = missions.filter((m) =>
    `#${m.id} ${m.title} ${m.text}`.toLowerCase().includes(words),
  );
  useEffect(() => {
    if (!open) return;
    // Leaves the list as much room as possible above the keyboard.
    box.current?.scrollIntoView({ block: "start" });
    const away = (e: PointerEvent) =>
      !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useEffect(() => {
    document.getElementById("mission-" + at)?.scrollIntoView({
      block: "nearest",
    });
  }, [at]);
  const take = (m?: Mission) => {
    if (!m || m.id === mine || !choose) return;
    setOpen(false);
    choose(m.id);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "Tab") return setOpen(false);
    if (e.key === "Enter") return take(shown.find((m) => m.id === at));
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || !shown.length) return;
    e.preventDefault();
    setOpen(true);
    const next = shown.findIndex((m) => m.id === at) + step;
    setAt(shown[Math.max(0, Math.min(shown.length - 1, next))].id);
  };
  return (
    <div ref={box} className={"finder" + (open ? " open" : "")}>
      <input
        type="search"
        role="combobox"
        aria-label="Search missions"
        aria-expanded={open}
        aria-controls="mission-list"
        aria-activedescendant={open && at > 0 ? "mission-" + at : undefined}
        placeholder="Search missions"
        autoComplete="off"
        autoFocus={focus}
        value={search}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={keys}
        onChange={(e) => {
          find(e.target.value);
          setAt(-1);
          setOpen(true);
        }}
      />
      {open && !shown.length && (
        <p className="muted">No mission matches that.</p>
      )}
      {open && (
        <ul id="mission-list" role="listbox" aria-label="Missions">
          {shown.map((m) => (
            <li
              key={m.id}
              id={"mission-" + m.id}
              role="option"
              aria-selected={at === m.id}
              aria-disabled={m.id === mine || !choose}
              onClick={() => take(m)}
            >
              <Numbered title={m.title} id={m.id} />
              <span>{m.text}</span>
              {m.id === mine && <em>This one is yours.</em>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
const Numbered = ({ title, id }: { title: string; id: number }) => (
  <b>
    {title} <span className="number">#{id}</span>
  </b>
);
function Guesses({ me }: { me: Me }) {
  return (
    <section className="guesses">
      <h2>Your guesses</h2>
      {me.guesses.length ? (
        <ul className="list">
          {me.guesses.map((g) => (
            <li key={g.target}>
              <div>
                <b>{g.name}</b>
                <span>
                  {g.mission} <span className="number">#{g.number}</span>
                </span>
              </div>
              <span className="chip">
                <Icon name="conceal" size={24} /> Classified
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">You haven't accused anyone yet.</p>
      )}
    </section>
  );
}
function Accuse({
  url,
  me,
  act,
  online,
  missions,
  mission,
  setMission,
}: {
  url: string;
  me: Me;
  act: Act;
  online: boolean;
  missions: Mission[];
  mission?: number;
  setMission: (id?: number) => void;
}) {
  const { off, error, run } = useAct(act, online);
  const [people, setPeople] = useState<
    { id: number; name: string; used: boolean }[] | null
  >(null);
  const [failed, fail] = useState(false);
  const [target, setTarget] = useState(0);
  const [review, setReview] = useState(false);
  const [again, chooseAgain] = useState(false);
  const left = me.guessesLeft;
  useEffect(() => {
    // Names are only asked for here, while making an accusation.
    if (!left) return;
    fail(false);
    fetch(url + "&suspects")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((r) => setPeople(r.suspects))
      .catch(() => fail(true));
  }, [url, left, online]);
  if (!left)
    return (
      <>
        <h1>You're out of guesses.</h1>
        <p className="muted">Now let's see if anyone has figured you out.</p>
      </>
    );
  const suspect = people?.find((p) => p.id === target);
  const chosen = missions.find((m) => m.id === mission);
  return (
    <>
      <h1>Who looks suspicious?</h1>
      <label className="pick">
        Suspect
        <select
          className={suspect && "named"}
          value={target}
          disabled={!people}
          onChange={(e) => setTarget(Number(e.target.value))}
        >
          <option value={0}>
            {people
              ? "Choose a guest"
              : failed
                ? "Couldn't load names"
                : "Loading…"}
          </option>
          {people?.map((p) => (
            <option key={p.id} value={p.id} disabled={p.used}>
              {p.name}
              {p.used ? " (already accused)" : ""}
            </option>
          ))}
        </select>
      </label>
      <h2>What are they up to?</h2>
      {chosen ? (
        <div className="chosen-mission">
          <Numbered title={chosen.title} id={chosen.id} />
          <p>{chosen.text}</p>
          <button
            className="link"
            onClick={() => {
              chooseAgain(true);
              setMission(undefined);
            }}
          >
            Choose another
          </button>
        </div>
      ) : (
        <Finder
          missions={missions}
          mine={me.mission!.id}
          choose={setMission}
          focus={again}
        />
      )}
      {chosen && (
        <button
          className="primary"
          disabled={off || !suspect}
          onClick={() => setReview(true)}
        >
          {suspect ? "Review accusation" : "Choose a suspect first"}
        </button>
      )}
      {review && suspect && chosen && (
        <Sheet title="Ready to expose someone?" close={() => setReview(false)}>
          <dl className="review">
            <dt>Suspect</dt>
            <dd>{suspect.name}</dd>
            <dt>Suspected mission</dt>
            <dd>
              <Numbered title={chosen.title} id={chosen.id} />
            </dd>
          </dl>
          <p>{chosen.text}</p>
          <p className="muted">
            Right: +2 points. Wrong: −2 points. You can't take it back. Guesses
            left after this: {left - 1}.
          </p>
          {error}
          <button
            className="primary"
            disabled={off}
            onClick={async () => {
              if (
                await run({
                  action: "guess",
                  target: suspect.id,
                  mission: chosen.id,
                })
              ) {
                setReview(false);
                setTarget(0);
                chooseAgain(false);
                setMission(undefined);
                scrollTo(0, 0);
              }
            }}
          >
            Confirm guess
          </button>
          <button className="share" onClick={() => setReview(false)}>
            Go back
          </button>
        </Sheet>
      )}
    </>
  );
}
