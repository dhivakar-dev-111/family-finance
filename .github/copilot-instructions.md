# Family Finance 2027 PWA — Project Rules

## Tech Stack (Already Installed)
- React + TypeScript + Vite
- Tailwind CSS v4 via `@tailwindcss/vite` plugin (DO NOT create `tailwind.config.js` or `postcss.config.js`; use `@import "tailwindcss";` in `src/index.css`).
- `firebase` v10+ modular SDK (`firebase/app`, `firebase/auth`, `firebase/firestore`). Never use `firebase/compat`.
- `lucide-react` for icons.
- `vite-plugin-pwa` for installable Android & iOS PWA.

## Core Engineering Rules
- Store all money values as positive integer paise (`amountPaise`, where ₹100 = 10000). Format display in INR (`₹1,250` or `₹1,250.50`) using `Intl.NumberFormat('en-IN')`.
- Store dates as `txnDate` (`YYYY-MM-DD`, local date) and `monthKey` (`YYYY-MM`) for fast monthly Firestore queries.
- Enable Firestore offline persistence via `initializeFirestore` with `persistentLocalCache` and `persistentMultipleTabManager`.
- Mobile-first UI (max-width 480px centered container on desktop, bottom navigation bar with 3 tabs: Add, Budget, Goals, large thumb-friendly tap targets).
- Never hardcode Firebase credentials or personal emails; read from `import.meta.env.VITE_*`.
- Keep TypeScript strict with zero `any` types. Run `npm run build` after changes to verify zero compile errors.