"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Joystick } from "lucide-react";
import { display, gamesUrl, Ongoing } from "../event";
import Header from "../Header";
type Me = {
  account: { name: string; suit: string } | null;
  parties: Ongoing[];
};
export default function AllGames() {
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/rsvp?host")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: Me) => {
        // With one party there's nothing to choose.
        if (data.parties.length === 1)
          location.replace(gamesUrl(data.parties[0]));
        else setMe(data);
      })
      .catch(() => setFailed(true));
  }, []);
  return (
    <>
      <Header suit={me?.account?.suit} name={me?.account?.name} games="all">
        <a href="/host">My scenes</a>
      </Header>
      <main className="games">
        <a className="back" href="/">
          <ArrowLeft size={18} />
          Home
        </a>
        <h1>Party games</h1>
        {failed ? (
          <div className="soon" role="alert">
            <p>Couldn't find your party. Check your connection and reload.</p>
          </div>
        ) : !me ? (
          <p role="status">Finding your party…</p>
        ) : me.parties.length ? (
          <>
            <p>Which party are you playing at?</p>
            {me.parties.map((p) => (
              <a className="pick" key={p.id} href={gamesUrl(p)}>
                <span>
                  <strong>{p.title}</strong>
                  <small>{display(p.when, true)} IST</small>
                </span>
                <ArrowRight size={20} />
              </a>
            ))}
          </>
        ) : (
          <div className="soon">
            <Joystick size={40} />
            <p>
              Games show up here once you have a party. If you got an invite,
              open the link your host sent you and RSVP.
            </p>
            <a className="primary" href="/host">
              {me.account ? "Go to my scenes" : "Log in or host a scene"}
            </a>
          </div>
        )}
      </main>
    </>
  );
}
