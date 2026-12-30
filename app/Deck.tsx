"use client";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { Suit, suitNames, suits } from "./suits";
const image = (name: string) => `/cards/${name}.webp`;
type Stage = "deck" | "fan" | "picked" | "joker";
// Four stacked cards that fan open. Without onPick they're only decoration.
export function Cards({
  stage,
  names = suitNames,
  picked,
  onPick,
  onFlip,
}: {
  stage: Stage;
  names?: Suit[];
  picked?: Suit;
  onPick?: (suit: Suit) => void;
  onFlip?: () => void;
}) {
  const Card = onPick ? "button" : "div";
  return (
    <div className="cards" data-stage={stage}>
      {names.map((suit, i) => {
        const chosen = picked === suit;
        const waiting = stage === "deck" || (!!picked && !chosen);
        return (
          <Card
            key={suit}
            className={"card" + (chosen ? " chosen" : "")}
            style={
              {
                "--i": i,
                "--n": i - (names.length - 1) / 2,
                // Which side to leave by when another card is picked.
                "--side": picked ? i - names.indexOf(picked) : 0,
              } as CSSProperties
            }
            {...(onPick && {
              type: "button" as const,
              disabled: waiting || stage === "joker",
              "aria-label":
                stage === "joker" && chosen
                  ? "Joker of " + suits[suit].label
                  : chosen
                    ? "Flip the ace of " + suits[suit].label.toLowerCase()
                    : "Ace of " + suits[suit].label.toLowerCase(),
              onClick: () => (chosen ? onFlip?.() : onPick(suit)),
            })}
          >
            <span className="flip">
              {/* The back is out of sight once a card is picked, so it can
                  turn into the joker before the flip. */}
              <img
                className="face reverse"
                src={image(chosen ? "joker-" + suit : "back")}
                alt=""
                draggable={false}
              />
              <img
                className="face"
                src={image("ace-" + suit)}
                alt=""
                draggable={false}
              />
            </span>
          </Card>
        );
      })}
    </div>
  );
}
const ready = (names: string[]) =>
  Promise.all(
    names.map((name) => {
      const file = new Image();
      file.src = image(name);
      return file.decode().catch(() => {});
    }),
  );
// Waits for the pictures, so the deck never opens on blank cards.
export function useFan() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const limit = new Promise((done) => setTimeout(done, 4000));
    Promise.race([
      ready(["back", ...suitNames.map((s) => "ace-" + s)]),
      limit,
    ]).then(() => {
      if (!gone) timer = setTimeout(() => setOpen(true), 650);
      ready(suitNames.map((s) => "joker-" + s));
    });
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);
  return open;
}
export type Problem = { error: string; teams?: Suit[] };
export default function Deck({
  poster,
  teams,
  save,
  done,
  finish,
  secret,
}: {
  poster: string;
  // Suits still open at this party. Leave out when only choosing a logo.
  teams?: Suit[];
  // Resolves to a problem, or nothing once the suit is saved. A problem with
  // teams means the suit closed meanwhile and another has to be picked.
  save: (suit: Suit) => Promise<Problem | undefined>;
  done: () => void;
  finish: string;
  // Suits are secret teams at this party, so say so before the pick.
  secret?: boolean;
}) {
  const fanned = useFan();
  const [warned, warn] = useState(!secret);
  const open = fanned && warned;
  const [picked, pick] = useState<Suit>();
  const [names, setNames] = useState(teams || suitNames);
  // The list goes away once a team is saved, so remember why we're here.
  const [joining] = useState(Boolean(teams));
  const [settled, settle] = useState(false);
  const [flipped, flip] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef<Promise<Problem | undefined>>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    // Stops the page behind from scrolling.
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, []);
  const stage: Stage = flipped
    ? "joker"
    : picked
      ? "picked"
      : open
        ? "fan"
        : "deck";
  function choose(suit: Suit) {
    if (picked) return;
    pick(suit);
    setError("");
    saving.current = save(suit);
    saving.current.then((problem) => {
      if (!problem?.teams) return;
      setNames(problem.teams);
      setError(problem.error);
      pick(undefined);
      flip(false);
      clearTimeout(timer.current);
      settle(false);
      setBusy(false);
    });
    // A quick double tap shouldn't flip the card before it arrives.
    clearTimeout(timer.current);
    timer.current = setTimeout(() => settle(true), 900);
  }
  async function next() {
    if (!picked) return done();
    setBusy(true);
    setError("");
    const problem = await saving.current;
    if (!problem) return done();
    if (problem.teams) return;
    setError(problem.error);
    setBusy(false);
    // Try again on the next press.
    saving.current = undefined;
  }
  const skip = (
    <button className="text" onClick={done}>
      Skip for now
    </button>
  );
  return (
    <dialog
      ref={dialog}
      className="deal"
      aria-labelledby="deal"
      onCancel={(e) => {
        e.preventDefault();
        next();
      }}
    >
      <div
        className="backdrop"
        style={{ backgroundImage: `url("${poster}")` }}
      />
      <div className="say" aria-live="polite">
        <h2 id="deal">
          {!warned
            ? "Keep this secret"
            : !picked
              ? "Pick your suit"
              : flipped
                ? `Joker of ${suits[picked].label.toLowerCase()}!`
                : `Ace of ${suits[picked].label.toLowerCase()}`}
        </h2>
        <p>
          {!warned
            ? "Your suit is your secret team for a game at the party. Don't tell anyone what you pick, not even your friends."
            : !picked
              ? joining
                ? "It decides your team at the party."
                : "It becomes your logo on Scene."
              : flipped
                ? joining
                  ? `You're on team ${suits[picked].label.toLowerCase()}.${secret ? " Keep it to yourself." : ""}`
                  : "That's you. Your suit is now your logo."
                : "Tap the card to turn it over."}
        </p>
      </div>
      <div className="stage">
        <Cards
          stage={stage}
          names={names}
          picked={picked}
          onPick={choose}
          onFlip={() => settled && flip(true)}
        />
        {settled && !flipped && (
          <span className="tap" aria-hidden="true">
            Tap
          </span>
        )}
      </div>
      <div className="after">
        <div role="alert">{error}</div>
        {!warned ? (
          <button className="primary" onClick={() => warn(true)}>
            My lips are sealed
          </button>
        ) : flipped ? (
          <button
            className="primary"
            disabled={busy}
            onClick={() => {
              if (!saving.current && picked) saving.current = save(picked);
              next();
            }}
          >
            {error ? "Try again" : finish}
          </button>
        ) : (
          !picked && skip
        )}
        {/* A way out if the suit can't be saved. */}
        {flipped && error && skip}
      </div>
    </dialog>
  );
}
