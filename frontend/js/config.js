/**
 * CogniStudy AI - Runtime API Configuration
 * Empty string uses the integrated same-origin Express API server (/api/*) for Web & PWA.
 * Inside Capacitor native builds, configure window.COGNISTUDY_API_URL or localStorage("cogni_api_url")
 * to point to your deployed backend URL (e.g. https://your-app.vercel.app).
 */
(function configureApiBase() {
  const isNative = Boolean(
    typeof window !== "undefined" &&
    window.Capacitor &&
    typeof window.Capacitor.isNativePlatform === "function" &&
    window.Capacitor.isNativePlatform()
  );

  let savedUrl = "";
  try {
    savedUrl = window.localStorage.getItem("cogni_api_url") || "";
  } catch (_e) {}

  if (window.COGNISTUDY_API_URL && String(window.COGNISTUDY_API_URL).trim()) {
    window.COGNISTUDY_API_URL = String(window.COGNISTUDY_API_URL).trim().replace(/\/+$/, "");
    return;
  }

  if (savedUrl && savedUrl.trim()) {
    window.COGNISTUDY_API_URL = savedUrl.trim().replace(/\/+$/, "");
    return;
  }

  // Native Capacitor shell cannot use relative /api/* against capacitor://localhost
  window.COGNISTUDY_API_URL = isNative ? "http://10.0.2.2:3000" : "";
})();
