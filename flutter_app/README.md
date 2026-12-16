# CogniStudy Android app

This Flutter shell loads the existing CogniStudy website in one Android WebView, so its authentication, API requests, and page navigation continue to use the deployed site. The website supplies the responsive header and mobile bottom navigation; the Flutter shell handles Android back navigation, safe areas, keyboard resizing, file selection, JavaScript, and DOM storage.

Deploy the updated website to the configured URL before distributing the APK; the app loads the live site rather than bundling frontend files.

The default site address is configured in `lib/main.dart`. Override it for another deployment with `--dart-define=COGNISTUDY_WEB_URL=https://your-site.example/`.

## Generate and run the Android app

Flutter and the Android SDK (API 24 or newer) must be installed. From this directory, generate the remaining Gradle platform scaffolding if it is not present, then fetch packages and build:

```powershell
flutter create --platforms=android --project-name=cognistudy_mobile .
flutter pub get
flutter run --dart-define=COGNISTUDY_WEB_URL=https://notes-summarizer-3tlm5ffon-it-workshop.vercel.app/dashboard.html
flutter build apk --release --dart-define=COGNISTUDY_WEB_URL=https://notes-summarizer-3tlm5ffon-it-workshop.vercel.app/dashboard.html
```

The release APK is written to `build\app\outputs\flutter-apk\app-release.apk`. The Android manifest and activity in this directory configure internet access and `adjustResize` for the keyboard.

After generating the Gradle files, set both `namespace` and `applicationId` in `android/app/build.gradle` (or `.kts`) to `com.cognistudy.ai`, and set the minimum SDK to 24 or newer.

The Android WebView implementation enables DOM storage by default. This project also enables JavaScript, the viewport meta tag, native file selection, and browser-history back navigation.
