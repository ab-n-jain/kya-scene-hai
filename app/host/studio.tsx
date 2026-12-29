"use client";
import { useState, useEffect, FormEvent } from "react";
import {
  isMapsLink,
  blank,
  Hosted,
  Draft,
  display,
  instant,
  options,
} from "../event";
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
} from "lucide-react";
import "./studio.css";

type Account = { name: string; phone: string };
const endpoint = "/api/rsvp?host";
function state(e: Hosted) {
  if (e.status === "draft") return "Drafts";
  if (e.status === "cancelled") return "Cancelled";
  return Date.parse(instant(e.until || e.when)) + (e.until ? 0 : 10800000) <
    Date.now()
    ? "Past"
    : "Upcoming";
}
const guests = (e: Hosted) =>
  e.guests.reduce(
    (n, g) => n + (g.answer === "Going" ? 1 + Number(g.extra) : 0),
    0,
  );
export default function Studio() {
  const [account, user] = useState<Account | null>(null);
  const [events, list] = useState<Hosted[]>([]);
  const [id, select] = useState("");
  const current = events.find((e) => e.id === id);
  const [draft, edit] = useState<Draft | null>(null);
  const [showEnd, setShowEnd] = useState(false);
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
  // Keep unfinished drafts in this tab only. Published edits require explicit saving.
  const recoveryKey = account ? "scene-unsaved-" + account.phone : "";
  useEffect(() => {
    if (!recoveryKey || !draft || current?.status === "published") return;
    try {
      sessionStorage.setItem(recoveryKey, JSON.stringify({ id, draft }));
    } catch {}
  }, [draft, id, recoveryKey, current]);
  function forget() {
    try {
      sessionStorage.removeItem(recoveryKey);
    } catch {}
  }
  function reset() {
    select("");
    edit(null);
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
    setShowEnd(Boolean(details.until));
    warn("");
    notice("");
    window.scrollTo(0, 0);
  }
  const feedback = (
    <>
      <div role="alert">{error}</div>
      <div role="status">{note || (busy ? "Working…" : "")}</div>
    </>
  );
  const visible = events.filter((e) => filter === "All" || state(e) === filter);
  const rows = current?.guests.filter(
    (g) =>
      (!answer || answer === g.answer) &&
      (g.name + " " + g.phone + " " + g.invitedBy)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function field(
    key: Exclude<keyof Draft, "message">,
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
          maxLength={key === "mapsUrl" ? 4096 : 100}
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
      <header>
        <a href="/" className="logo">
          scene*
        </a>
        <a href="/" className="sample">
          Sample invite
        </a>
        {account && (
          <button
            className="share"
            disabled={busy}
            onClick={() => run({ action: "logout" })}
          >
            Log out
          </button>
        )}
      </header>
      <main>
        {loading ? (
          <p role="status">Opening your scenes…</p>
        ) : !account ? (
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
                  save("publish");
                }}
              >
                <h1>{id ? "Edit scene" : "Create a scene"}</h1>
                <a className="jump" href="#preview">
                  See preview ↓
                </a>
                {field("title", "Party name", "text", "Saturday Night Social")}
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
                <label>
                  Note to guests
                  <textarea
                    rows={3}
                    placeholder="What should your friends know?"
                    maxLength={500}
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
                  Anyone with access to the invitation link can see the address.
                  Only you can see the guest list.
                </p>
                {feedback}
                <div className="controls">
                  {current?.status !== "published" && (
                    <button
                      disabled={busy}
                      type="button"
                      className="share"
                      onClick={() => save("draft")}
                    >
                      Save draft
                    </button>
                  )}
                  <button className="primary" disabled={busy}>
                    {current?.status === "published"
                      ? "Save changes"
                      : "Publish invite"}
                    <ArrowRight size={19} />
                  </button>
                </div>
              </form>
              <aside id="preview">
                <div className="script">Live preview</div>
                <div className="paper">
                  <img src="/cheers.png" alt="" />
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
                  <div>{draft.message}</div>
                </div>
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
              <img src="/cheers.png" alt="" />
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
                        <br />
                        +91 {g.phone}
                        {g.invitedBy && (
                          <div className="inviter">
                            Invited by {g.invitedBy}
                          </div>
                        )}
                      </div>
                      {g.answer}
                    </div>
                  ))
                )}
              </>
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
            {!events.length ? (
              <div className="empty">
                <img src="/cheers.png" alt="" />
                <h2>Who's coming over?</h2>
                <p>
                  Create your first invite, then keep track of replies here.
                </p>
              </div>
            ) : (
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
                    <img src="/cheers.png" alt="" />
                    <span>
                      <small>{e.status === "draft" ? "Draft" : state(e)}</small>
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
            )}
          </>
        )}
      </main>
    </div>
  );
}
