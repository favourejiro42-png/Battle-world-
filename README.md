# BATTLE WORLD

**Where Universes Collide.** An official StoryLoft product.

BATTLE WORLD lets users build a Character Vault from fictional sources, run
evidence-led AI analyses, join synchronized two-player **Live AI Battles** on
separate devices, and compete on a server-computed **Elo leaderboard**.

---

## 1. Architecture

| Layer | Technology |
|---|---|
| Frontend | Responsive vanilla ES modules (`index.html`, `app.js`, `styles.css`), dark purple / black / blue / gold cosmic theme |
| Client data | Firebase Authentication + Cloud Firestore web SDK 13 |
| Parsing | PDF.js 3.11 (selectable PDF text), Mammoth.js 1.6 (DOCX), native TXT/HTML parsing |
| AI | Groq `openai/gpt-oss-120b`, called only from secure serverless functions |
| Backend | Vercel Node.js functions (`api/`) with shared server modules outside `api/` (`server/_lib/`), Firebase Admin SDK, ID-token verification, transactions and rate limiting |
| Competitive logic | Server-side Elo (start 1000, K=32), idempotent finalized-battle records |
| Android wrapper | FreeWebToApp owns push notifications; no OneSignal / duplicate push SDK |

The frontend never writes authoritative state: rooms, battle timelines,
verdicts, ratings and verified results are created exclusively through Admin
SDK transactions behind authenticated API routes.

## 2. File map

```
index.html                  Mobile app shell: header, fixed bottom nav (Home/Versus/Live/Vault/Rankings/Profile), splash sheet
styles.css                  Neon purple / blue / gold cosmic design system (mobile-first, max-width 520px)
app.js                      Frontend screens, Firestore listeners, extraction UI, live battle client + room chat
firebase.js                 Existing Firebase web config (project battle-world-61edc)
assets/splash.jpg           Key-art splash background
assets/icon.jpg             App / brand artwork used as favicon
package.json                Server dependencies (firebase-admin)
vercel.json                 Function runtime configuration
firestore.rules             Production Firestore security rules (incl. participant-only room chat)
api/groq.js                 Protected AI endpoint (character, versus battle, document extraction)
api/leaderboard.js          Verified Elo leaderboard (paginated)
api/rooms/create.js         Host creates a room, receives a unique code
api/rooms/join.js           Guest joins by code; safe rejoin for existing participants
api/rooms/patch.js          Participant character selection + readiness (ownership verified)
api/battles/start.js        Host starts: validates characters, generates ONE shared timeline
api/battles/finalize.js     Idempotent settlement: Elo, verifiedBattles, aggregates
server/_lib/admin.js           Admin SDK initialisation from FIREBASE_SERVICE_ACCOUNT
server/_lib/auth.js            Bearer Firebase ID-token verification
server/_lib/ratelimit.js       Per-user sliding-window rate limits in _rateLimits
server/_lib/elo.js             Pure Elo engine (unit tested)
server/_lib/groq.js            Shared Groq client; secrets never reach the browser
server/_lib/rooms.js           Shared room helpers and public room shape
scripts/test-elo.mjs        Elo unit test (node scripts/test-elo.mjs)
```

### Interface notes

- Mobile-first neon UI with a fixed six-tab bottom bar; sub-pages (create, extraction, analysis, room, settings) open with a back button.
- Screens implemented to the supplied design set: welcome/auth, home command deck, Versus Arena with battle settings, Live Lobby with room codes and chat, Character Vault with card grid, File Upload & AI Extraction with four-step stepper, Character Creation with image upload, AI Analysis with stat bars, Battle Simulation log, Rankings leaderboard, Profile with stats/achievements, Settings sheet.
- Fighter portraits use the character's uploaded image when present, otherwise a neon initial avatar; no external character artwork is bundled.

## 3. Required Vercel environment variables

| Variable | Required | Purpose |
|---|---|---|
| `GROQ_API_KEY` | Yes | Groq AI calls (analysis, extraction, matchups, battle narration) |
| `FIREBASE_SERVICE_ACCOUNT` | Yes | Full JSON of a Firebase Admin service-account key, stored as one env value |

Never commit either value. They are absent from the repository; `firebase.js`
only contains the public Firebase web configuration.

## 4. Firebase configuration steps

1. **Authentication** → Sign-in method → enable **Email/Password**.
2. **Firestore Database** → Create database (Native mode, production mode).
3. Publish `firestore.rules` in **Firestore → Rules** (or `firebase deploy --rules firestore.rules`).
4. **Project settings → Service accounts → Generate new private key**.
   Paste the entire JSON into the Vercel variable `FIREBASE_SERVICE_ACCOUNT`
   (JSON string, quotes escaped or kept as a single value).
5. **Authentication → Settings → Authorized domains** → add your Vercel domain
   (and any preview domains you use for testing).
6. No Cloud Storage bucket is required by this build.

## 5. Deployment

1. Push this folder to a GitHub repository (keep the `api/` folder and `package.json`).
2. Import the repository in Vercel. Framework preset: **Other**. Build command: none; Output: root.
3. Add the two environment variables above. Redeploy.
4. Publish the Firestore rules (step 4.3).
5. Open the deployed URL, sign up, create characters, and open Live Battles from a second device/browser to test a room.
6. Wrap the deployed URL with FreeWebToApp and configure its push settings there; do not add another push provider.

## 6. Firestore data model

| Collection | Writer | Purpose |
|---|---|---|
| `users/{uid}` | Client (own doc) | Display name, email, created time |
| `characters/{id}` | Client (own vault) | Character dossiers, including extracted drafts after review |
| `aiBattles/{id}` | Client (own) | Personal AI versus reports (not competitive records) |
| `rooms/{id}` | Admin API only | Code, participants, chosen characters, readiness, status, battle link |
| `battles/{id}` | Admin API only | One authoritative shared timeline: events, verdict, report, startedAt |
| `verifiedBattles/{id}` | Admin transaction only | Immutable settled result + rating deltas (idempotent) |
| `rankings/{uid}` | Admin transaction only | Elo rating, wins, losses, draws, battles, inconclusive |
| `characterRankings/{id}` | Admin only | Per-character verified aggregate |
| `universeRankings/{key}` | Admin only | Per-universe verified aggregate |
| `_rateLimits/{uid}/buckets/{name}` | Admin only | Sliding-window counters; clients denied by rules |

Timestamps for authoritative records use `serverTimestamp()`. Clients render
events from the shared `startedAt` plus per-event `delaySeconds`, so both
phones display the same sequence at the same pace; reconnecting devices
re-synchronize from the snapshot and never regenerate a battle.

## 7. Security and validation summary

- Every API route verifies a Firebase ID token; invalid/expired tokens return 401.
- Room creation, joining, character selection, battle start and finalization are rate limited per user (429 on excess).
- Battle start verifies room host, both participants, character ownership and required data before calling Groq.
- Only the host can start; only participants can read a private room or battle.
- Elo and verified records are written in transactions; duplicate finalization returns the existing record and applies no second rating change.
- Rules deny client writes on `rooms`, `battles`, `verifiedBattles`, `rankings`, aggregates and `_rateLimits`.

## 8. Implemented feature list

- Existing branding, cosmic theme, responsive mobile layout and navigation preserved.
- Email/password Firebase authentication with account creation and sign-out.
- Character Vault: create, edit, delete, search, universe filter, dossier detail modal.
- Document extraction: **PDF (PDF.js), DOCX (Mammoth.js), TXT, HTML**; progress feedback; scanned/image-only PDF warning explaining OCR need; empty/corrupt/over-large file handling.
- Extraction review interface: editable per-character draft cards, confidence badges (confirmed / interpreted / unknown), remove draft, per-card save to Vault; nothing auto-saved as fact.
- AI character analysis separating confirmed facts, interpretations, weaknesses and unknowns; AI versus matchups with evidence report and personal history.
- Live multiplayer: create room with code, join by code, directory of waiting rooms, presence/connection status, character pick from own vault, readiness flags, host-only start, locked room once live.
- Cinematic shared battle: two portraits, environment, eight-phase timeline (opening → verdict), synchronized progression from server timestamps, reconnect re-sync, identical verdict on both devices.
- Verified rankings: Elo 1000 / K=32, wins/losses/draws/inconclusive, win percentage, paginated global table, character and universe aggregate tabs.
- Profile: real rating, record, recent verified battles with rating deltas.
- Server-side validation, Admin SDK, Bearer auth, rate limits, transactions, complete Firestore rules.
- FreeWebToApp notification guidance retained; no duplicate push integration.

## 9. Verification performed

- `node --check` executed on every backend function, library file and `app.js` (syntax/parsing validation).
- `scripts/test-elo.mjs` executed: expected-score symmetry, win/draw/loss deltas, initial rating 1000, K=32.
- Static review of rules against each collection's writer (client vs Admin).
- Manual test checklist (two browsers/phones) for extraction, room flow, synchronized timeline and ratings:

| Test | Expected result |
|---|---|
| Upload TXT / HTML | Text extracted, AI draft produced, editable cards save to Vault |
| Upload DOCX | Mammoth extracts paragraphs; review card appears |
| Upload text-based PDF | Multi-page text concatenated; progress shows page count |
| Upload scanned PDF | Clear OCR-required warning; no false "success" |
| Two accounts: host create, guest join code | Both see same room, statuses and codes |
| Both select own characters + ready | Host START button enables; only host can start |
| Battle starts | Both devices receive identical event list/order/verdict |
| Disconnect one device mid-battle, return | Re-syncs to current phase; timeline not regenerated |
| Finalize twice | Second call returns existing record; ratings unchanged |
| Inconclusive verdict | No win/loss; battles counted, ratings unchanged |
| Unauthorized API call / foreign character / ranking write | Rejected by token check, ownership check or rules |

## 10. Known limitations / remaining work

- Groq narration quality depends on the model; review prompts discourage invented feats, but final judgment still relies on the supplied dossier.
- Character portraits use initial-letter art; uploaded character images were not in this build's scope.
- Push notifications rely on the FreeWebToApp wrapper; no custom FCM topic logic was added (by design).
- Social/chat inside rooms and tournament brackets are not implemented; the lobby supports one versus one verified battles.
- Full emulator-based rules integration tests require a Firebase project setup with the service-account key; rules were written and reviewed against the matrix above, and should be re-verified in Firebase emulator before public launch.
