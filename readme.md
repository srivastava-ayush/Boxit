# Box'Lit — Train with a coach that never blinks.

Box'Lit is an AI-powered boxing training app that watches how you punch, analyzes your posture, and gives you real-time feedback so you can train smarter — not just harder.

Unlike typical boxing apps that only show videos or news, Box'Lit closes the feedback loop:
You punch → the AI sees → you get coached.

# Getting Started

## Prerequisites

- Node.js 20+ (CI runs on Node 22)
- npm
- MongoDB 7 (local instance or Atlas connection string)
- A webcam for training (pose estimation runs entirely in the browser)

## 1. Backend

```bash
cd backend
npm ci
cp .env.example .env
```

Generate a strong `JWT_SECRET` and put it in `backend/.env` (the server refuses to start with a missing, short, or placeholder secret):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Set `MONGO_URI` to your MongoDB connection string. In development `FRONTEND_URL` and `ALLOWED_ORIGINS` default to `http://localhost:5173`. Email delivery (verification and password reset) uses Brevo; set `BREVO_API_KEY` and `SMTP_FROM` when you need those emails.

```bash
npm run dev     # http://localhost:5000 (GET /health for a quick check)
npm run build   # typecheck + compile to dist/
npm start       # build and run the compiled server
npm test        # unit tests
```

## 2. Frontend

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev     # http://localhost:5173
```

`VITE_API_BASE_URL` in `frontend/.env` must point at the backend (default `http://localhost:5000`, no trailing slash).

### Optional: Google sign-in

Google OAuth uses the [Google Identity Services](https://developers.google.com/identity/gsi/web) ID-token flow (no client secret needed):

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create an **OAuth client ID** of type **Web application**.
2. Add authorized JavaScript origins: `http://localhost:5173` for local development and your production frontend origin.
3. Put the same client ID in both env files:
   - `backend/.env`: `GOOGLE_CLIENT_ID=<your-client-id>`
   - `frontend/.env`: `VITE_GOOGLE_CLIENT_ID=<your-client-id>`
4. Restart the backend and Vite dev server.

The Google button only appears on Login/Signup when `VITE_GOOGLE_CLIENT_ID` is set. The backend verifies the ID token signature, audience and verified email before linking or creating an account (new Google accounts get a generated username and skip email verification). Leaving `GOOGLE_CLIENT_ID` unset disables the endpoint (`POST /auth/google` returns 503).

```bash
npm run build   # typecheck + production build
npm run lint
npm test
```

## Optional: Record labeled keypoint data

The Train page has an opt-in **Record training data** checkbox in Settings (off by default). When enabled, a workout records:

- the last 30 frames of MoveNet pose keypoints for each detected punch (`30 × 34` window, labelled with the called punch)
- a continuous pose trace with one frame every ~50ms: 17 keypoints × (normalized x, normalized y, confidence) plus timestamp and current cue
- the tracker's counted punch events (timestamp, cue, side, punch id, category)

Everything is stored only in browser memory — no camera image or video is uploaded or saved. Use **Export JSON** before leaving the Train page to download the session (`windowFrames`, `keypointNames`, `featureShape`, `captureIntervalMs`, `samples`, `trace`, and `events`). If the page reloads or closes without exporting, unexported data is lost.

## Production checklist

- `NODE_ENV=production`
- `JWT_SECRET` is at least 32 random characters
- `MONGO_URI` points at your production database
- `FRONTEND_URL` is the public frontend origin (used in email links)
- `ALLOWED_ORIGINS` lists the browser origins allowed to call the API
- `COOKIE_DOMAIN` is only needed when the frontend and API share a parent domain
- If using Google sign-in, set `GOOGLE_CLIENT_ID` on the backend and `VITE_GOOGLE_CLIENT_ID` on the frontend, and add the production frontend origin to the Google OAuth client's authorized JavaScript origins

Auth cookies are `HttpOnly`, `SameSite=None; Secure` in production, and the API trusts one reverse-proxy hop (`trust proxy = 1`) for rate limiting.

# What Box'Lit Does

Box'Lit combines computer vision, audio cues, and structured drills to help you improve your boxing fundamentals through active training, not passive watching.

# Core Capabilities

## AI Punch Recognition

Detects:

Jab

Cross

Hook

Uppercut

Tracks:

Speed

Accuracy

Combo timing

Punch consistency

## Posture & Form Analysis

Using the phone camera, Box'Lit evaluates:

Shoulder rotation

Guard position

Stance balance

Elbow and wrist alignment

The AI highlights form breakdowns and suggests corrections.

## Audio & Visual Combo Trainer

Users train with guided drills:

Audio cues call out combos (e.g., “Jab, Cross, Hook”)

Visual prompts show timing and rhythm

AI checks whether you actually executed them correctly

This turns shadowboxing into structured skill practice.

## Technique Library (Curated YouTube)

Learn from:

Pro boxers

Coaches

Fight breakdowns

Videos are linked to:

Specific punches

Combos

Drills

So learning connects directly to practice.

## Boxer Profiles & Stats

View records and fighting styles of:

Legendary fighters

Current champions

These profiles help users:

Study styles

Choose training inspiration

Build boxer-specific drills

## Fight & Event Updates

Stay updated on:

Upcoming fights

Results

Fighter rankings

Integrated so fans and fighters stay connected to the sport.

## Why Box'Lit Is Different

Most boxing apps are content platforms.

Box'Lit is a training system.

Typical Apps	Box'Lit
Watch videos	Train with AI
Read stats	Punch in front of your camera
Learn theory	Get real feedback
No validation	Your form is analyzed

# How Training Works

Set up your phone facing you

Choose a combo or drill

Follow audio + visual cues

Throw punches

AI analyzes:

What you threw

How well you threw it

You get feedback and scores

Repeat, improve, progress

This creates a real skill loop:

Practice → Feedback → Adjustment → Improvement

🛠️ Tech Stack (High-level)

Frontend: React / React Native

Backend: Node.js + Express

AI & Vision:

Pose estimation (MoveNet)

Custom punch classification model

Video: YouTube Embedded API

Data: Boxer stats & fight data APIs

# Target Users

Boxing beginners training at home

Gym fighters improving fundamentals

Fitness users who want real combat workouts

Boxing fans who want to train like pros

# Future Vision

Planned upgrades:

Personalized training plans

Fighter-style simulation (e.g., “Train like Tyson”)

Progress tracking & skill levels

Competitive leaderboards

Sparring mode (camera-based)

# Summary

Box'Lit isn’t about watching boxing.

It’s about becoming better at it.

Your phone becomes a boxing coach, not just a screen.
