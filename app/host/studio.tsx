"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import {
  isMapsLink,
  isSwiggyLink,
  findLink,
  blank,
  Hosted,
  Draft,
  display,
  gamesUrl,
  Ongoing,
  options,
  over,
  instant,
  posterUrl,
  prompts,
  MAX_OPTIONS,
  Question,
} from "../event";
import { preparePoster } from "../poster";
import Questions from "../Questions";
import Description from "../Description";
import Playlist from "../Playlist";
import Header, { SuitIcon } from "../Header";
import Deck, { Problem } from "../Deck";
import { isSuit, suitNames, suits } from "../suits";
import {
  Plus,
  ArrowRight,
  ArrowLeft,
  CalendarDays,
  MapPin,
  Copy,
  ExternalLink,
  RefreshCw,
  Pencil,
  Users,
  Trash2,
  ImagePlus,
  Joystick,
  Bike,
  X,
} from "lucide-react";
import "./studio.css";

type Account = { name: string; phone: string; suit: string };
const endpoint = "/api/rsvp?host";
function state(e: Hosted) {
  if (e.status === "draft") return "Drafts";
  if (e.status === "cancelled") return "Cancelled";
  return over(e) ? "Past" : "Upcoming";
}
const guests = (e: Hosted) =>
  e.guests.reduce(
    (n, g) => n + (g.answer === "Going" ? 1 + Number(g.extra) : 0),
    0,
  );
export default function Studio() {
  const [account, user] = useState<Account | null>(null);
  const [events, list] = useState<Hosted[]>([]);
  const [parties, setParties] = useState<Ongoing[]>([]);
  const [id, select] = useState("");
  const current = events.find((e) => e.id === id);
  const [draft, edit] = useState<Draft | null>(null);
  const [showEnd, setShowEnd] = useState(false);
  const [asking, setAsking] = useState(false);
  const [recovering, recover] = useState(false);
  const [visiblePassword, reveal] = useState(false);
  const [signup, toggle] = useState(false);
  const [filter, tab] = useState("All");
  const [search, find] = useState("");
  const [answer, filterBy] = useState("");
  const [error, warn] = useState("");
  const [note, notice] = useState("");
  const [loading, wait] = useState(true);
  const [busy, lock] = useState(false);
  const [dealing, deal] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // Keep unfinished drafts in this tab only. Published edits require explicit saving.
  const recoveryKey = account ? "scene-unsaved-" + account.phone : "";
  useEffect(() => {
    if (!recoveryKey || !draft || current?.status === "published") return;
    try {
      sessionStorage.setItem(
        recoveryKey,
        JSON.stringify({ id, draft, asking }),
      );
    } catch {}
  }, [draft, id, asking, recoveryKey, current]);
  function forget() {
    try {
      sessionStorage.removeItem(recoveryKey);
    } catch {}
  }
  function reset() {
    select("");
    edit(null);
    setAsking(false);
    tab("All");
    find("");
    filterBy("");
    warn("");
    notice("");
    window.scrollTo(0, 0);
  }
  async function run(body?: Record<string, unknown>, expectSession = false) {
    lock(true);
    warn("");
    notice("");
    try {
      const r = await fetch(
        endpoint,
        body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {},
      );
      const data = await r.json();
      if (!r.ok) {
        warn(data.error);
        return;
      }
      if (body?.action) {
        forget();
        reset();
        toggle(false);
        recover(false);
        reveal(false);
        await run(undefined, body.action !== "logout");
        return;
      }
      if (expectSession && !data.account) {
        warn(
          "Your browser didn't keep the session. Open the preview in a new tab, allow cookies and log in.",
        );
        return;
      }
      user(data.account);
      list(data.events);
      setParties(data.parties);
      if (data.account && !body && !account) {
        try {
          const saved = JSON.parse(
            sessionStorage.getItem("scene-unsaved-" + data.account.phone) ||
              "null",
          );
          if (
            saved?.draft &&
            (!saved.id ||
              data.events.some(
                (item: Hosted) =>
                  item.id === saved.id && item.status === "draft",
              ))
          ) {
            select(saved.id);
            edit({ ...blank, ...saved.draft });
            setShowEnd(Boolean(saved.draft.until));
            setAsking(Boolean(saved.asking));
            notice("Restored your unfinished draft from this tab.");
          }
        } catch {}
      }
      if (body?.manage) {
        forget();
        reset();
        if (body.manage === "publish" || body.manage === "draft") {
          select(id || data.events[0].id);
          notice(
            body.manage === "draft"
              ? "Draft saved. Only you can see it."
              : "Your invitation is live in this workspace.",
          );
        }
      }
    } catch {
      warn("Couldn't reach Scene. Please try again.");
    } finally {
      wait(false);
      lock(false);
    }
  }
  useEffect(() => {
    run();
  }, []);
  function auth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    run({
      ...Object.fromEntries(new FormData(e.currentTarget)),
      action: recovering ? "recover" : signup ? "register" : "login",
    });
  }
  async function saveSuit(suit: string): Promise<Problem | undefined> {
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "suit", suit }),
      });
      const data = await r.json();
      if (!r.ok) return data;
      user((a) => a && { ...a, suit: data.suit });
    } catch {
      return {
        error: "Couldn't save your suit. Check your connection and try again.",
      };
    }
  }
  async function pickPoster(file?: File) {
    if (!file) return;
    lock(true);
    warn("");
    notice("");
    try {
      const poster = await preparePoster(file);
      edit((d) => d && { ...d, poster });
      notice("Poster added. Save or publish to keep it.");
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function save(manage: string) {
    if (
      (manage === "cancel" || manage === "delete") &&
      !window.confirm(
        manage === "cancel"
          ? "Cancel this party? Guests will see a cancellation notice."
          : "Delete this scene and all its RSVPs permanently?",
      )
    )
      return;
    if (draft && showEnd && !draft.until) {
      warn("Choose an end time or switch it off.");
      return;
    }
    run({ id, manage, details: draft });
  }
  function start(d: Draft) {
    const details = { ...blank };
    for (const key of Object.keys(blank))
      Object.assign(details, { [key]: d[key as keyof Draft] });
    edit(details);
    setAsking(false);
    setShowEnd(Boolean(details.until));
    warn("");
    notice("");
    window.scrollTo(0, 0);
  }
  function turn(next: boolean) {
    warn("");
    notice("");
    if (next && draft) {
      if (
        ![draft.title, draft.host, draft.when, draft.venue, draft.city].every(
          (v) => v.trim(),
        )
      )
        return warn(
          "Add a name, host, start time, venue and city first, or save a draft.",
        );
      if (showEnd && !draft.until)
        return warn("Choose an end time or switch it off.");
    }
    setAsking(next);
    window.scrollTo(0, 0);
  }
  function ask(key: Question, value: { on?: boolean; options?: string[] }) {
    if (!draft) return;
    const questions = draft.questions;
    edit({
      ...draft,
      questions: { ...questions, [key]: { ...questions[key], ...value } },
    });
  }
  function choices(key: "food" | "drink") {
    // Saving removes blank options, so always offer at least one field.
    const saved = draft!.questions[key].options;
    const list = saved.length ? saved : [""];
    return (
      <div className="choices">
        {list.map((option, i) => (
          <div className="choice" key={i}>
            <input
              aria-label={prompts[key] + " option " + (i + 1)}
              autoFocus={i > 0 && !option}
              maxLength={40}
              placeholder={
                key === "food" ? "e.g. Vegetarian" : "e.g. Mocktails"
              }
              value={option}
              onChange={(e) =>
                ask(key, {
                  options: list.map((o, n) => (n === i ? e.target.value : o)),
                })
              }
            />
            {list.length > 1 && (
              <button
                type="button"
                className="round"
                aria-label={"Remove option " + (i + 1)}
                onClick={() =>
                  ask(key, { options: list.filter((_, n) => n !== i) })
                }
              >
                <X size={18} />
              </button>
            )}
          </div>
        ))}
        {list.length < MAX_OPTIONS && (
          <button
            type="button"
            className="round"
            aria-label={"Add an option to " + prompts[key]}
            title="Add option"
            onClick={() => ask(key, { options: [...list, ""] })}
          >
            <Plus size={20} />
          </button>
        )}
      </div>
    );
  }
  const feedback = (
    <>
      <div role="alert">{error}</div>
      <div role="status">{note || (busy ? "Working…" : "")}</div>
    </>
  );
  // The next party opens the page, along with any others they're going to.
  const featured = parties.filter((p, i) => !i || !p.hosting);
  const others = events.filter((e) => !featured.some((p) => p.id === e.id));
  const visible = others.filter((e) => filter === "All" || state(e) === filter);
  const now = featured.map((p) => {
    const mine = events.find((e) => e.id === p.id);
    return (
      <section className="now" key={p.id} aria-label={p.title}>
        <img src={posterUrl(p.poster)} alt="" />
        <div>
          <div className="script">
            {Date.parse(instant(p.when)) <= Date.now()
              ? "Happening now"
              : "Coming up"}
          </div>
          <h2>{p.title}</h2>
          <p>
            {display(p.when, true)} IST · {p.venue}, {p.city}
          </p>
          <p>
            {mine
              ? `You're hosting · ${guests(mine)} of ${mine.capacity} going`
              : p.answer === "Going"
                ? "You're going"
                : "You're a maybe"}
          </p>
          <div className="controls">
            {mine ? (
              <button
                className="primary"
                onClick={() => {
                  select(p.id);
                  window.scrollTo(0, 0);
                }}
              >
                Manage party <ArrowRight size={18} />
              </button>
            ) : (
              <a className="primary" href={"/invite/" + p.id}>
                Open invite <ArrowRight size={18} />
              </a>
            )}
            <a className="share" href={gamesUrl(p)}>
              <Joystick size={18} />
              Party games
            </a>
          </div>
        </div>
      </section>
    );
  });
  const rows = current?.guests.filter(
    (g) =>
      (!answer || answer === g.answer) &&
      (g.name + " " + g.phone + " " + g.invitedBy)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function field(
    key: Exclude<
      keyof Draft,
      "message" | "poster" | "questions" | "teams" | "playlist" | "undercover"
    >,
    label: string,
    type = "text",
    placeholder = "",
  ) {
    if (!draft) return null;
    return (
      <label>
        {label}
        <input
          type={type}
          value={draft[key] || ""}
          min={type === "number" ? 1 : undefined}
          max={type === "number" ? 10000 : undefined}
          maxLength={type === "url" ? 4096 : 100}
          onPaste={(e) => {
            const link =
              type === "url" && findLink(e.clipboardData.getData("text"));
            if (!link) return;
            e.preventDefault();
            edit({ ...draft, [key]: link });
          }}
          placeholder={placeholder}
          onChange={(e) =>
            edit({
              ...draft,
              [key]:
                type === "number" ? Number(e.target.value) : e.target.value,
            })
          }
        />
      </label>
    );
  }
  return (
    <div className="studio">
      <Header suit={account?.suit} name={account?.name}>
        {account && (
          <>
            {!account.suit && (
              <button onClick={() => deal(true)}>Pick your suit</button>
            )}
            <button disabled={busy} onClick={() => run({ action: "logout" })}>
              Log out
            </button>
          </>
        )}
      </Header>
      {dealing && (
        <Deck
          poster={posterUrl("")}
          save={saveSuit}
          finish="Back to my scenes"
          done={() => deal(false)}
        />
      )}
      <main>
        {loading ? (
          <p role="status">Opening your scenes…</p>
        ) : !account ? (
          <>
            {now}
            <div className="spread">
              <div className="art">
                <img src="/cheers.png" alt="Two cocktails raised in a toast" />
              </div>
              <form
                onSubmit={auth}
                key={recovering ? "recover" : "auth"}
                method="post"
              >
                <div className="script">Host a scene</div>
                <h1>
                  {recovering
                    ? "Reset password"
                    : signup
                      ? "Start planning"
                      : "Welcome back"}
                </h1>
                <p>
                  {recovering
                    ? "Use the one-time code from your private Scene workspace. Your events and guest lists will stay in place."
                    : signup
                      ? "Set a password to save your parties and guest lists."
                      : "Log in to create a party or check who's coming."}
                </p>
                {signup && (
                  <label>
                    Your name
                    <input
                      autoComplete="name"
                      name="name"
                      maxLength={60}
                      required
                    />
                  </label>
                )}
                {recovering ? (
                  <label>
                    Recovery code
                    <input
                      required
                      autoComplete="one-time-code"
                      name="code"
                      spellCheck={false}
                    />
                  </label>
                ) : (
                  <label>
                    Phone number
                    <span className="phone">
                      +91
                      <input
                        required
                        type="tel"
                        name="phone"
                        autoComplete="username"
                        placeholder="10-digit mobile number"
                      />
                    </span>
                  </label>
                )}
                <label>
                  {recovering ? "New password" : "Password"}
                  <input
                    required
                    type={visiblePassword ? "text" : "password"}
                    name="password"
                    minLength={10}
                    maxLength={128}
                    placeholder="At least 10 characters"
                    autoComplete={
                      signup || recovering ? "new-password" : "current-password"
                    }
                  />
                </label>
                {recovering && (
                  <label>
                    Confirm new password
                    <input
                      name="confirm"
                      required
                      minLength={10}
                      maxLength={128}
                      type={visiblePassword ? "text" : "password"}
                      autoComplete="new-password"
                    />
                  </label>
                )}
                <div className="auth-tools">
                  <label className="privacy">
                    <input
                      type="checkbox"
                      checked={visiblePassword}
                      onChange={(e) => reveal(e.target.checked)}
                    />
                    Show password
                  </label>
                  {!recovering && !signup && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        warn("");
                        recover(true);
                        reveal(false);
                      }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                {feedback}
                <button className="primary" disabled={busy}>
                  {recovering
                    ? "Reset and log in"
                    : signup
                      ? "Create account"
                      : "Log in"}
                  <ArrowRight />
                </button>
                <button
                  type="button"
                  className="text"
                  onClick={() => {
                    if (recovering) recover(false);
                    else toggle(!signup);
                    reveal(false);
                    warn("");
                  }}
                >
                  {recovering
                    ? "Back to login"
                    : signup
                      ? "I already have an account"
                      : "Create an account"}
                </button>
              </form>
            </div>
          </>
        ) : draft ? (
          <>
            <button
              className="back"
              onClick={() => {
                if (
                  confirm("Leave the editor? Unsaved changes will be lost.")
                ) {
                  forget();
                  reset();
                }
              }}
            >
              <ArrowLeft size={18} />
              My scenes
            </button>
            <div className="editor" id="edit">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (asking) save("publish");
                  else turn(true);
                }}
              >
                <h1>
                  {asking
                    ? "Guest questions"
                    : id
                      ? "Edit scene"
                      : "Create a scene"}
                </h1>
                <p className="hint step">Page {asking ? 2 : 1} of 2</p>
                <a className="jump" href="#preview">
                  See preview ↓
                </a>
                {asking ? (
                  <>
                    <p className="hint">
                      Switch on what you want to ask. Guests see it when they
                      RSVP, and every answer is optional.
                    </p>
                    {(Object.keys(prompts) as Question[]).map((key) => (
                      <div className="ask" key={key}>
                        <label className="end-toggle">
                          <span>
                            {prompts[key]}
                            {key !== "food" && key !== "drink" && (
                              <small>Guests type their own answer</small>
                            )}
                          </span>
                          <input
                            role="switch"
                            type="checkbox"
                            aria-label={prompts[key]}
                            checked={draft.questions[key].on}
                            onChange={(e) => ask(key, { on: e.target.checked })}
                          />
                        </label>
                        {(key === "food" || key === "drink") &&
                          draft.questions[key].on &&
                          choices(key)}
                      </div>
                    ))}
                    <div className="ask">
                      <label className="end-toggle">
                        <span>
                          Card teams
                          <small>
                            Guests who are going pick a suit card, which splits
                            them into four even teams
                          </small>
                        </span>
                        <input
                          role="switch"
                          type="checkbox"
                          aria-label="Card teams"
                          checked={Boolean(draft.teams || draft.undercover)}
                          disabled={Boolean(draft.undercover)}
                          onChange={(e) =>
                            edit({ ...draft, teams: e.target.checked })
                          }
                        />
                      </label>
                    </div>
                    <div className="ask">
                      <label className="end-toggle">
                        <span>
                          Undercover game
                          <small>
                            A secret mission game for the night. It uses card
                            teams and keeps everyone's suit hidden
                          </small>
                        </span>
                        <input
                          role="switch"
                          type="checkbox"
                          aria-label="Undercover game"
                          checked={Boolean(draft.undercover)}
                          onChange={(e) =>
                            edit({
                              ...draft,
                              undercover: e.target.checked,
                              teams: e.target.checked || draft.teams,
                            })
                          }
                        />
                      </label>
                    </div>
                    <div className="ask">
                      <label className="end-toggle">
                        <span>
                          Party playlist
                          <small>
                            Guests who are going search YouTube and add up to 5
                            songs each
                          </small>
                        </span>
                        <input
                          role="switch"
                          type="checkbox"
                          aria-label="Party playlist"
                          checked={Boolean(draft.playlist)}
                          onChange={(e) =>
                            edit({ ...draft, playlist: e.target.checked })
                          }
                        />
                      </label>
                    </div>
                  </>
                ) : (
                  <>
                    {field(
                      "title",
                      "Party name",
                      "text",
                      "Saturday Night Social",
                    )}
                    <div className="poster-tools">
                      <input
                        ref={picker}
                        hidden
                        type="file"
                        accept="image/*"
                        aria-label="Poster image"
                        onChange={(e) => {
                          pickPoster(e.target.files?.[0]);
                          // Lets the same file be picked again after removing it.
                          e.target.value = "";
                        }}
                      />
                      {draft.poster && (
                        <img src={posterUrl(draft.poster)} alt="" />
                      )}
                      <button
                        type="button"
                        className="share"
                        disabled={busy}
                        onClick={() => picker.current?.click()}
                      >
                        <ImagePlus size={17} />
                        {draft.poster ? "Change poster" : "Upload poster"}
                      </button>
                      {draft.poster && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            edit({ ...draft, poster: "" });
                            notice("");
                          }}
                        >
                          Remove poster
                        </button>
                      )}
                    </div>
                    {field("host", "Hosted by")}
                    {field("when", "Starts (IST)", "datetime-local")}
                    <label className="end-toggle">
                      Add end time
                      <input
                        role="switch"
                        type="checkbox"
                        checked={showEnd}
                        onChange={(e) => {
                          setShowEnd(e.target.checked);
                          warn("");
                          if (!e.target.checked) edit({ ...draft, until: "" });
                        }}
                      />
                    </label>
                    {showEnd && field("until", "Ends (IST)", "datetime-local")}
                    <div className="pair">
                      {field("venue", "Venue or address", "text", "The Loft")}
                      {field("city", "City", "text", "Mumbai")}
                    </div>
                    {field(
                      "mapsUrl",
                      "Google Maps link (optional)",
                      "url",
                      "https://maps.app.goo.gl/…",
                    )}
                    {draft.mapsUrl && !isMapsLink(draft.mapsUrl.trim()) && (
                      <small role="alert">
                        Use a link copied from Google Maps.
                      </small>
                    )}
                    {field(
                      "swiggyUrl",
                      "Swiggy address link (optional)",
                      "url",
                      "Paste from Swiggy",
                    )}
                    {draft.swiggyUrl &&
                      !isSwiggyLink(draft.swiggyUrl.trim()) && (
                        <small role="alert">
                          Use a link shared from Swiggy.
                        </small>
                      )}
                    <p className="hint">
                      In Swiggy, open your saved addresses, share the party
                      address and paste it here. Guests get a button to order
                      food to it.
                    </p>
                    <label>
                      Note to guests
                      <textarea
                        rows={3}
                        placeholder="What should your friends know?"
                        maxLength={1000}
                        value={draft.message}
                        onChange={(e) =>
                          edit({ ...draft, message: e.target.value })
                        }
                      />
                    </label>
                    <h2>RSVP settings</h2>
                    {field("capacity", "Capacity", "number")}
                    {field(
                      "deadline",
                      "RSVP deadline (defaults to start, IST)",
                      "datetime-local",
                    )}
                    <p className="hint">
                      Guests can share the invite. Each person RSVPs separately.
                    </p>
                    <p className="hint">
                      Anyone with access to the invitation link can see the
                      address. Only you can see the guest list.
                    </p>
                  </>
                )}
                {feedback}
                <div className="controls">
                  {asking && (
                    <button
                      disabled={busy}
                      type="button"
                      className="share"
                      onClick={() => turn(false)}
                    >
                      <ArrowLeft size={18} />
                      Back
                    </button>
                  )}
                  {(current?.status !== "published" || !asking) && (
                    <button
                      disabled={busy}
                      type="button"
                      className="share"
                      onClick={() =>
                        save(
                          current?.status === "published" ? "publish" : "draft",
                        )
                      }
                    >
                      {current?.status === "published"
                        ? "Save changes"
                        : "Save draft"}
                    </button>
                  )}
                  <button className="primary" disabled={busy}>
                    {!asking
                      ? "Next"
                      : current?.status === "published"
                        ? "Save changes"
                        : "Publish invite"}
                    <ArrowRight size={19} />
                  </button>
                </div>
              </form>
              <aside id="preview">
                <div className="script">Live preview</div>
                {asking ? (
                  <div className="paper asked" inert>
                    {Object.values(draft.questions).some((q) => q.on) ? (
                      <Questions
                        questions={draft.questions}
                        answers={{}}
                        change={() => {}}
                      />
                    ) : (
                      "Questions you switch on appear here."
                    )}
                  </div>
                ) : (
                  <div className="paper">
                    <img src={posterUrl(draft.poster)} alt="" />
                    <h2>{draft.title || "Your party"}</h2>
                    Hosted by {draft.host || "you"}
                    <p>
                      <CalendarDays size={17} />{" "}
                      {display(draft.when, true) || "Date to come"} IST
                      {draft.until &&
                        " to " + display(draft.until, true) + " IST"}
                    </p>
                    <p>
                      <MapPin size={17} />{" "}
                      {[draft.venue, draft.city].filter(Boolean).join(", ") ||
                        "Location to come"}
                    </p>
                    {isMapsLink(draft.mapsUrl) && (
                      <a
                        className="map-test"
                        href={draft.mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open Google Maps <ExternalLink size={14} />
                      </a>
                    )}
                    {isSwiggyLink(draft.swiggyUrl) && (
                      <a
                        className="map-test"
                        href={draft.swiggyUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Bike size={16} /> Open address in Swiggy
                      </a>
                    )}
                    <Description text={draft.message} />
                  </div>
                )}
                <a className="jump" href="#edit">
                  Back to details ↑
                </a>
              </aside>
            </div>
          </>
        ) : current ? (
          <>
            <button className="back" onClick={reset}>
              <ArrowLeft size={18} />
              My scenes
            </button>
            <div className="summary">
              <img src={posterUrl(current.poster)} alt="" />
              <div>
                <div className="script">
                  {state(current) === "Drafts" ? "Draft" : state(current)}
                </div>
                <h1>{current.title}</h1>
                <p>
                  {display(current.when, true)} {current.when && "IST"} ·{" "}
                  {current.venue} {current.city}
                </p>
                <div className="controls">
                  {current.status !== "cancelled" && (
                    <button className="share" onClick={() => start(current)}>
                      <Pencil size={16} />
                      Edit scene
                    </button>
                  )}
                  {current.status === "published" && (
                    <>
                      <a
                        className="share"
                        href={"/invite/" + id}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View invite <ExternalLink size={16} />
                      </a>
                      <button
                        className="primary"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              location.origin + "/invite/" + id,
                            );
                            notice("Invitation link copied.");
                          } catch {
                            notice(location.origin + "/invite/" + id);
                          }
                        }}
                      >
                        <Copy size={16} />
                        Copy link
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
            {feedback}
            {current.status !== "draft" && (
              <>
                <div className="stats">
                  {[
                    [guests(current), "Attending"],
                    [
                      current.guests.filter((g) => g.answer === "Maybe").length,
                      "Maybe",
                    ],
                    [
                      current.guests.filter((g) => g.answer === options[2])
                        .length,
                      "Declined",
                    ],
                    [current.capacity - guests(current), "Spots left"],
                  ].map(([n, label]) => (
                    <div key={label}>
                      <b>{n}</b>
                      {label}
                    </div>
                  ))}
                </div>
                {current.undercover && current.status === "published" && (
                  <a
                    className="primary undercover-link"
                    href={"/host/undercover/" + current.id}
                  >
                    <Joystick size={19} />
                    Run Undercover
                  </a>
                )}
                {current.teams && (
                  <div className="teams" role="group" aria-label="Teams">
                    {suitNames.map((suit) => (
                      <span key={suit}>
                        <SuitIcon suit={suit} size={26} />
                        {suits[suit].label}{" "}
                        <b>
                          {current.guests.reduce(
                            (n, g) =>
                              g.suit === suit && g.answer === "Going"
                                ? n + 1 + Number(g.extra)
                                : n,
                            0,
                          )}
                        </b>
                      </span>
                    ))}
                  </div>
                )}
                <div className="row">
                  <h2>Guest list</h2>
                  <button
                    className="share"
                    disabled={busy}
                    onClick={() => run()}
                  >
                    <RefreshCw size={16} />
                    Refresh
                  </button>
                </div>
                <div className="controls">
                  <input
                    type="search"
                    aria-label="Search guests"
                    placeholder="Find a guest"
                    value={search}
                    onChange={(e) => find(e.target.value)}
                  />
                  <select
                    aria-label="Response"
                    value={answer}
                    onChange={(e) => filterBy(e.target.value)}
                  >
                    <option value="">All replies</option>
                    {options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </div>
                {!rows?.length ? (
                  <p>
                    {current.guests.length
                      ? "No matching guests."
                      : "No replies yet. Share the invite to get started."}
                  </p>
                ) : (
                  rows.map((g) => (
                    <div className="row guest" key={g.id}>
                      <div>
                        <strong>
                          {g.name}
                          {g.extra ? " +1" : ""}
                        </strong>
                        {current.teams &&
                          isSuit(g.suit) &&
                          g.answer === "Going" && (
                            <span className="team">
                              <SuitIcon suit={g.suit} size={22} />
                              {suits[g.suit].label}
                            </span>
                          )}
                        <br />
                        +91 {g.phone}
                        {g.invitedBy && (
                          <div className="inviter">
                            Invited by <b>{g.invitedBy}</b>
                          </div>
                        )}
                        {(Object.keys(prompts) as Question[]).map((key) => {
                          const said = g.answers[key];
                          return (
                            said && (
                              <div className="inviter" key={key}>
                                <b>{prompts[key]}</b>{" "}
                                {Array.isArray(said) ? said.join(", ") : said}
                              </div>
                            )
                          );
                        })}
                      </div>
                      {g.answer}
                    </div>
                  ))
                )}
              </>
            )}
            {current.playlist && current.status === "published" && (
              <section aria-labelledby="playlist">
                <h2 id="playlist">Party playlist</h2>
                <Playlist party={current.id} />
              </section>
            )}
            <div className="controls danger">
              {current.status === "published" && (
                <button disabled={busy} onClick={() => save("cancel")}>
                  Cancel party
                </button>
              )}
              <button disabled={busy} onClick={() => save("delete")}>
                <Trash2 size={15} />
                Delete scene
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="row">
              <div>
                <div className="script">Hey, {account.name.split(" ")[0]}!</div>
                <h1>My scenes</h1>
              </div>
              <button
                className="primary"
                onClick={() => start({ ...blank, host: account.name })}
              >
                <Plus />
                Create a scene
              </button>
            </div>
            {feedback}
            {now}
            {!events.length ? (
              <div className="empty">
                <img src="/cheers.png" alt="" />
                <h2>Who's coming over?</h2>
                <p>
                  Create your first invite, then keep track of replies here.
                </p>
              </div>
            ) : (
              others.length > 0 && (
                <>
                  <div className="controls tabs">
                    {["All", "Upcoming", "Drafts", "Past", "Cancelled"].map(
                      (t) => (
                        <button
                          aria-pressed={t === filter}
                          key={t}
                          onClick={() => tab(t)}
                        >
                          {t}
                        </button>
                      ),
                    )}
                  </div>
                  {!visible.length && <p>No scenes in this section.</p>}
                  {visible.map((e) => (
                    <button
                      key={e.id}
                      className="entry"
                      onClick={() => select(e.id)}
                    >
                      <img src={posterUrl(e.poster)} alt="" />
                      <span>
                        <small>
                          {e.status === "draft" ? "Draft" : state(e)}
                        </small>
                        <b>{e.title}</b>
                        {display(e.when, true) || "Date to come"}
                      </span>
                      <span>
                        <Users size={16} /> {guests(e)} / {e.capacity}
                      </span>
                      <ArrowRight />
                    </button>
                  ))}
                </>
              )
            )}
          </>
        )}
      </main>
    </div>
  );
}
