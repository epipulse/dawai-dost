# Dawai Dost: medicine helper

Dawai Dost helps an elderly person, and their family, take medicines correctly. You can scan a tablet strip, read a doctor's prescription, get reminders at medicine times, and keep a 7-day log. Everything can be spoken aloud.

One codebase gives you four things:

| What | Where it comes from | Who it's for |
|---|---|---|
| **Android app (APK)** | GitHub Actions builds it on every push | The phone of the person taking medicines |
| **Laptop app** (Windows / Mac / Linux) | GitHub Actions, on a version tag | A family member's laptop. Can also run the AI locally |
| **Dawai Dost server** | `npm start`, Docker, or Render | Gives the phone an AI without putting an API key on it |
| **Web version** | GitHub Pages (optional) | Quick access from any browser |

> Dawai Dost does not replace a doctor. AI can misread labels and handwriting, so always check against the prescription and ask a doctor or pharmacist. Never stop a prescribed medicine on its own.

---

## 1. Put it on GitHub from VS Code

You only need **VS Code**, **Git** and a **GitHub account**.

**Option A: the "Publish to GitHub" button (easiest)**
1. Unzip this folder. In VS Code, use **File → Open Folder…** and pick `dawai-dost`.
2. Open the **Source Control** panel (`Ctrl+Shift+G`) and click **Publish to GitHub**.
   VS Code asks you to sign in to GitHub the first time.
3. Choose **private** or **public** and select all files. VS Code creates the repo and pushes.

**Option B: terminal inside VS Code** (`` Ctrl+` ``)
```bash
git init
git add .
git commit -m "Dawai Dost app"
gh repo create dawai-dost --private --source . --push     # uses the GitHub CLI
# or: create an empty repo on github.com, then
# git remote add origin https://github.com/<you>/dawai-dost.git && git push -u origin main
```

When VS Code offers the recommended extensions, accept them. The **GitHub Actions** extension shows your builds right in the sidebar.

## 2. Get the APK

1. After you push, open the repo on GitHub and go to **Actions → Android APK**. The build takes about 5 minutes.
2. Open the finished run. Under **Artifacts**, download **DawaiDost-android-apk**. It's a zip with the `.apk` inside.
3. Copy the APK to the phone and open it. Android asks you to allow **Install unknown apps** for your file manager or browser. Allow it, then tap **Install**.

**To publish a proper release:** tag a version, and the APK (plus laptop installers) gets attached to a GitHub Release:
```bash
git tag v1.0.0
git push origin v1.0.0
```

On the phone, the app asks for **notification** permission. Allow it, because reminders arrive as real notifications at the set times, even when the app is closed. The mic button asks for microphone permission.

## 3. Choose where the AI runs

Scanning a strip, reading a prescription and "Ask" need an AI. Everything else (people, medicines, reminders, the log and voice) works without one. Open **⚙ Settings → AI settings** in the app to choose.

### a) Local AI on your laptop (private, free, works offline)
1. Install **[Ollama](https://ollama.com)** (or **[LM Studio](https://lmstudio.ai)**).
2. Download a model that can read images:
   ```bash
   ollama pull gemma3:4b       # small, runs on most laptops
   ollama pull qwen2.5vl:7b    # better at reading labels and handwriting, needs about 8 GB RAM
   ```
3. Run either the **laptop app**, or `npm start` in VS Code (Terminal → Run Task → *Dawai: start server*), then open http://localhost:8787.
   It uses Ollama automatically. To pick a different model, copy `.env.example` to `.env` and edit it. In the laptop app, use Tray icon → *Open AI config file*.

### b) Phone uses the laptop's AI (same Wi-Fi)
1. In `.env` on the laptop, set `APP_TOKEN=` followed by a long random word, then run `npm start`.
   The console prints an address like `http://192.168.1.5:8787`.
2. On the phone, go to **⚙ Settings → AI settings → Dawai Dost server**. Enter that address and the same token, then tap **Test the AI**.
3. If it can't connect, allow port 8787 through the laptop's firewall. On Windows, click "Allow" when asked about Node.js.

> To reach the laptop from outside home, use a tunnel such as Cloudflare Tunnel or Tailscale. Keep `APP_TOKEN` set.

### c) A server online (works anywhere)
- **Render (free):** on render.com, go to **New → Blueprint** and pick this repo. `render.yaml` sets it up. Add your `GEMINI_API_KEY` when asked. Copy the generated `APP_TOKEN` into the phone app.
  Free servers have no GPU, so use a cloud key here, not Ollama.
- **Home server / Raspberry Pi / PC with a GPU:** run `docker compose up -d`, then `docker compose exec ollama ollama pull gemma3:4b`. This runs Ollama and Dawai Dost together.
- **Any Docker host** (Railway, Fly.io, a VPS) can use the included `Dockerfile`.

### d) A key directly on the phone
In **⚙ Settings → AI settings**, choose **Google Gemini key** (free from https://aistudio.google.com/apikey) or **Claude key**. This is the simplest option, but the key is stored on the phone, so use it only on your own family's phones.

### What about AI that runs on the phone itself (Cactus and similar)?
Tools like **Cactus** run small models directly on a phone. I couldn't read the Mirage post you linked from this session, so it isn't wired in. The app's AI is one small file (`www/js/ai-providers.js`), so adding an on-device option later is a contained change. Two things to know first:
- As far as I know, Cactus ships native SDKs (Flutter, React Native, Kotlin) rather than a web one, so it would need a Capacitor plugin wrapper.
- Vision models small enough for a phone are much weaker at reading handwritten prescriptions and tiny strip text. A 7B model on a laptop is a safer choice for medicines.

If a local runner offers an **OpenAI-compatible address** (many do), you can use it today: **AI settings → Local AI directly**.

## 4. Laptop app

- **From VS Code:** Terminal → Run Task → *Dawai: install (first time)*, then *Dawai: run laptop app*.
- **Installers:** push a `v*` tag, or open **Actions → Laptop app → Run workflow**. You get a Windows installer and a portable `.exe`, a macOS `.dmg`, and a Linux AppImage and `.deb`.
- Closing the window keeps Dawai Dost in the system tray, so reminders still pop up and speak. To stop it fully, use Tray → *Quit*.
- The installers aren't code-signed, so Windows SmartScreen shows "More info → Run anyway". On macOS, right-click the app → Open.

## 5. Web version (optional)

Go to **Settings → Pages → Source: GitHub Actions**, then **Actions → Web version → Run workflow**. To redeploy on every push, add a repository variable `PAGES` = `on`.
The web version has no server, so pick a key or a local AI address in AI settings. To use your laptop's Ollama from the GitHub Pages site, start Ollama with `OLLAMA_ORIGINS=https://<you>.github.io`.

## 6. Working on it in VS Code

| Task (Terminal → Run Task…) | What it does |
|---|---|
| Dawai: install (first time) | Installs packages and copies PDF reader and font files |
| Dawai: start server + web app | http://localhost:8787. Edit files in `www/` and refresh the browser |
| Dawai: run laptop app (Electron) | Opens the laptop app |
| Dawai: build APK on this computer | Needs Android Studio and JDK 21. GitHub Actions does this for you otherwise |
| Dawai: open Android project in Android Studio | For running on a USB-connected phone or emulator |

There are also **Run and Debug** (`F5`) configs for the server and the laptop app.
After changing anything in `www/`, run *Dawai: copy web app into Android project* (or just push, and Actions rebuilds).

### Project layout
```
site/                landing page (GitHub Pages root); the app is served under /app/
www/                 the app (shared by both Android apps, the Windows Care app and web)
  js/build-config.js which app this is: patient (Dawai Dost) or staff (Dawai Dost Care)
  js/mode.js         switches the screens for that mode
  js/crypto.js       Care Link encrypted messages (tweetnacl), tested in test/
  index.html, css/app.css
  js/app.js          screens and logic (ported from the Claude artifact)
  js/platform.js     storage, voice, mic, notifications, AI settings
  js/ai-providers.js Ollama/LM Studio (OpenAI-compatible), Gemini, Claude
  vendor/            offline PDF reader + Mukta font (generated by `npm run vendor`)
server/server.js     serves the app + AI relay (no npm dependencies)
android/             Capacitor Android project, two flavors:
                       patient = Dawai Dost (com.dawaidost.app)
                       care    = Dawai Dost Care (com.dawaidost.care), overrides in android/app/src/care/
desktop/             Electron app = Dawai Dost Care for Windows (staff mode)
scripts/             vendor copy + icon generator
.github/workflows/   APK, laptop installers, GitHub Pages
Dockerfile, docker-compose.yml, render.yaml
```

## 7. Signed release APK (optional, needed for the Play Store)

The debug APK installs fine for family use. To get a signed release APK too, make a keystore once:
```bash
keytool -genkey -v -keystore dawai.jks -alias dawai -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 dawai.jks     # on macOS: base64 -i dawai.jks
```
In the repo, go to **Settings → Secrets and variables → Actions** and add `ANDROID_KEYSTORE_BASE64` (the base64 text), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`dawai`) and `ANDROID_KEY_PASSWORD`. **Keep `dawai.jks` safe and out of git.** Updates must be signed with the same key.

## Good to know

- Data stays **on each device**. To move it between phone and laptop, use **⚙ Settings → AI settings → Backup → Copy backup**, then **Restore** on the other device. Lists saved inside the Claude artifact don't carry over, so re-add them or use the demo family to try things.
- Phone notifications repeat daily at each person's reminder times. The in-app reminder card checks what's already been ticked.
- The laptop app has no mic button, because Electron has no speech recognition. Typing works. In Chrome or Edge, the mic works on the web version.

## Languages

The app works in 17 languages: English, Hindi and the 15 languages on the rupee note (Assamese, Bengali, Gujarati, Kannada, Kashmiri, Konkani, Malayalam, Marathi, Nepali, Odia, Punjabi, Sanskrit, Tamil, Telugu, Urdu). It asks for a language the first time it opens. **⚙ Settings → Language** changes it later. The same menu has the voice guide, light or dark theme, and AI settings. Urdu and Kashmiri read right to left.

- Voice reading and the mic use the phone's voice for that language if one is installed (Android: Settings → Text-to-speech → install the language in Google's speech engine). If none is installed, the app falls back to a close language (Urdu for Kashmiri, Hindi for Nepali and Sanskrit, Marathi for Konkani, Bengali for Assamese), then English.
- The AI writes its answers, and what each medicine is for, in the chosen language.
- The translations were made by a computer. Please ask native speakers to check them. Each language is one file, `www/i18n/<code>.js`, mapping the English text to the translation. `<0>…</0>` marks bold text or a link, and `{name}`-style words are filled in by the app. Keep both exactly as they are.
- After changing any English text in the app, run `npm run i18n`. This refreshes `www/i18n/source.json`, the list of every English string. `npm test` fails if the list is out of date or a translation breaks a `{placeholder}` or marker. `npm run i18n:check` shows how many strings each language has translated.

## Family tree

Each person can have a relation (Me, Husband or wife, Father, Mother, in-laws, Son, Daughter, grandparents, grandchildren). Step 1 shows the family as a tree, one row per generation. Set the relation when adding a person, or later under **Step 2 → Relation in the family tree**. The prescription and scan cards have a **For: ▾** dropdown that opens the same tree, so you can pick who a prescription or strip belongs to without going back to Step 1. Relations are kept in backups.
