# Launch checklist

Website: **https://epipulse.github.io/dawai-dost/**
APK (always the newest): **https://github.com/epipulse/dawai-dost/releases/latest/download/DawaiDost.apk**

## A. One-time setup

1. **Push the code** (VS Code terminal, in the `dawai-dost` folder):
   ```
   git push -u origin main
   ```
   Sign in as an account that can write to `epipulse/dawai-dost`.
2. **Turn on the website:** on GitHub, open the repo, go to **Settings → Pages**, and set **Source** to **GitHub Actions**.
3. **Re-run the website build once:** go to **Actions → Web version (GitHub Pages) → Run workflow**. After that, every push updates the website automatically.

## B. Launch the APK

4. **Make a release** (this builds the APK and creates the download link):
   ```
   git tag v1.0.0
   git push origin v1.0.0
   ```
5. Wait for **Actions → Android APK** to go green (about 5 to 8 minutes).
6. Check **https://github.com/epipulse/dawai-dost/releases**. It should list `DawaiDost.apk`.
7. **Test on one phone:** open the website, tap **Download the Android app**, install it, go to **AI settings**, paste a free Gemini key, and tap **Test the AI**.

## C. Share it

- Share the **website link**. The page has the APK download button and install steps.
- On WhatsApp, also send `DawaiDost.apk` as a *Document*.
- Print a QR code of the website link for a clinic or camp.
- Each user gets their own free Gemini key in the app (**AI settings → My own Google Gemini key**), so it costs you nothing.

## D. Releasing an update

1. Change the code, then commit and push. The website updates by itself.
2. For a new APK, push a higher tag: `git tag v1.0.1` and then `git push origin v1.0.1`.
   The download button always gives the newest one. Users install it over the old app, and their data stays.

## Optional

- **Render server** (only if you want to give people an address and token instead of their own key): see README section 3c.
- **Signed APK:** see README section 7. Decide this **before** sharing widely. A phone with the unsigned (debug) build must uninstall it before it can install a signed build, and uninstalling erases the app's data.
