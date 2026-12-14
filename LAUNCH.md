# Launch checklist

Website: **https://epipulse.github.io/dawai-dost/**
APK (always the newest): **https://github.com/epipulse/dawai-dost/releases/latest/download/DawaiDost.apk**
Care app for hospitals (from v1.1.0): **…/releases/latest/download/DawaiDostCare.apk** and **…/DawaiDostCare-Setup.exe** (Windows)

## A. One-time setup ✅ done

These steps were done once and don't need repeating. They're kept here for reference, for example if the repo moves.

1. **Push the code** (VS Code terminal, in the `dawai-dost` folder):
   ```
   git push -u origin main
   ```
   Sign in as an account that can write to `epipulse/dawai-dost`.
2. **Turn on the website:** on GitHub, open the repo, go to **Settings → Pages**, and set **Source** to **GitHub Actions**.
3. **Re-run the website build once:** go to **Actions → Web version (GitHub Pages) → Run workflow**. After that, every push updates the website automatically.

## B. Launch the APK ✅ done (v1.0.0, patient app only)

For every later release, follow **D. Releasing an update**.

4. **Make a release** (this builds the APK and creates the download link):
   ```
   git tag v1.0.0
   git push origin v1.0.0
   ```
5. Wait for **Actions → Android APK** to go green (about 5 to 8 minutes).
6. Check **https://github.com/epipulse/dawai-dost/releases**. It should list `DawaiDost.apk`.
7. **Test on one phone:** open the website, tap **Download the Android app**, install it, go to **⚙ Settings → AI settings**, paste a free Gemini key, and tap **Test the AI**.

## C. Share it

- Share the **website link**. The page has the APK download button and install steps.
- On WhatsApp, also send `DawaiDost.apk` as a *Document*.
- Print a QR code of the website link for a clinic or camp.
- Each user gets their own free Gemini key in the app (**⚙ Settings → AI settings → My own Google Gemini key**), so it costs you nothing.

## D. Releasing an update

1. Change the code, then commit and push. The website updates by itself.
2. For a new APK, push a higher tag from an up-to-date `main`:
   ```
   git checkout main
   git pull
   git tag v1.1.0
   git push origin v1.1.0
   ```
   - The tag starts two builds:
     - **Android APK** attaches `DawaiDost.apk` and `DawaiDostCare.apk`.
     - **Care app (Windows)** attaches `DawaiDostCare-Setup.exe` and `DawaiDostCare-portable.exe`.
   - Both builds take about 10 minutes.
   - The download buttons and the admin page's invite messages always point at the newest release.
   - Users install over the old app, and their data stays, **as long as the signing doesn't change** (see Optional).
   - A tag build **stops with an error** if the signing secrets are missing, so an unsigned release can't go out by mistake.
   - The tag sets the version of every app. The apps compare their version with the newest release and show an **Update available** card.

## Optional

- **Render server** (only if you want to give people an address and token instead of their own key): see README section 3c.
- **Signed APK (required for releases from v1.1.0):** a keystore was made at `C:\Users\HP\DawaiDost-signing\`. `README-SECRETS.txt` there lists the four secrets to add under **Settings → Secrets and variables → Actions**. Back up that folder somewhere safe and offline. See also README section 7. Decide this **before** sharing widely. A phone with the unsigned (debug) build must uninstall it before it can install a signed build, and uninstalling erases the app's data.
  - **Care app:** v1.1.0 is its first release, so sign it from the start. Once the four `ANDROID_KEYSTORE…` secrets are set, the same tag builds signed `DawaiDost.apk` and `DawaiDostCare.apk` automatically.
  - Keep the keystore file and its passwords safe. Losing them means no update can ever install over the old app again.

## Google Drive backup setup (patient app, about 15 minutes)

Patients can sign in with Google and back up to their **own** Google Drive, daily, weekly or monthly. Until the steps below are done, the Google Drive option stays hidden.

Everything is in Google Cloud for the Firebase project: https://console.cloud.google.com/ → choose **dawai-dost-3db0b**.

1. **Turn on the Drive API.**
   - Go to **APIs & Services → Library**, search **Google Drive API**, then tap **Enable**.
2. **Fill in the consent screen.** This is the screen people see when they sign in.
   - Go to **Google Auth Platform** (or **APIs & Services → OAuth consent screen**).
   - **Branding:**
     - App name: `Dawai Dost`
     - Support email: your email
     - Home page: `https://epipulse.github.io/dawai-dost/`
     - Privacy policy: `https://epipulse.github.io/dawai-dost/privacy/`
     - Authorized domain: `epipulse.github.io`
     - Skip the logo: a logo makes Google review the app first.
   - **Audience:** choose **External**, then **Publish app** (In production). In "Testing" mode only listed test users can sign in, and sign-ins expire after 7 days.
   - **Data access → Add or remove scopes:** tick `.../auth/drive.file` and `.../auth/userinfo.email`. Both are "non-sensitive", so no security review is needed.
3. **Create the website client.**
   - Go to **Clients → Create client → Web application**, and name it `Dawai Dost web`.
   - **Authorized JavaScript origins:** `https://epipulse.github.io`
   - Copy the **Client ID**, which ends in `.apps.googleusercontent.com`. It is public, not a secret.
4. **Create the Android client.**
   - Go to **Clients → Create client → Android**.
   - Package name: `com.dawaidost.app`
   - SHA-1: `67:B7:04:C8:3C:72:03:20:39:73:6A:32:DC:D0:94:EC:D1:14:25:39`. This is the release signing key's fingerprint, which is public.
5. **Put the Client ID into the app.**
   - Paste the **Web** Client ID from step 3 into `www/js/google-config.js` as `webClientId`. Do not use the Android one.
   - Commit, then release a new tag.

To check it works: on the website or the new APK, open **⚙ Settings → Backup → Sign in with Google**, then **Back up now**. A file called **Dawai Dost backup.json** appears in your Google Drive.

## Care Link setup (hospital / pharmacy ↔ patient)

Until this is done, the apps work exactly as before and the hospital link card says "not switched on yet".
All of it is on Firebase's free **Spark** plan, so no card is needed.

### 1. Firebase project (in the browser, about 15 minutes)
1. Go to https://console.firebase.google.com, choose **Create a project**, and name it `dawai-dost`. Google Analytics isn't needed.
   - Firebase may add a suffix to make the **project ID** unique (this project's ID is `dawai-dost-3db0b`). Wherever a project ID is asked for, use the real ID from **Project settings → General**, not the name.
2. **Build → Authentication → Get started → Sign-in method**:
   - Turn on **Google** (choose your support email).
   - Turn on **Anonymous** (patients' phones use it; patients never see a login).
3. **Authentication → Settings → Authorized domains → Add domain:** `epipulse.github.io`
   - Enter only the bare host: no `https://`, no `/dawai-dost` path, no trailing slash.
4. **Build → Firestore Database → Create database.**
   - **Location:** `asia-south1 (Mumbai)`. This can't be changed later.
   - **Mode:** start in **production mode**.
5. **Project settings (gear) → General → Your apps → Web (`</>`)**:
   - Register an app named `Dawai Dost`.
   - Copy `apiKey`, `authDomain`, `projectId` and `appId` into `www/js/firebase-config.js`, then commit.
   - This config is public by design; the security rules protect the data.

### 2. Security rules with your admin email (GitHub)
1. **Firebase → Project settings → Service accounts → Generate new private key.** A JSON file downloads. **Never commit it.**
2. **GitHub repo → Settings → Secrets and variables → Actions**:
   - **Secret** `FIREBASE_SERVICE_ACCOUNT`: paste the whole JSON file. Then delete the downloaded file.
   - **Secret** `ADMIN_EMAIL`: your Google email, the only account that can open the admin page. Separate several with commas.
   - **Variable** (Variables tab) `FIREBASE_PROJECT_ID`: the real project ID, here `dawai-dost-3db0b`.
3. Go to **Actions → Firebase rules → Run workflow.** It puts your email into `firestore.rules` and deploys the rules.
   - The workflow uses the **Firebase Rules API** directly (`scripts/deploy-rules.js`).
   - Earlier versions used the Firebase CLI. That failed with *"HTTP Error: 403, Permission denied to get service [firestore.googleapis.com]"*, because the CLI first asks Google Cloud's Service Usage API whether Firestore is on, and the Firebase service account may not ask that. The API route needs no extra roles.
   - The workflow then runs by itself only when `firestore.rules` or the deploy code changes on `main`.
   - **If it still can't deploy** (for example, a 403 from `firebaserules.googleapis.com`):
     1. Open `firestore.rules` and copy all of it.
     2. Replace `__ADMIN_EMAILS__` with `['you@gmail.com']`.
     3. Paste it into **Firebase console → Firestore Database → Rules** and tap **Publish**.

     Do this again whenever `firestore.rules` changes.
   - **CLI alternative:** if you'd rather use `firebase deploy`, open **Google Cloud console → IAM** and give the service account (`firebase-adminsdk-…@<project>.iam.gserviceaccount.com`) the **Service Usage Consumer** role.

### 3. Approve organisations (admin page)
1. Open **https://epipulse.github.io/dawai-dost/admin/** and sign in with the `ADMIN_EMAIL` account.
2. **Add an organisation.** Then add one or more **managers** with their Google emails.
3. Next to each manager, tap **Email (Gmail)**, **Email app** or **WhatsApp**. It opens a ready-written message with the Care app download links and sign-in steps; you press Send.
4. Managers sign in to Dawai Dost Care and add their own staff under **Team**.
5. **Everyone in an organisation receives its patients' messages on their own device.** Removing a person stops their device straight away.

### 4. Linking a patient (at the counter)
1. **Patient:** opens Dawai Dost and goes to **Step 1 → Hospital or pharmacy → Link a hospital or pharmacy**. A QR code appears; a new one is made every 5 minutes.
2. **Staff:** in Dawai Dost Care, goes to **Link a patient → Scan patient's QR code**, or pastes the code shared as text.
3. **Patient:** sees **"Allow <organisation>?"** with the organisation's name as the admin registered it, picks what to share, and taps **Allow**.

### Limits to know
- **One device per staff login.** Signing in on a new device moves that person's messages there.
- **Delivery timing:** messages arrive while the app is open. Automatic background delivery comes in a later update. Reminders, once received, fire from the phone itself, even offline.
- **The relay holds encrypted messages only.** Each one is deleted as soon as the receiving device saves it, and undelivered ones expire after 30 days.
  - **Optional:** add a TTL policy in **Firestore → TTL** on collection group `msgs`, field `expireAt`, so expired messages are cleared automatically.
- **Free plan quotas** (50,000 reads and 20,000 writes per day) are far above what a few clinics need.
- **Testing without Firebase:** open the web app with `?devcloud=1` (and `&mode=staff` in a second tab). Admin page: `/admin/?devcloud=1`. Everything stays in that browser.
