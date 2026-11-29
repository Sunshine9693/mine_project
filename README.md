# AURA

AURA is a personal AI assistant with a React/Vite frontend and an Express/MongoDB backend. It supports conversations, voice input, notes, tasks, reminders, profile settings, analytics and utility tools.

## Authentication

Firebase Authentication manages email/password accounts, session persistence, token renewal, password reset and sign-out. The browser sends Firebase ID tokens to the backend; the Firebase Admin SDK verifies them, including revocation. All app records remain scoped to the MongoDB user ID.

Existing bcrypt accounts migrate on a successful original-password login while preserving their data. Email matching alone never links identities. Legacy password/JWT login endpoints are retired.

Follow [FIREBASE-SETUP.md](FIREBASE-SETUP.md) for Firebase project creation, environment configuration, account migration and local emulator testing. A real Firebase project and its backend credentials must be configured before deploying this authentication change.

## Development

Use Node.js 22.12 or newer.

```powershell
# backend
cd backend
npm ci
# Copy .env.example to .env and configure Firebase, MongoDB and provider settings.
npm run dev
```

```powershell
# frontend, in another terminal
cd frontend
npm ci
# Copy .env.example to .env and configure the API URL and Firebase Web config.
npm run dev
```

The API defaults to port 5002. Vite defaults to 5173. Backend secrets stay in the backend hosting environment. Firebase Web config belongs in the frontend's VITE_FIREBASE_* variables; private service-account keys never belong there.

## Deployment

Keep the current Vercel frontend and the existing Node.js backend host. Set frontend environment variables from frontend/.env.example and backend settings from backend/.env.example. Set CLIENT_URL to the deployed frontend origin, preserve MONGO_URI and provider credentials, and use NODE_ENV=production. Configure both environments before deploying these changes together.

The tracked frontend/vercel.json provides SPA route fallback. No production deployment is performed by running the local build or QA scripts.

## Verification

```powershell
# backend
npm test
npm audit

# frontend
npm run build
node --test src/hooks/useSpeechRecognition.test.js
npm audit
```

The optional local Firebase emulator plus disposable MongoDB QA fixture supports real signup/login, legacy migration, authenticated CRUD and cross-account access checks without a cloud project. See FIREBASE-SETUP.md for commands.

## QA fixes

- Dashboard history uses actual owned conversations and opens them.
- Record search queries notes, tasks, reminders and conversations using escaped text and user-scoped database filters.
- Active reminders require a valid calendar date and time; paused and completed reminders remain accessible through filters.
- Mobile assistant controls reserve space above bottom navigation; the text-chat action focuses the input.
- Authentication fields have accessible labels and autocomplete, and signup displays the password rule.
- AURA branding is consistent. Premium displays availability feedback instead of silently doing nothing; a payment product has not been added.
- Calculator errors are specific and previous results clear on a new attempt.
- Weather honors the optional OpenWeather key, falls back to Open-Meteo and deduplicates/caches requests.

## Verification limits

Cloud Firebase configuration, production rollout and live weather quotas still need verification in the deployed environment. AI, translation and web search require their backend provider credentials. Real microphone accuracy and reminder notification delivery are separate device/operational checks; they are not established by passing unit tests.
