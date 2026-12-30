"use client";
import { ReactNode, useEffect, useRef, useState } from "react";
import { Joystick, Share2, UserRound } from "lucide-react";
import { isSuit, suits } from "./suits";
export function Asterisk({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        stroke="currentColor"
        strokeWidth="3"
        d="M12 0v24M0 12h24M4 4l16 16M4 20L20 4"
      />
    </svg>
  );
}
export function SuitIcon({ suit, size = 32 }: { suit: string; size?: number }) {
  if (!isSuit(suit)) return <UserRound size={22} />;
  return (
    <img
      className="suit"
      src={`/cards/icon-${suit}.webp`}
      width={size}
      height={size}
      alt=""
    />
  );
}
export default function Header({
  suit = "",
  name,
  onShare,
  games,
  children,
}: {
  suit?: string;
  name?: string;
  onShare?: () => void;
  // A party's ID, or "all", to link to its games. "My scenes" then belongs in
  // the menu.
  games?: string;
  // Menu items inside the account logo. Without any, the logo is hidden.
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      menu.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <header>
      <a href="/" className="logo" aria-label="Scene home">
        scene
        <sup>
          <Asterisk />
        </sup>
      </a>
      <nav aria-label="Account">
        {onShare && (
          <button
            className="tool"
            aria-label="Share invite"
            title="Share invite"
            onClick={onShare}
          >
            <Share2 size={21} />
          </button>
        )}
        {games ? (
          <a
            className="tool scenes"
            href={games === "all" ? "/games" : `/invite/${games}/games`}
            aria-label="Party games"
            title="Party games"
          >
            <Joystick size={24} />
          </a>
        ) : (
          <a
            className="tool scenes"
            href="/host"
            aria-label="My scenes"
            title="My scenes"
          >
            <Asterisk size={22} />
          </a>
        )}
        {children && (
          <div className="account" ref={menu}>
            <button
              className="tool badge"
              aria-label={
                isSuit(suit)
                  ? "Account, " + suits[suit].label.toLowerCase()
                  : "Account"
              }
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <SuitIcon suit={suit} />
            </button>
            {open && (
              <div className="menu" onClick={() => setOpen(false)}>
                {name && <strong>{name}</strong>}
                {children}
              </div>
            )}
          </div>
        )}
      </nav>
    </header>
  );
}
