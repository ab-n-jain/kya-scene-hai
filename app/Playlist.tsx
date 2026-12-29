"use client";
import { FormEvent, useEffect, useState } from "react";
import { Check, ExternalLink, Play, Plus, Search, X } from "lucide-react";
import { Listed, Song, videoId } from "./songs";
type State = {
  songs: Listed[];
  canAdd: boolean;
  host: boolean;
  left: number | null;
  search: boolean;
};
function Row({
  song,
  children,
}: {
  song: Song & { by?: string };
  children?: any;
}) {
  return (
    <li className="song">
      <img
        src={`https://i.ytimg.com/vi/${song.video}/default.jpg`}
        width={60}
        height={45}
        alt=""
        loading="lazy"
      />
      <span>
        <b>{song.title}</b>
        <small>
          {song.channel}
          {song.by && " · Added by " + song.by}
        </small>
      </span>
      {children}
    </li>
  );
}
export default function Playlist({ party }: { party: string }) {
  const api = "/api/rsvp/songs?event=" + party;
  const [state, setState] = useState<State | null>(null);
  const [text, type] = useState("");
  const [results, show] = useState<Song[] | null>(null);
  const [error, setError] = useState("");
  const [note, notify] = useState("");
  const [busy, setBusy] = useState(false);
  // Fixed when playback starts, so new songs don't restart the music.
  const [playing, play] = useState("");
  async function run(body?: Record<string, unknown>) {
    setBusy(true);
    setError("");
    notify("");
    try {
      const r = await fetch(
        api,
        body && {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const data = await r.json();
      if (!r.ok) {
        setError(data.error);
        return;
      }
      if (data.songs) setState(data);
      return data;
    } catch {
      setError("Couldn't reach the playlist. Try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    run();
  }, [party]);
  async function add(video: string) {
    if (!(await run({ action: "add", video }))) return false;
    notify("Added to the playlist.");
    return true;
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (videoId(text)) {
      if (await add(text)) type("");
      return;
    }
    if (!state?.search) {
      setError("Paste a link to a song on YouTube or YouTube Music.");
      return;
    }
    const data = await run({ action: "search", query: text });
    if (data) show(data.results);
  }
  if (!state)
    return error ? (
      <>
        <div role="alert">{error}</div>
        <button className="text" onClick={() => run()}>
          Try again
        </button>
      </>
    ) : (
      <p role="status">Loading playlist…</p>
    );
  const { songs, left } = state;
  const added = new Set(songs.map((s) => s.video));
  const full = left !== null && left <= 0;
  return (
    <div className="playlist">
      {!state.canAdd ? (
        <p>RSVP as Going or Maybe to add songs.</p>
      ) : full ? (
        <p>You've added all your songs. Remove one to add another.</p>
      ) : (
        <form onSubmit={submit}>
          <label>
            {state.search
              ? "Search, or paste a YouTube link"
              : "Paste a YouTube link"}
            <span className="find">
              <input
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                maxLength={300}
                required
                placeholder={state.search ? "Song or artist" : "https://"}
                value={text}
                onChange={(e) => {
                  type(e.target.value);
                  show(null);
                }}
              />
              <button
                className="round"
                disabled={busy}
                aria-label={
                  videoId(text) || !state.search ? "Add song" : "Search songs"
                }
              >
                {videoId(text) || !state.search ? (
                  <Plus size={20} />
                ) : (
                  <Search size={19} />
                )}
              </button>
            </span>
          </label>
          {left !== null && (
            <small>
              You can add {left} {left < 5 ? "more " : ""}
              {left === 1 ? "song" : "songs"}.
            </small>
          )}
        </form>
      )}
      <div role="alert">{error}</div>
      <div role="status">{busy ? "Working…" : note}</div>
      {results && !full && (
        <>
          <h3>Results from YouTube</h3>
          {!results.length && <p>Nothing found. Try another search.</p>}
          <ul>
            {results.map((song) => (
              <Row key={song.video} song={song}>
                <button
                  className="round"
                  disabled={busy || added.has(song.video)}
                  aria-label={
                    (added.has(song.video) ? "Added " : "Add ") + song.title
                  }
                  onClick={() => add(song.video)}
                >
                  {added.has(song.video) ? (
                    <Check size={18} />
                  ) : (
                    <Plus size={20} />
                  )}
                </button>
              </Row>
            ))}
          </ul>
        </>
      )}
      <h3>
        {songs.length
          ? songs.length + (songs.length === 1 ? " song" : " songs")
          : "No songs yet"}
      </h3>
      {state.host &&
        !!songs.length &&
        (playing ? (
          <iframe
            title="Party playlist player"
            src={`https://www.youtube-nocookie.com/embed/${playing.split(",")[0]}?autoplay=1&playsinline=1&rel=0&playlist=${playing.split(",").slice(1).join(",")}`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button
            className="primary"
            onClick={() => play(songs.map((s) => s.video).join(","))}
          >
            <Play size={19} />
            Play playlist
          </button>
        ))}
      {playing && playing !== songs.map((s) => s.video).join(",") && (
        <button
          className="text"
          onClick={() => play(songs.map((s) => s.video).join(","))}
        >
          Restart with the latest songs
        </button>
      )}
      <ul>
        {songs.map((song) => (
          <Row key={song.video} song={song}>
            {state.host && (
              <a
                className="round"
                target="_blank"
                rel="noreferrer"
                aria-label={"Open " + song.title + " in YouTube Music"}
                href={"https://music.youtube.com/watch?v=" + song.video}
              >
                <ExternalLink size={16} />
              </a>
            )}
            {(state.host || song.mine) && (
              <button
                className="round"
                disabled={busy}
                aria-label={"Remove " + song.title}
                onClick={() => run({ action: "remove", video: song.video })}
              >
                <X size={18} />
              </button>
            )}
          </Row>
        ))}
      </ul>
    </div>
  );
}
