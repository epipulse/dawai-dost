/* Which app this build is. Overwritten at build time:
   - Android "care" flavor ships its own copy (android/app/src/care/assets/public/js/build-config.js)
   - The Windows app's desktop/prepare.js writes {mode: 'staff'}
   The web version stays 'patient' but lets people try staff mode (tryable: true). */
window.DD_BUILD = {mode: 'patient', tryable: true};
