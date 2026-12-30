// Draws the card images and suit icons in public/cards. Only needed when changing the artwork.
// Run: node scripts/cards.mjs (uses the Chromium that Playwright finds, or CHROMIUM_PATH)
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { suits } from "../app/suits.ts";
const W = 600,
  H = 840,
  NAVY = "#1f2a5c",
  RED = "#dc1f16",
  GOLD = "#eeb01c",
  ORANGE = "#ef7a1e",
  CREAM = "#fbe3bd";
const themes = {
  hearts: { paper: "#fbc3c3", check: "#f79aa8", hat: [RED, "#2f4a96", GOLD] },
  spades: { paper: "#c9d3ee", check: "#a5b6e2", hat: ["#2f4a96", RED, GOLD] },
  diamonds: {
    paper: "#fcdb98",
    check: "#f8c25c",
    hat: [ORANGE, RED, "#2f4a96"],
  },
  clubs: { paper: "#dfe2a9", check: "#c3ca74", hat: ["#74852a", GOLD, RED] },
};
const font = readFileSync(
  new URL(
    "../node_modules/@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2",
    import.meta.url,
  ),
).toString("base64");
const suit = (name, x, y, size, turn = 0, color = suits[name].color) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size / 100})"><path d="${suits[name].path}" fill="${color}"/></g>`;
const star = (x, y, r, c = GOLD) =>
  `<polygon transform="translate(${x} ${y})" points="${Array.from(
    { length: 5 },
    (_, i) => {
      const a = (i * 4 * Math.PI) / 5 - 1.57;
      return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
    },
  ).join(
    " ",
  )}" fill="none" stroke="${c}" stroke-width="6" stroke-linejoin="round"/>`;
const burst = (x, y, r, c = RED) =>
  Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 + 0.2;
    return `<path d="M${x + Math.cos(a) * 7} ${y + Math.sin(a) * 7}L${x + Math.cos(a) * r} ${y + Math.sin(a) * r}" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`;
  }).join("");
const note = (x, y, s = 1) =>
  `<g transform="translate(${x} ${y}) rotate(12) scale(${s})" fill="${NAVY}" stroke="${NAVY}" stroke-width="6" stroke-linecap="round"><ellipse cx="0" cy="50" rx="11" ry="8"/><ellipse cx="42" cy="42" rx="11" ry="8"/><path d="M9 48V2L51-6V40" fill="none"/></g>`;
const squiggle = (x, y, turn, c = RED) =>
  `<path transform="translate(${x} ${y}) rotate(${turn})" d="M0 0C12 40 45 45 52 22C56 4 30 4 34 30C40 66 84 44 92 74C98 96 88 108 84 122" fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`;
const twinkle = (x, y) =>
  `<path transform="translate(${x} ${y})" d="M0-20Q3-3 13 0Q3 3 0 20Q-3 3-13 0Q-3-3 0-20Z" fill="none" stroke="${NAVY}" stroke-width="5" stroke-linejoin="round"/>`;
function checks(color) {
  const n = 15,
    m = 21,
    w = W / n,
    h = H / m;
  let out = "";
  for (let y = 0; y < m; y++)
    for (let x = 0; x < n; x++)
      if (
        (x === 0 || y === 0 || x === n - 1 || y === m - 1) &&
        (x + y) % 2 === 0
      )
        out += `<rect x="${x * w + 1}" y="${y * h + 1}" width="${w - 2}" height="${h - 2}" rx="3" fill="${color}"/>`;
  return out;
}
const frame = (paper, check, body, checkInk = RED) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<clipPath id="card"><rect width="${W}" height="${H}" rx="38"/></clipPath>
<filter id="crayon" x="-5%" y="-5%" width="110%" height="110%">
<feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="4" result="slow"/>
<feDisplacementMap in="SourceGraphic" in2="slow" scale="9" xChannelSelector="R" yChannelSelector="G" result="wobble"/>
<feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="9" result="fine"/>
<feDisplacementMap in="wobble" in2="fine" scale="5" xChannelSelector="R" yChannelSelector="G" result="rough"/>
<feColorMatrix in="fine" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 7 0 0 0 -1.9" result="grain"/>
<feComposite in="rough" in2="grain" operator="in"/>
</filter>
<filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="3"/><feColorMatrix values="0 0 0 0 .3 0 0 0 0 .15 0 0 0 0 .1 0 0 0 .22 0"/></filter>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="${check}"/>
<g filter="url(#crayon)">${checks(checkInk)}</g>
<g filter="url(#crayon)"><rect x="42" y="42" width="${W - 84}" height="${H - 84}" rx="8" fill="${paper}"/></g>
<rect x="46" y="46" width="${W - 92}" height="${H - 92}" fill="${paper}"/>
<g filter="url(#crayon)">${body}</g>
<rect width="${W}" height="${H}" filter="url(#paper)" opacity=".35"/>
</g></svg>`;
const corners = (name, letter) => {
  const one = `<text x="92" y="136" text-anchor="middle" font-family="Shrikhand" font-size="78" fill="${suits[name].color}">${letter}</text>${suit(name, 92, 178, 50)}`;
  return `${one}<g transform="rotate(180 ${W / 2} ${H / 2})">${one}</g>`;
};
// The outlined, shiny suit in the middle of each ace, also used for the icons.
const shines = {
  hearts: "M205 345Q212 312 240 304M200 375Q200 368 201 364",
  spades: "M206 470Q202 440 228 416M212 492L211 489",
  diamonds: "M236 400Q262 372 280 340M226 412L222 416",
  clubs: "M196 420Q200 396 222 388M198 440L197 437",
};
const bigSuit = (name, line = 2.4, shine = 13, light = "#f7efe0") => {
  const { path, color } = suits[name];
  return `<g transform="translate(300 420) rotate(-4) scale(3)"><path d="${path}" fill="${color}"/>
<path d="${path}" transform="translate(2.5 -2)" fill="none" stroke="${name === "spades" ? light : NAVY}" stroke-width="${line}" stroke-linejoin="round"/></g>
<path d="${shines[name]}" fill="none" stroke="#fff8ea" stroke-width="${shine}" stroke-linecap="round"/>`;
};
// Icons are shown very small, so their lines and texture are bolder. Cream
// outlines would vanish on the light pages, so the spade gets a blue one.
const ICON = 160;
const icon = (name) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${ICON}" height="${ICON}" viewBox="122 242 356 356">
<filter id="crayon" x="-20%" y="-20%" width="140%" height="140%">
<feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="4" result="slow"/>
<feDisplacementMap in="SourceGraphic" in2="slow" scale="16" xChannelSelector="R" yChannelSelector="G" result="wobble"/>
<feTurbulence type="fractalNoise" baseFrequency=".16" numOctaves="2" seed="9" result="fine"/>
<feDisplacementMap in="wobble" in2="fine" scale="12" xChannelSelector="R" yChannelSelector="G" result="rough"/>
<feColorMatrix in="fine" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 7 0 0 0 -1.9" result="grain"/>
<feComposite in="rough" in2="grain" operator="in"/>
</filter>
<g filter="url(#crayon)">${bigSuit(name, 5, 20, "#7f93d8")}</g></svg>`;
const ace = (name) => {
  const extra = name === "hearts" ? NAVY : RED;
  return frame(
    themes[name].paper,
    themes[name].check,
    `${corners(name, "A")}
${bigSuit(name)}
${burst(440, 155, 48, extra)}${burst(142, 706, 40, extra)}
${star(300, 130, 26)}${star(462, 575, 24)}${star(118, 330, 22)}${star(330, 712, 24)}
${note(200, 185)}${note(395, 630, 0.95)}
${squiggle(420, 235, 8, name === "clubs" ? ORANGE : RED)}${squiggle(200, 640, 200, name === "clubs" ? ORANGE : RED)}
${twinkle(232, 640)}${twinkle(376, 200)}${twinkle(478, 470)}${twinkle(120, 520)}`,
  );
};
const joker = (name) => {
  const [a, b, c] = themes[name].hat;
  const ink = `stroke="${NAVY}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"`;
  const bell = (x, y) =>
    `<circle cx="${x}" cy="${y}" r="21" fill="${GOLD}" ${ink}/><path d="M${x - 9} ${y + 6}H${x + 9}M${x} ${y + 6}V${y + 14}" ${ink} fill="none"/>`;
  const side = "M196 398C176 262 84 246 78 372C112 330 160 334 214 420Z";
  const ruff = Array.from({ length: 5 }, (_, i) => {
    const x = 162 + i * 69;
    const drop = 648 + [0, 12, 17, 12, 0][i];
    return `<path d="M${x - 36} 556L${x} ${drop}L${x + 36} 556Z" fill="${[a, b, c, b, a][i]}" ${ink}/>${bell(x, drop + 14)}`;
  }).join("");
  return frame(
    themes[name].paper,
    themes[name].check,
    `${corners(name, "J")}
${burst(452, 165, 42, name === "hearts" ? NAVY : RED)}${star(170, 215, 24)}${star(478, 610, 22)}${star(118, 470, 20)}
${note(400, 215, 0.8)}${twinkle(484, 480)}${twinkle(230, 150)}${twinkle(122, 596)}
${ruff}
<circle cx="300" cy="462" r="116" fill="#f6a565" ${ink}/>
<path d="${side}" fill="${a}" ${ink}/><path d="${side}" transform="matrix(-1 0 0 1 600 0)" fill="${b}" ${ink}/>
<path d="M190 424C200 300 246 214 300 176C354 214 400 300 410 424Q300 346 190 424Z" fill="${c}" ${ink}/>
<path d="M186 432Q300 344 414 432L404 396Q300 312 196 396Z" fill="${CREAM}" ${ink}/>
${bell(78, 388)}${bell(522, 388)}${bell(300, 168)}
${suit(name, 300, 290, 84, 0, "#fff6e4")}${suit(name, 300, 290, 62)}
<path d="M236 452Q252 432 270 452" fill="none" ${ink}/>
<ellipse cx="348" cy="452" rx="11" ry="15" fill="${NAVY}"/><path d="M330 424Q348 412 368 424" fill="none" ${ink}/>
<ellipse cx="301" cy="480" rx="17" ry="14" fill="${RED}" ${ink}/>
<path d="M232 502Q300 578 368 502Q300 526 232 502Z" fill="#fffaf0" ${ink}/>
${suit(name, 226, 488, 32, -8)}${suit(name, 376, 488, 32, 8)}
<text x="300" y="768" text-anchor="middle" font-family="Shrikhand" font-size="66" fill="${suits[name].color}">joker</text>`,
  );
};
const back = frame(
  "#d5261c",
  "#f79aa8",
  `<rect x="78" y="78" width="444" height="684" rx="22" fill="none" stroke="${CREAM}" stroke-width="7"/>
${Object.keys(suits)
  .map((s, i) =>
    suit(
      s,
      [150, 450, 450, 150][i],
      [165, 165, 675, 675][i],
      84,
      [-12, 12, -12, 12][i],
      CREAM,
    ),
  )
  .join("")}
${Array.from({ length: 8 }, (_, i) => {
  const t = (i * Math.PI) / 4 + Math.PI / 8;
  return `<path d="M${300 + Math.cos(t) * 26} ${420 + Math.sin(t) * 26}L${300 + Math.cos(t) * 128} ${420 + Math.sin(t) * 128}" stroke="${CREAM}" stroke-width="34" stroke-linecap="round"/>`;
}).join("")}
${star(300, 200, 34)}${star(300, 645, 34)}${star(140, 420, 26)}${star(462, 420, 26)}`,
);
// Undercover: the cards leave room for a rank and a name, which the page adds.
const front = (name) => {
  const extra = name === "hearts" ? NAVY : RED;
  return frame(
    themes[name].paper,
    themes[name].check,
    `<g transform="translate(300 316) scale(.86) translate(-300 -420)">${bigSuit(name)}</g>
${burst(462, 142, 44, extra)}${star(352, 112, 22)}${star(110, 400, 22)}${star(486, 330, 22)}
${note(424, 420, 0.8)}${twinkle(232, 118)}${twinkle(488, 236)}${twinkle(146, 306)}
<rect x="74" y="540" width="452" height="226" rx="20" fill="#fff8ea" stroke="${NAVY}" stroke-width="6"/>`,
  );
};
const nameCard = frame(
  "#fff3dc",
  "#f79aa8",
  `${burst(468, 140, 44)}${burst(134, 700, 40, NAVY)}${star(132, 140, 26)}${star(466, 700, 26)}${star(300, 118, 22)}
${note(206, 124, 0.8)}${note(366, 660, 0.8)}${twinkle(396, 176)}${twinkle(212, 700)}${twinkle(118, 250)}${twinkle(484, 590)}`,
);
const hat = (crown, band, brim, line) =>
  `<path d="M196 330C204 236 214 176 262 180Q286 184 300 198Q314 184 338 180C386 176 396 236 404 330Z" fill="${crown}" ${line}/>
<path d="M194 306Q300 344 406 306L410 344Q300 384 190 344Z" fill="${band}" ${line}/>
<path d="M92 340C150 330 170 346 300 356C430 346 450 330 508 340C480 396 390 404 300 404C210 404 120 396 92 340Z" fill="${brim}" ${line}/>`;
const shades = (glass, line) =>
  `<path d="M190 424H292Q292 494 240 494Q192 492 190 424ZM308 424H410Q408 492 360 494Q308 494 308 424Z" fill="${glass}" ${line}/><path d="M284 432Q300 422 316 432" fill="none" ${line}/>`;
const pen = (color, width = 7) =>
  `stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
const spy = `<path d="M150 640C160 566 214 540 300 540C386 540 440 566 450 640Z" fill="${GOLD}" ${pen(NAVY)}/>
<path d="M214 528L176 612L262 640L300 566L338 640L424 612L386 528Z" fill="#fbd36e" ${pen(NAVY)}/>
<circle cx="300" cy="446" r="112" fill="#f6a565" ${pen(NAVY)}/>
${hat(RED, "#2f4a96", RED, pen(NAVY))}
<path d="M226 262Q230 224 250 212" fill="none" ${pen("#fff8ea", 11)}/>
${shades(NAVY, pen(NAVY))}
<path d="M208 446Q212 438 224 438M326 446Q330 438 342 438" fill="none" ${pen("#fff8ea", 8)}/>
<path d="M258 520Q306 546 346 508" fill="none" ${pen(NAVY)}/>`;
const spyBack = frame(
  "#d5261c",
  "#f79aa8",
  `<rect x="78" y="78" width="444" height="684" rx="22" fill="none" stroke="${CREAM}" stroke-width="7"/>
${Object.keys(suits)
  .map((s, i) =>
    suit(
      s,
      [150, 450, 450, 150][i],
      [165, 165, 675, 675][i],
      84,
      [-12, 12, -12, 12][i],
      CREAM,
    ),
  )
  .join("")}
<g transform="translate(300 420) scale(.94) translate(-300 -346)">${hat(CREAM, "#d5261c", CREAM, pen(CREAM, 6))}${shades(CREAM, pen(CREAM, 6))}</g>
${star(300, 200, 34)}${star(300, 645, 34)}`,
);
// Art for dark pages gets a cream edge, like a cut-out sticker.
const STICKER = 320;
const sticker = (art, box) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${STICKER}" height="${STICKER}" viewBox="${box}">
<filter id="crayon" x="-20%" y="-20%" width="140%" height="140%">
<feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4" result="slow"/>
<feDisplacementMap in="SourceGraphic" in2="slow" scale="11" xChannelSelector="R" yChannelSelector="G" result="wobble"/>
<feTurbulence type="fractalNoise" baseFrequency=".3" numOctaves="2" seed="9" result="fine"/>
<feDisplacementMap in="wobble" in2="fine" scale="7" xChannelSelector="R" yChannelSelector="G" result="rough"/>
<feColorMatrix in="fine" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 7 0 0 0 -1.9" result="grain"/>
<feComposite in="rough" in2="grain" operator="in" result="drawn"/>
<feMorphology in="wobble" operator="dilate" radius="9" result="edge"/>
<feFlood flood-color="#fff3dc"/><feComposite in2="edge" operator="in" result="cream"/>
<feMerge><feMergeNode in="cream"/><feMergeNode in="drawn"/></feMerge>
</filter>
<g filter="url(#crayon)">${art}</g></svg>`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const page = await browser.newPage();
const cards = {
  back,
  "spy-back": spyBack,
  "spy-name": nameCard,
  "mark-spy": sticker(spy, "60 156 500 500"),
};
for (const name of Object.keys(suits)) {
  cards["ace-" + name] = ace(name);
  cards["joker-" + name] = joker(name);
  cards["icon-" + name] = icon(name);
  cards["spy-" + name] = front(name);
  cards["mark-" + name] = sticker(bigSuit(name), "110 230 380 380");
}
for (const [name, svg] of Object.entries(cards)) {
  await page.setViewportSize(
    name.startsWith("icon-")
      ? { width: ICON, height: ICON }
      : name.startsWith("mark-")
        ? { width: STICKER, height: STICKER }
        : { width: W, height: H },
  );
  await page.setContent(
    `<style>@font-face{font-family:Shrikhand;src:url(data:font/woff2;base64,${font})}*{margin:0}svg{display:block}</style><b style="font-family:Shrikhand;position:absolute;opacity:0">A</b>${svg}`,
  );
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ omitBackground: true });
  const webp = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas.toDataURL("image/webp", 0.7).split(",")[1];
  }, png.toString("base64"));
  writeFileSync(
    new URL("../public/cards/" + name + ".webp", import.meta.url),
    Buffer.from(webp, "base64"),
  );
}
await browser.close();
