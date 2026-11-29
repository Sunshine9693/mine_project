# Activate Firebase Authentication

The code supports Firebase email/password login, signup, password reset, token renewal, sign-out and server-side ID-token verification. MongoDB continues to store profiles, notes, tasks and conversations. A real Firebase project and deployment configuration are still required.

## Create your project

1. Open [Firebase Console](https://console.firebase.google.com/) and create a project. Google Analytics is optional for this app.
2. In **Build → Authentication → Sign-in method**, enable **Email/Password**.
3. In **Project settings → General → Your apps**, register a Web app. Firebase Hosting is not required; keep the current Vercel deployment.
4. Copy the Web app's `apiKey`, `authDomain`, `projectId` and `appId` into the matching `VITE_FIREBASE_*` environment variables in Vercel. Use the values from this same project.
5. In Authentication settings, add `mine-project-nu.vercel.app` to authorized domains. Add `localhost` and `127.0.0.1` only when needed for development.

## Configure the backend

Set `FIREBASE_PROJECT_ID` to the same project ID as the frontend. For a backend outside Google Cloud, configure a service account through the hosting provider's secret/environment settings:

```env
FIREBASE_PROJECT_ID=your-project-id
FIREBASE_CLIENT_EMAIL=your-service-account-email
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

Use a service account with the Firebase Authentication permissions required for verifying revoked tokens and creating migrated users. Application Default Credentials through `GOOGLE_APPLICATION_CREDENTIALS` are also supported. Keep private keys on the backend host; never use a `VITE_` variable for a private key, commit one, or paste one in chat.

Keep `MONGO_URI`, `CLIENT_URL`, AI credentials and other existing backend settings. Set `NODE_ENV=production` on the deployed backend. The old `JWT_SECRET` is no longer used. The frontend sends refreshed Firebase bearer tokens, so authentication no longer depends on cross-site cookies.

Deploy the backend and frontend changes together after configuration is ready. New code intentionally refuses to authorize users when Firebase configuration is missing. Do not merge this migration into an auto-deploying production branch before setting both environments.

## Existing users

Existing users should sign in with their original email/password. If Firebase does not yet recognize the login, the backend verifies the old bcrypt password, creates a Firebase identity and binds it to the existing MongoDB user ID. Notes, tasks, reminders and conversations keep the same owner. The old password hash is then removed.

An email match alone never grants access to old data. If the same email already belongs to a different Firebase UID, automatic linking is refused; an administrator must verify both identities before resolving the conflict. Prefer signing in to migrate an old account rather than registering it again.

Firebase password reset applies after an account has been migrated. For an unmigrated user who has forgotten the original password, an administrator must verify ownership and handle migration; the app does not bypass the original credential check.

## Weather configuration

The previous service used public Open-Meteo requests and ignored `WEATHER_API_KEY`. The service now uses an OpenWeather current-weather key when configured, with Open-Meteo fallback, a ten-minute bounded cache, simultaneous-request deduplication and a short failure cooldown. Provider outages and quotas still require operational monitoring. OpenWeather current-weather results do not include a five-day forecast.

## Local QA without a cloud project

Use Node.js 22.12+ and run each command from its stated directory. The Firebase emulator is unauthenticated and binds only to loopback. Do not expose these QA services publicly.

From the repository root, start the Auth emulator:

```powershell
npm exec --yes --package=firebase-tools@14.22.0 -- firebase emulators:start --only auth --project demo-aura-qa --config firebase.json
```

From `backend`, start a disposable MongoDB/API fixture:

```powershell
npm ci
node scripts/qa-local.cjs
```

From another terminal in `backend`, run integration checks:

```powershell
node scripts/qa-integration.cjs
```

The fixture creates only the local `legacy@example.com` test identity with password `LegacyQA2026!` and one old note, so migration can be exercised. These are published fixture credentials, never production credentials.

For browser QA, start Vite from `frontend` with:

```powershell
$env:VITE_API_BASE_URL='http://127.0.0.1:5002/api'
$env:VITE_FIREBASE_API_KEY='demo-test-key'
$env:VITE_FIREBASE_AUTH_DOMAIN='demo-aura-qa.firebaseapp.com'
$env:VITE_FIREBASE_PROJECT_ID='demo-aura-qa'
$env:VITE_FIREBASE_APP_ID='1:123:web:qa'
$env:VITE_FIREBASE_AUTH_EMULATOR_URL='http://127.0.0.1:9099'
npm ci
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Never configure either emulator environment variable in production. The backend refuses emulator mode when `NODE_ENV=production`; the frontend connects to the emulator only in Vite development mode.

## Checks

```powershell
# backend
npm test
npm audit

# frontend
npm run build
node --test src/hooks/useSpeechRecognition.test.js
npm audit
```

Reference: [Firebase password authentication](https://firebase.google.com/docs/auth/web/password-auth), [Admin token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens), [OpenWeather current weather](https://openweathermap.org/current).
