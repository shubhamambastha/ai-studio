// Kept apart from lib/theme.ts because the server layout imports it, and a client module's exports can't be read as plain values there.
export const THEME_KEY = "theme";

// Runs in <head> before the first paint, so the page never flashes the wrong theme.
// Keep it in step with applyTheme in lib/theme.ts.
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var d=t==="dark"||((t===null||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;
