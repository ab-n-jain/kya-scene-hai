// Artwork from the Undercover UI kit. The cards themselves are SVG files in
// public/undercover.
import { Suit } from "../suits";
export const look: Record<Suit, { ink: string; face: string; path: string }> = {
  hearts: {
    ink: "#c92d29",
    face: "#ffc0c2",
    path: "M0 26L-23 3Q-34-13-20-23Q-8-29 0-15Q10-31 22-22Q34-13 23 3Z",
  },
  spades: {
    ink: "#28375e",
    face: "#c8d1e9",
    path: "M0-30L24-3Q34 18 13 19L5 14L12 27H-12L-5 14Q-28 27-27 1Z",
  },
  diamonds: { ink: "#b34b19", face: "#ffdc91", path: "M0-30L24 0L0 30L-24 0Z" },
  clubs: {
    ink: "#526328",
    face: "#dce5a8",
    path: "M-7 14Q-25 26-27 7Q-27-6-13-6Q-24-28 0-29Q23-27 13-6Q28-6 27 8Q24 26 6 14L12 27H-12Z",
  },
};
const icon = (d: string) =>
  function Icon({ size = 20 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path fill="none" stroke="currentColor" strokeWidth="2.2" d={d} />
      </svg>
    );
  };
export const Back = icon("M22 12H2M10 4L2 12L10 20");
export const Close = icon("M4 4L20 20M4 20L20 4");
export const Hide = icon("M2 12Q12-3 22 12Q12 27 2 12M3 22L21 2");
export const History = icon("M3 11A9 9 0 1 1 6 19M2 5L3 12L9 10M12 6V12L16 14");
export const House = icon("M2 11L12 2L22 10L21 21H15V14H9V21H3Z");
export const Investigate = icon(
  "M16 16L22 22 M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10",
);
export const Missions = icon("M5 4L20 2L21 21L4 22Z M8 9L10 11L14 6M8 16H17");
