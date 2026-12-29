"use client";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
// Shows the first few lines, with a button for the rest when there is more.
export default function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const el = box.current;
    // While open nothing is cut off, so keep the last answer.
    if (!el || open) return;
    const measure = () => {
      // Measure with the line breaks that show when it's open.
      el.style.whiteSpace = "pre-line";
      setLong(el.scrollHeight > el.clientHeight + 1);
      el.style.whiteSpace = "";
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [text, open]);
  if (!text) return null;
  return (
    <div className="description">
      <div
        ref={box}
        id={id}
        className={open ? "" : long ? "short joined" : "short"}
      >
        {text}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? "Show less" : "Read more"}
          <ChevronDown size={18} />
        </button>
      )}
    </div>
  );
}
