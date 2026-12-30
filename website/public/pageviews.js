// Vercel Web Analytics, using the HTML integration so static pages share the
// same policy as the board. Never derive an analytics URL from a job or profile.
(() => {
  if (location.origin !== "https://justhireme.ai" || !navigator.onLine ||
      new URLSearchParams(location.search).get("demo") === "1") return;

  const path = location.pathname.replace(/\/(index\.html)?$/, "");
  if (!["", "/desktop", "/ios", "/about", "/how-it-works", "/web-privacy"].includes(path)) return;
  const url = location.origin + path + "/";

  // Vercel reads document.referrer separately from beforeSend. Skip referrals
  // with an external path or query rather than sharing the referring page.
  if (document.referrer) {
    const ref = new URL(document.referrer);
    if (ref.origin !== location.origin && ref.href !== ref.origin + "/") return;
  }

  // The client can attach a previously identified user outside beforeSend.
  // This site only counts anonymous visits.
  try {
    if (localStorage.getItem("__va_attribution")) return;
  } catch { /* With storage blocked, the client cannot restore an identity. */ }

  window.va ||= function () { (window.vaq ||= []).push(arguments); };
  let counted = false;
  window.va("beforeSend", event => {
    if (counted || event.type !== "pageview") return null;
    counted = true;
    return { type: "pageview", url };
  });
  if (document.querySelector('script[src="/_vercel/insights/script.js"]')) return;
  const script = document.createElement("script");
  script.src = "/_vercel/insights/script.js";
  script.referrerPolicy = "no-referrer";
  document.head.append(script);
})();
