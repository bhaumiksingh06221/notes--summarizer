# CogniStudy AI — Mobile & PWA Build Guide

CogniStudy AI runs both as an **installable Progressive Web App (PWA)** and as a **Capacitor native mobile app** wrapping the `dist/` web bundle.

## 1. Installable PWA (Web / Android / iOS Safari)
1. Start the integrated server (`npm run dev` or `npm run build && npm start`).
2. Open the app over HTTPS (or `http://localhost:3000` in development).
3. **Desktop / Android Chrome:** Click the in-app **Install** banner or the browser's **Install App** icon.
4. **iOS Safari:** Tap **Share → Add to Home Screen**.

## 2. Capacitor Android Native App
### Prerequisites
- Node.js 20+
- Android Studio (with Android SDK & Gradle)

### Build & Sync
```bash
# Build web bundle + copy PWA/mobile assets + sync into android/
npm run build:mobile
```

### Pointing the Native App at a Backend API
Because the Capacitor WebView runs from `capacitor://localhost` / `https://localhost`, relative `/api/*` calls need a backend base URL:
- **Android Emulator + local dev server (`npm run dev` on port 3000):** `frontend/js/config.js` defaults to `http://10.0.2.2:3000`.
- **Production backend:** Set `window.COGNISTUDY_API_URL = "https://your-deployed-api.example.com"` in `frontend/js/config.js` (or `localStorage.setItem("cogni_api_url", "https://...")`) before running `npm run build:mobile`.

### Open in Android Studio & Build APK / AAB
```bash
npm run cap:open:android
```
Inside Android Studio:
- **Debug APK:** `Build → Build Bundle(s) / APK(s) → Build APK(s)`
- **Play Store Release AAB:** `Build → Generate Signed Bundle / APK`
