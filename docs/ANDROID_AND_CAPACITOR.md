# Android Installation & Capacitor APK Packaging Guide

## 1. Install on Android Immediately as a PWA (Recommended)
**CHIC COLLECTION** is a full installable Progressive Web App with a Service Worker, manifest, splash screen, and persistent IndexedDB storage.

1. Deploy the app to an **HTTPS URL** (required for Service Workers & PWA install).
2. Open the URL in **Google Chrome** on the Android smartphone.
3. Tap the **⋮ menu** → **Add to Home screen / Install app**.
4. Tap **Install**. The **CHIC COLLECTION** monogram icon now launches fullscreen like a dedicated app and works fully offline!

## 2. Packaging as a Native Android APK with Capacitor (Future Step)
> Note: The web app is **not** currently a compiled APK binary. It is architected and pre-configured (`capacitor.config.ts`) so packaging into an APK later takes only a few commands.

### Prerequisites
- Node.js 20+
- Android Studio (with Android SDK & JDK 17+)

### Steps
```bash
# 1. Install Capacitor packages
npm install @capacitor/core @capacitor/cli @capacitor/android

# 2. Optional native plugins for future upgrades
npm install @capacitor/splash-screen @capacitor/status-bar @capacitor/network

# 3. Build the web app
npm run build

# 4. Initialize the Android project (first time only)
npx cap add android

# 5. Copy web assets into the Android shell
npx cap sync android

# 6. Open in Android Studio to sign & build APK / AAB
npx cap open android
```

Inside Android Studio:
- Use **Build → Build Bundle(s) / APK(s) → Build APK(s)** for internal store device installation.
- Or generate a signed release APK/AAB for long-term deployment across store phones.
