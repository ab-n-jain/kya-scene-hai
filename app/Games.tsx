"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, Joystick } from "lucide-react";
import { Party, Reply, shortTitle } from "./event";
import Header, { SuitIcon } from "./Header";
import { isSuit, suits } from "./suits";
export default function Games({ party }: { party: Party }) {
  const [me, setMe] = useState<{
    account: { name: string } | null;
    reply: Reply | null;
    suit: string;
  } | null>(null);
  useEffect(() => {
    fetch("/api/rsvp?event=" + party.id)
      .then((r) => (r.ok ? r.json() : null))
      .then(setMe)
      .catch(() => {});
  }, [party.id]);
  const team = party.teams && me?.reply?.answer === "Going" && me.reply.suit;
  return (
    <>
      <Header
        suit={me?.suit}
        name={me?.account?.name || me?.reply?.name}
        games={party.id}
      >
        <a href="/host">My scenes</a>
      </Header>
      <main className="games">
        <a className="back" href={"/invite/" + party.id}>
          <ArrowLeft size={18} />
          Back to the invite
        </a>
        <div className="script">{shortTitle(party.title)}</div>
        <h1>Party games</h1>
        {isSuit(team) && (
          <div className="side">
            <SuitIcon suit={team} size={44} />
            You're on Team {suits[team].label}
          </div>
        )}
        <div className="soon">
          <Joystick size={40} />
          <p>No games here yet. Check back closer to the party.</p>
        </div>
      </main>
    </>
  );
}
