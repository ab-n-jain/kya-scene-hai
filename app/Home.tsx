"use client";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import Header from "./Header";
import { Cards, useFan } from "./Deck";
const api = "/api/rsvp?host";
export default function Home() {
  const [account, setAccount] = useState<{ name: string; suit: string } | null>(
    null,
  );
  const open = useFan();
  useEffect(() => {
    fetch(api)
      .then((r) => r.json())
      .then((data) => setAccount(data.account))
      .catch(() => {});
  }, []);
  async function logout() {
    const r = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    }).catch(() => null);
    if (r?.ok) setAccount(null);
  }
  return (
    <>
      <Header suit={account?.suit} name={account?.name} games="all">
        <a href="/host">My scenes</a>
        {account ? (
          <button onClick={logout}>Log out</button>
        ) : (
          <a href="/host">Log in</a>
        )}
      </Header>
      <main className="welcome">
        <div className="stage" aria-hidden="true">
          <Cards stage={open ? "fan" : "deck"} />
        </div>
        <section>
          <div className="script">Deal your friends in</div>
          <h1>Kya scene hai?</h1>
          <p>Make a party invite, share the link and see who's coming.</p>
          <a className="primary" href="/host">
            {account ? "Go to my scenes" : "Host a scene"} <ArrowRight />
          </a>
          <small>Got an invite? Open the link your host sent you.</small>
        </section>
      </main>
    </>
  );
}
