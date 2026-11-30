/** Empire World EGS — shared config (Phase 2) */

/** Supabase Edge Function that serves every page.
 *  The database lives in Mumbai (ap-south-1). Without the region pin, Supabase runs the
 *  function near the user (Europe) and every database query crosses to Mumbai and back,
 *  so each call took 2–3× longer. Pinning the function next to the database fixes that.
 *  The Charging Electricity page keeps the old address (Bobby / charging rule in CLAUDE.md). */
const EMPIRE_API_URL = 'https://nobcitpaudeopzfymgzi.supabase.co/functions/v1/empire-api' +
  (/charging-electricity/i.test(String((typeof location !== 'undefined' && location.pathname) || ''))
    ? ''
    : '?forceFunctionRegion=ap-south-1');

/** Old name still read by many pages; it points at Supabase, not Google. */
const GOOGLE_SCRIPT_URL = EMPIRE_API_URL;
const EMPIRE_API_ENDPOINT = GOOGLE_SCRIPT_URL;

const APP_VERSION = '2026-10-18-css-heal';

/** Public key for leave-assignment alerts. The private key stays in Supabase. */
const HR_PUSH_VAPID_KEY = 'BDt3fPM1uMH97WqLsfvMvx5HklXvRWe3uS-zCb_1Aa2k9FeX6RIAtv--SQ-UqkKQPvsF_IkZjEQ4ML35sIBzNPw';

/** Firebase Cloud Messaging — fill in after creating a Firebase project (see DEPLOY.md) */
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAWm3bIX9PQu0xPY-EweFIGXIKWQ4S4vGk',
  authDomain: 'empire-egs.firebaseapp.com',
  projectId: 'empire-egs',
  messagingSenderId: '143673442856',
  appId: '1:143673442856:web:e56c4ac419052b117deb1d'
};
const FIREBASE_VAPID_KEY = 'BBkZTIpFXTarrnHyIErzlZihB4veRsdS7JOu9gBdZjUwS0oOIxj92ELRQXPvz88M4VY40Xu40LB0Um5QqLTinEI';

/** Supabase Storage — fill in after creating a project (see SUPABASE-MIGRATION.md) */
const SUPABASE_CONFIG = {
  url: 'https://nobcitpaudeopzfymgzi.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5vYmNpdHBhdWRlb3B6ZnltZ3ppIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQxMjEyNzMsImV4cCI6MjA5OTY5NzI3M30.mI4SBx5klT_FN6EPQNrGYaWKuujaRGADYEkr00zJorQ',       // Project Settings → API → anon public key (paste here)
  bucket: 'empire-photos'
};
