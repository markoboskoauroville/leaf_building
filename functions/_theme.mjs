// The look an admin chose: text colour per role and the page colours (light and dark apart), one font per role. Only values from
// these lists ever reach the style sheet: colours are #rrggbb, fonts are names of the stacks below (sans-serif system fonts with č ć ž š đ).
export const FONTS = {   // sans-serif only
  system: ["System", 'system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Helvetica Neue",Arial,sans-serif'], arial: ["Arial / Helvetica", "Arial,Helvetica,sans-serif"],
  verdana: ["Verdana", "Verdana,Geneva,sans-serif"], trebuchet: ["Trebuchet", '"Trebuchet MS",Tahoma,sans-serif'],
  mono: ["Mono", "ui-monospace,Menlo,Consolas,monospace"],
};
const RETIRED = ["georgia", "times", "palatino", "charter"];   // serif choices saved earlier fall back to the default
export const ROLES = ["title", "head", "body", "tabs", "buttons", "notes"];
export const COLOURS = [...ROLES, "paper", "card", "accent", "cover"];
export const DEFAULTS = {
  light: { title: "#1c1917", head: "#154457", body: "#1c1917", tabs: "#ffffff", buttons: "#154457", notes: "#5a4636", paper: "#f0e7df", card: "#f7f1ed", accent: "#154457", cover: "#0d1117" },
  dark: { title: "#e9eff7", head: "#8fd3e8", body: "#e9eff7", tabs: "#ffffff", buttons: "#8fd3e8", notes: "#a9b6c6", paper: "#12171e", card: "#1a212b", accent: "#8fd3e8", cover: "#0d1117" },
};
// The six tab colours (content/style.css .t0 to .t5). A bookmark's colour comes from its id, never from its place.
export const TAB_COLOURS = ["#8c2f24", "#1d5a73", "#3f5a2a", "#7a4a22", "#2b3a67", "#5d5a3a"];
export const tabSlot = (id) => [...String(id)].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TAB_COLOURS.length;
const HEX = /^#[0-9a-f]{6}$/;
// from a request or the store: what is allowed stays, a default or empty value is dropped; null when anything is not allowed
export function checkLook(v) {
  if (!v || typeof v !== "object") return null;
  const out = { light: {}, dark: {}, font: {} };
  for (const mode of ["light", "dark"]) for (const [k, raw] of Object.entries(v[mode] || {})) {
    const c = String(raw).toLowerCase();
    if (!COLOURS.includes(k) || !HEX.test(c)) return null;
    if (c !== DEFAULTS[mode][k]) out[mode][k] = c;
  }
  for (const [k, f] of Object.entries(v.font || {})) {
    if (!ROLES.includes(k) || (f !== "" && !Object.hasOwn(FONTS, f) && !RETIRED.includes(f))) return null;
    if (f && !RETIRED.includes(f)) out.font[k] = f;
  }
  return out;
}
const VARS = { body: "--ink", notes: "--soft", paper: "--paper", card: "--card", accent: "--sea", cover: "--cover" };
const COLOUR_AT = {
  title: ["h1"], head: ["h2", "h3", ".group h2", ".group h3", ".noteshead", "section.card h2", ".adm h2"],
  tabs: ["nav.tabs a:not([aria-current])"],
  buttons: ["button:not(.main):not(.danger):not(.d):not(.d2):not(.toastbtn):not([data-lang]):not(.theme):not(.emode)", ".btn.second", ".btn.ghost", ".more:not([open]) summary"],
};
const FONT_AT = {
  body: ["body"], title: ["h1"], head: ["h2", "h3"], tabs: ["nav.tabs a"], buttons: ["button:not([data-lang]):not(.emode)", ".btn", "summary", ".cmd button"],
  notes: [".note", ".hint", "figcaption", ".kicker", ".soon", ".small", "header p"],
};
export function lookCss(look) {
  const v = checkLook(look); if (!v) return "";
  let css = "";
  for (const mode of ["light", "dark"]) {
    const set = v[mode]; if (!Object.keys(set).length) continue;
    const other = mode === "light" ? "dark" : "light";
    const rules = (p) => {
      const vars = Object.entries(set).filter(([k]) => VARS[k]).map(([k, c]) => `${VARS[k]}:${c}`);
      let s = vars.length ? `${p}{${vars.join(";")}}` : "";
      for (const [k, sel] of Object.entries(COLOUR_AT)) if (set[k])
        s += `${sel.map((x) => `${p} ${x}`).join(",")}{color:${set[k]}${k === "buttons" ? `;border-color:${set[k]}` : ""}}`;
      return s;
    };
    css += `@media screen{${rules(`:root[data-theme="${mode}"]`)}}\n`;
    css += `@media screen and (prefers-color-scheme:${mode}){${rules(`:root:not([data-theme="${other}"])`)}}\n`;
  }
  for (const [k, sel] of Object.entries(FONT_AT)) if (v.font[k]) css += `${sel.map((x) => `:root:root ${x}`).join(",")}{font-family:${FONTS[v.font[k]][1]}}\n`;
  return css;
}
