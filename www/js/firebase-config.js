/* Firebase settings for Care Link (hospital / pharmacy <-> patient).
   FILL THIS IN after creating the Firebase project (see LAUNCH.md, "Care Link setup").
   This web config is public by design: anyone can see it in the app. Security comes from
   firestore.rules (only approved organisations and linked devices can write), not from hiding it.

   Until it is filled in, hospital links are switched off and everything else in the app works as before. */
window.DD_FIREBASE = {
  apiKey: '',            // e.g. 'AIza...'
  authDomain: '',        // e.g. 'dawai-dost.firebaseapp.com'
  projectId: '',         // e.g. 'dawai-dost'
  appId: ''              // e.g. '1:1234567890:web:abc123'
};

/* Where the Google sign-in helper page lives (used by the Android and Windows Care apps,
   because Google does not allow signing in inside an app's built-in browser). */
window.DD_AUTH_PAGE = 'https://epipulse.github.io/dawai-dost/auth/';
