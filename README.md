# BATTLE WORLD
**WHERE UNIVERSES COLLIDE**  
An official StoryLoft product.

## Stack
- Responsive HTML/CSS/JavaScript frontend (Firebase CDN modules)
- Firebase Authentication, Cloud Firestore and Firebase Storage
- Vercel serverless API
- Groq chat completions for evidence-based battle analysis
- PWA shell caching for installed web apps

## Firebase setup
1. Select project `battle-world-61edc`.
2. Enable Authentication > Sign-in method > Email/Password.
3. Create a Firestore database.
4. Publish `firestore.rules` in Firestore Database > Rules.
5. Enable Firebase Storage and publish `storage.rules` in Storage > Rules.
6. Keep the Firebase web configuration in `config.js`. It is public client configuration, not a server secret.

## Vercel setup
1. Import the GitHub repository into Vercel. Choose Framework Preset: Other.
2. Add `GROQ_API_KEY` with your secret Groq key.
3. Optional: add `GROQ_MODEL`. The default is `openai/gpt-oss-120b`; select a model available to your Groq account.
4. Add `FIREBASE_SERVICE_ACCOUNT` as the complete service-account JSON string. Create it in Firebase Project settings > Service accounts. Never commit this JSON or expose it in frontend code.
5. Deploy. Use the deployed URL in the Android WebView wrapper.

## Implemented
- Email/password registration, login and password reset
- Home dashboard and navigation
- Character creation, editing and deletion
- Private source-file attachments in Firebase Storage (PDF, DOCX, TXT, HTML and images; 15 MB maximum)
- AI versus battle through the secure Vercel endpoint
- Live room creation, joining, character selection and shared verdict
- Battle history and profile
- Firestore and Storage security rules
- PWA shell caching

## Important limitations
- Source documents can currently be attached to a character dossier, but their contents are **not yet extracted or fed into the AI judge**. The AI currently evaluates the structured character fields entered in the Vault.
- Push notifications depend on the app wrapper / OneSignal project configuration. No Battle World OneSignal App ID was supplied, so no fabricated ID or client integration is included.
- Leaderboards, public character sharing, friend systems, achievements and admin tools are not included in this release.
- Firestore rules and app behaviour should be tested in Firebase Emulator or a test project before public launch. Security rules are not a substitute for server-side abuse monitoring.

## Deploy checklist
- [ ] Email/Password enabled
- [ ] Firestore database created
- [ ] Firestore rules published
- [ ] Storage bucket enabled
- [ ] Storage rules published
- [ ] `GROQ_API_KEY` configured in Vercel
- [ ] `FIREBASE_SERVICE_ACCOUNT` configured in Vercel
- [ ] `GROQ_MODEL` checked if overriding default
- [ ] Vercel deployment tested on mobile
- [ ] Android wrapper points to deployed HTTPS URL
