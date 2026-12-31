"use client";
import { useState, useRef, useEffect, FormEvent } from "react";
import {
  Share2,
  CalendarDays,
  MapPin,
  ArrowUpRight,
  ArrowRight,
  X,
  Download,
  Check,
  Copy,
  MessageCircle,
  Music,
  CalendarPlus,
  Send,
  Bike,
} from "lucide-react";
import { Party, options, posterUrl, Reply, Answers } from "./event";
import Header, { SuitIcon } from "./Header";
import Description from "./Description";
import Playlist from "./Playlist";
import Deck, { Problem } from "./Deck";
import { isSuit, Suit, suits } from "./suits";
import Questions from "./Questions";

type Screen = "register" | "login" | "form" | "receipt" | "share" | "songs";
function Lines() {
  return (
    <svg
      aria-hidden="true"
      width="27"
      height="28"
      viewBox="0 0 27 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
    >
      <path d="M19 12L11 2M14 17L2 14M15 23L7 26" />
    </svg>
  );
}
function calendar(party: Party) {
  const format = (s: string) =>
    new Date(s).toISOString().replace(/[-:]/g, "").replace(".000", "");
  const contents = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Scene//Invitation//EN",
    "BEGIN:VEVENT",
    "UID:" + party.id + "@scene.local",
    "DTSTAMP:" + format(new Date().toISOString()),
    "DTSTART:" + format(party.start),
    "DTEND:" + format(party.end),
    "SUMMARY:" + party.title.replace(/[\r\n]/g, " "),
    "LOCATION:" + (party.venue + ", " + party.city).replaceAll(",", "\\,"),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  download(
    "data:text/calendar;charset=utf-8," + encodeURIComponent(contents),
    "scene.ics",
  );
}
function download(url: string, file: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
}
export default function Invite({ party }: { party: Party }) {
  const api = "/api/rsvp?event=" + party.id;
  const maps =
    party.mapsUrl ||
    "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(party.venue + ", " + party.city);
  const [account, setAccount] = useState<Pick<
    Reply,
    "name" | "phone" | "extra"
  > | null>(null);
  const [suit, setSuit] = useState("");
  const [teams, setTeams] = useState<Suit[] | null>(null);
  const [dealing, deal] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState<Screen>("form");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [choice, choose] = useState<Reply["answer"]>("Going");

  const [answers, setAnswers] = useState<Answers>({});
  const [notice, notify] = useState("");
  const [url, setUrl] = useState("");
  const [closed, setClosed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  async function load() {
    setError("");
    try {
      const r = await fetch(api);
      if (!r.ok) throw Error();
      const state = await r.json();
      setReply(state.reply);
      setAccount(state.account);
      setSuit(state.suit);
      setTeams(state.teams);
      setLoaded(true);
      // The game links here so guests can carry on from another phone.
      if (location.search === "?save" && state.reply && !state.account)
        open("register");
    } catch {
      setError("Couldn't load your RSVP.");
    }
  }
  useEffect(() => {
    setUrl(location.origin + location.pathname);
    load();
    const tick = () => setClosed(Date.now() >= Date.parse(party.deadline));
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, []);
  function open(next: Screen) {
    setError("");
    notify("");
    setScreen(next);
    if (next === "form") {
      choose(reply?.answer || "Going");
      // Drop earlier picks the host has since removed.
      const kept = (key: "food" | "drink") =>
        reply?.answers[key]?.filter((o) =>
          party.questions[key].options.includes(o),
        );
      setAnswers({
        ...reply?.answers,
        food: kept("food"),
        drink: kept("drink"),
      });
    }
    if (!dialog.current?.open) dialog.current?.showModal();
    requestAnimationFrame(() => {
      dialog.current?.querySelector("h2")?.focus();
    });
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    send(Object.fromEntries(new FormData(e.currentTarget)), screen);
  }
  async function send(values: Record<string, unknown>, action: string) {
    setBusy(true);
    setError("");

    try {
      const r = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, answer: choice, answers, action }),
      });
      const result = await r.json();
      if (!r.ok) {
        setError(result.error);
        return;
      }
      setAccount(result.account);
      setSuit(result.suit);
      setTeams(result.teams);
      setReply(result.reply);
      if (action === "logout" || !result.reply) dialog.current?.close();
      else if (action === "form" && result.teams) {
        // They're coming and have no team here yet, so let them pick a suit.
        dialog.current?.close();
        deal(true);
      } else open("receipt");
    } catch {
      setError(
        "We couldn't save your reply. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function saveSuit(suit: string): Promise<Problem | undefined> {
    try {
      const r = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "suit", suit }),
      });
      const result = await r.json();
      if (!r.ok) {
        if (result.teams) setTeams(result.teams);
        return result;
      }
      setSuit(result.suit);
      setTeams(result.teams);
      setReply(result.reply);
    } catch {
      return {
        error: "Couldn't save your suit. Check your connection and try again.",
      };
    }
  }
  async function save() {
    setBusy(true);
    try {
      const { toPng } = await import("html-to-image");
      await document.fonts.ready;
      // Capturing during the fade-in would save a faded card.
      await Promise.all(card.current!.getAnimations().map((a) => a.finished));
      download(
        await toPng(card.current!, { pixelRatio: 3 }),
        "scene-going.png",
      );
      notify("Image downloaded.");
    } catch {
      setError("Download failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const [hidden, hide] = useState(false);
  const going = reply?.answer === "Going";
  return (
    <>
      <Header
        suit={party.undercover ? "" : suit}
        name={account?.name || reply?.name}
        onShare={() => open("share")}
        games={party.id}
      >
        {going && teams && (
          <button onClick={() => deal(true)}>Pick your suit</button>
        )}
        <a href="/host">My scenes</a>
        {account ? (
          <button disabled={busy} onClick={() => send({}, "logout")}>
            Log out
          </button>
        ) : (
          <button disabled={!loaded} onClick={() => open("login")}>
            Log in
          </button>
        )}
      </Header>
      {dealing && (
        <Deck
          poster={posterUrl(party.poster)}
          teams={teams || undefined}
          save={saveSuit}
          finish="Invite your friends"
          secret={party.undercover}
          done={() => {
            deal(false);
            open("share");
          }}
        />
      )}
      <main>
        <div className="art">
          <img
            className={party.poster && "custom"}
            src={posterUrl(party.poster)}
            alt={
              party.poster
                ? "Party poster for " + party.title
                : "Two friends clinking cocktails, drawn in crayon on pink paper"
            }
          />
        </div>
        <section className="details">
          <div className="script">
            <Lines />
            You're invited!
            <Lines />
          </div>
          <h1>{party.title}</h1>
          <div className="host">
            Hosted by <strong>{party.host}</strong>
          </div>
          <div className="facts">
            <div>
              <span className="icon">
                <CalendarDays />
              </span>
              <div>
                <strong>{party.date}</strong>
                <br />
                {party.time}
              </div>
              <button
                className="round"
                aria-label="Add to calendar"
                title="Add to calendar"
                onClick={() => {
                  calendar(party);
                  notify("Calendar file downloaded.");
                }}
              >
                <CalendarPlus size={19} />
              </button>
            </div>
            <div>
              <span className="icon">
                <MapPin />
              </span>
              <div>
                <strong>{party.venue}</strong>
                <br />
                {party.city}
              </div>
              <a
                aria-label="Get directions"
                title="Get directions"
                target="_blank"
                rel="noreferrer"
                href={maps}
                className="round"
              >
                <ArrowUpRight size={22} />
              </a>
            </div>
          </div>
          {party.swiggyUrl && (
            <a
              className="share swiggy"
              href={party.swiggyUrl}
              target="_blank"
              rel="noreferrer"
            >
              <Bike size={19} />
              Open address in Swiggy
            </a>
          )}
          <Description text={party.message} />
          {party.playlist && going && (
            <button className="share swiggy" onClick={() => open("songs")}>
              <Music size={18} />
              Party playlist
            </button>
          )}
          <div className="action">
            {!loaded && error ? (
              <button className="primary" onClick={load}>
                Retry loading RSVP
              </button>
            ) : (
              <button
                className="primary"
                disabled={!loaded || (!reply && closed)}
                onClick={() => open(reply ? "receipt" : "form")}
              >
                {!loaded
                  ? "Loading…"
                  : reply
                    ? "View my RSVP"
                    : closed
                      ? "RSVPs closed"
                      : "RSVP now"}
                <ArrowRight />
              </button>
            )}
            <small>
              {reply
                ? "Your response · " + reply.answer
                : closed
                  ? "This event is no longer accepting replies."
                  : "Please RSVP by " + party.deadlineText}
            </small>
          </div>
          <div role="status">
            {!loaded && error}
            {notice === "Calendar file downloaded." && notice}
          </div>
        </section>
      </main>
      <dialog
        ref={dialog}
        aria-labelledby="heading"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClick={(e) => {
          if (e.target === dialog.current && !busy) dialog.current.close();
        }}
      >
        <article>
          <button
            className="close round"
            aria-label="Close"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
          {(screen === "login" || screen === "register") && (
            <form key={screen} onSubmit={submit}>
              <h2 id="heading" tabIndex={-1}>
                {screen === "login" ? "Welcome back" : "Create an account"}
              </h2>
              <p>
                {screen === "login"
                  ? "Log in with your phone number and password."
                  : "Save your details for next time and access your RSVPs on another device."}
              </p>
              {screen === "register" && (
                <label>
                  Your name
                  <input
                    required
                    name="name"
                    autoComplete="name"
                    maxLength={60}
                    defaultValue={reply?.name}
                  />
                </label>
              )}
              <label>
                Phone number
                <span className="phone">
                  +91
                  <input
                    type="tel"
                    required
                    name="phone"
                    autoComplete="username"
                    readOnly={screen === "register" && !!reply}
                    defaultValue={reply?.phone}
                  />
                </span>
              </label>
              <label>
                Password
                <input
                  name="password"
                  required
                  type="password"
                  minLength={10}
                  maxLength={128}
                  autoComplete={
                    screen === "login" ? "current-password" : "new-password"
                  }
                />
              </label>
              {screen === "register" && (
                <small>Use at least 10 characters.</small>
              )}
              <button disabled={busy} className="primary">
                {busy
                  ? "One moment…"
                  : screen === "login"
                    ? "Log in"
                    : "Create account"}
              </button>
              <button
                type="button"
                className="text"
                onClick={() => open(screen === "login" ? "register" : "login")}
              >
                {screen === "login" ? "Create an account" : "I have an account"}
              </button>
            </form>
          )}
          {screen === "form" && (
            <form onSubmit={submit}>
              <h2 id="heading" tabIndex={-1}>
                {reply ? "Change your RSVP" : "Can you make it?"}
              </h2>
              <fieldset>
                <legend className="sr">Your response</legend>
                {options.map((o) => (
                  <label key={o}>
                    <input
                      type="radio"
                      name="response"
                      checked={choice === o}
                      onChange={() => choose(o)}
                    />
                    {o}
                  </label>
                ))}
              </fieldset>
              <label>
                Your name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  pattern=".*\S.*"
                  maxLength={60}
                  defaultValue={reply?.name ?? account?.name}
                  placeholder="Full name"
                />
              </label>
              <label>
                Phone number
                <span className="phone">
                  +91
                  <input
                    type="tel"
                    name="phone"
                    required
                    autoComplete="tel-national"
                    placeholder="10-digit mobile number"
                    readOnly={!!account}
                    defaultValue={reply?.phone ?? account?.phone}
                  />
                </span>
              </label>
              <small>
                Your number stays off the invitation and anything you share.
              </small>
              <label>
                Invited by (optional)
                <input
                  name="invitedBy"
                  maxLength={60}
                  autoComplete="off"
                  placeholder="Who invited you?"
                  defaultValue={reply?.invitedBy}
                />
              </label>
              <Questions
                questions={party.questions}
                answers={answers}
                change={setAnswers}
                declined={choice === "Can't make it"}
              />
              {choice === "Going" &&
                (reply?.extra ? (
                  <label className="privacy">
                    <input type="checkbox" name="releaseExtra" />
                    Release my extra spot so my friend can RSVP separately
                  </label>
                ) : (
                  <div className="friend">
                    <span>
                      Bringing a friend?<small>They'll RSVP separately.</small>
                    </span>
                    <button
                      type="button"
                      className="share"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(url);
                          notify("Invite link copied.");
                        } catch {
                          setError("Copy the invitation link below.");
                          notify(url);
                        }
                      }}
                    >
                      <Copy size={16} />
                      Copy invite link
                    </button>
                  </div>
                ))}
              <button className="primary" disabled={busy}>
                {busy ? "Saving…" : reply ? "Update RSVP" : "Confirm RSVP"}
                <Check />
              </button>
            </form>
          )}
          {screen === "receipt" && reply && (
            <>
              <h2 id="heading" tabIndex={-1}>
                {going
                  ? "You're on the list!"
                  : reply.answer === "Maybe"
                    ? "You're a maybe"
                    : "We'll miss you!"}
              </h2>
              {going ? (
                <>
                  <div ref={card} className="ticket">
                    <div
                      className="strip"
                      style={
                        party.poster
                          ? {
                              backgroundImage: `url("${posterUrl(party.poster)}")`,
                            }
                          : undefined
                      }
                    />
                    <div className="stub">
                      <b>SCENE • I'M GOING</b>
                    </div>
                    <h3>{party.title}</h3>
                    <div>
                      {party.date}
                      <br />
                      {party.time}
                      <br />
                      {hidden ? "" : party.venue + ", " + party.city}
                    </div>
                    <div className="name">
                      {hidden ? "See you there!" : reply.name}
                      {!hidden && reply.extra && <small>+1 guest</small>}
                    </div>
                    {party.teams && !party.undercover && isSuit(reply.suit) && (
                      <div className="side">
                        <SuitIcon suit={reply.suit} size={44} />
                        Team {suits[reply.suit].label}
                      </div>
                    )}
                  </div>
                  <label className="privacy">
                    <input
                      type="checkbox"
                      checked={hidden}
                      onChange={(e) => hide(e.target.checked)}
                    />
                    Hide personal details for sharing
                  </label>
                  <button className="primary" disabled={busy} onClick={save}>
                    <Download size={19} />
                    {busy ? "Preparing…" : "Download to share"}
                  </button>
                </>
              ) : (
                <p>
                  Thanks, <b>{reply.name}</b>. Your reply is saved as "
                  {reply.answer}".
                </p>
              )}
              {party.playlist && going && (
                <button
                  disabled={busy}
                  className="share friend-link"
                  onClick={() => open("songs")}
                >
                  <Music size={17} />
                  Add songs to the playlist
                </button>
              )}
              {going && !closed && !reply.extra && (
                <button
                  disabled={busy}
                  className="share friend-link"
                  onClick={() => open("share")}
                >
                  <Share2 size={17} />
                  Invite a friend
                </button>
              )}
              {!account && (
                <button
                  className="text register"
                  onClick={() => open("register")}
                >
                  Save details for next time <ArrowRight size={16} />
                </button>
              )}
              {!closed && (
                <button
                  className="text"
                  disabled={busy}
                  onClick={() => open("form")}
                >
                  Change RSVP
                </button>
              )}
            </>
          )}
          {screen === "songs" && (
            <>
              <h2 id="heading" tabIndex={-1}>
                Party playlist
              </h2>
              <Playlist party={party.id} />
              <button className="text" onClick={() => open("receipt")}>
                Back to my RSVP
              </button>
            </>
          )}
          {screen === "share" && (
            <>
              <h2 id="heading" tabIndex={-1}>
                Share invite
              </h2>
              <p>Send this link to a friend so they can RSVP for themselves.</p>
              <input
                readOnly
                aria-label="Invitation link"
                value={url}
                onFocus={(e) => e.target.select()}
              />
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    notify("Link copied.");
                  } catch {
                    setError("Select the link above to copy it.");
                  }
                }}
              >
                <Copy size={19} />
                Copy link
              </button>
              <a
                className="text"
                target="_blank"
                rel="noreferrer"
                href={
                  "https://wa.me/?text=" +
                  encodeURIComponent(
                    party.title + " · " + party.date + " " + url,
                  )
                }
              >
                <MessageCircle size={18} />
                WhatsApp
              </a>
              {reply && (
                <button className="text" onClick={() => open("receipt")}>
                  Back to my RSVP
                </button>
              )}
              {url && !!navigator.share && (
                <button
                  className="text"
                  onClick={() =>
                    navigator.share({ url, title: party.title }).catch(() => {})
                  }
                >
                  <Send size={18} />
                  More options
                </button>
              )}
            </>
          )}
          <div role="alert">{error}</div>
          <div role="status">{notice}</div>
        </article>
      </dialog>
    </>
  );
}
