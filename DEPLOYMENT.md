# VOICE AGENT — Deployment & Configuration Guide

## Architecture Overview
- **Frontend**: React + TypeScript + Tailwind CSS + Vite PWA (`vite-plugin-pwa`)
- **Backend**: Node.js + Express (`server.ts`, runs natively on Node 22 via `npm start`)
- **AI**: Server-side `@google/genai` (`gemini-4-hydrogen`) with strict JSON `responseSchema`
- **Database & Auth**: Firebase Firestore (`firebase-applet-config.json`) + Firebase Authentication + `firestore.rules`

## Required Environment Variables
Configure these in AI Studio **Settings > Secrets** or Cloud Run environment configuration (never commit secrets):

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes | Server-side Google Gemini API key for multilingual voice intent understanding (`/api/voice/interpret`). |
| `APP_URL` | Optional | Public Cloud Run URL where the application is hosted. |
| `PORT` | Auto | Port for Express server (defaults to `3000`). |
| `NODE_ENV` | Production | Set to `production` when running `npm start` after `npm run build`. |

## Production Build & Run
```bash
npm install
npm run build
NODE_ENV=production npm start
```

## Post-Deployment Verification Checklist
1. Visit `/api/health` and confirm `geminiConfigured: true` and `firebaseConfigured: true`.
2. Sign in with Google on the Login screen and register a business account.
3. Verify microphone permission prompt works over HTTPS and test Telugu, Hindi, and English voice commands.
4. Confirm a ₹2,500 sale and verify instant real-time update on the dashboard without refreshing.
