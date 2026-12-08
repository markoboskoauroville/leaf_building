// The look an admin chose: text colour per role and the page colours (light and dark apart), one font per role. Only values from
// these lists ever reach the style sheet: colours are #rrggbb, fonts are names of the stacks below (system fonts with č ć ž š đ).
export const FONTS = {
  georgia: ["Georgia", 'Georgia,"Times New Roman",serif'], times: ["Times New Roman", '"Times New Roman",Times,serif'],
  palatino: ["Palatino", '"Palatino Linotype",Palatino,"Book Antiqua",serif'], charter: ["Charter / Cambria", 'Charter,"Iowan Old Style",Cambria,serif'],
  system: ["System", 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'], arial: ["Arial / Helvetica", "Arial,Helvetica,sans-serif"],
  verdana: ["Verdana", "Verdana,Geneva,sans-serif"], trebuchet: ["Trebuchet", '"Trebuchet MS",Tahoma,sans-serif'],
  mono: ["Courier / Mono", 'ui-monospace,Menlo,Consolas,"Courier New",monospace'],
};
export const ROLES = ["title", "head", "body", "tabs", "buttons", "notes"];
export const COLOURS = [...ROLES, "paper", "card", "accent", "cover"];
export const DEFAULTS = {
  light: { title: "#2b2118", head: "#154457", body: "#2b2118", tabs: "#ffffff", buttons: "#154457", notes: "#504030", paper: "#f7f0e2", card: "#fffaf0", accent: "#154457", cover: "#4a2f22" },
  dark: { title: "#efe7da", head: "#98d3e6", body: "#efe7da", tabs: "#ffffff", buttons: "#98d3e6", notes: "#cdc1ad", paper: "#1c1916", card: "#26221e", accent: "#98d3e6", cover: "#1d140f" },
};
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
    if (!ROLES.includes(k) || (f !== "" && !Object.hasOwn(FONTS, f))) return null;
    if (f) out.font[k] = f;
  }
  return out;
}
const VARS = { body: "--ink", notes: "--soft", paper: "--paper", card: "--card", accent: "--sea", cover: "--cover" };
const COLOUR_AT = {
  title: ["h1"], head: ["h2", "h3", ".group h2", ".group h3", ".noteshead", "section.card h2", ".adm h2"],
  tabs: ["nav.tabs a:not([aria-current])"],
  buttons: ["button:not(.main):not(.danger):not(.d):not(.d2):not(.toastbtn):not([data-lang]):not(.theme)", ".btn.second", ".btn.ghost", ".more:not([open]) summary"],
};
const FONT_AT = {
  body: ["body"], title: ["h1"], head: ["h2", "h3"], tabs: ["nav.tabs a"], buttons: ["button:not([data-lang])", ".btn", "summary", ".cmd button"],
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
