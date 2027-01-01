# WorkUpdate – Deployment & Architecture Guide

## Architecture Summary
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa`, Recharts, `jspdf` + `jspdf-autotable`, `xlsx`
- **Backend**: Node.js + Express (`server.ts`) with `tsx`
- **Database**: PostgreSQL (Cloud SQL) via Drizzle ORM (`src/db/schema.ts`)
- **Authentication**: Firebase Authentication (verified server-side with `firebase-admin`)
- **Background Notifications**: `node-cron` server-side scheduler (`*/5 * * * *`), `web-push` (VAPID), and Service Worker (`public/push-sw.js`)
- **Automated Backups**: Daily `node-cron` snapshot (`02:00 UTC`) saved in PostgreSQL with JSON export

## Environment Variables
Configure the following variables on your hosting environment (see `.env.example`):
- `SQL_HOST` — PostgreSQL host or Cloud SQL Unix socket path
- `SQL_USER` — Application read/write database user
- `SQL_PASSWORD` — Database user password
- `SQL_DB_NAME` — Database name
- `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` — Schema migration credentials (`drizzle-kit`)
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` — Optional custom Web Push VAPID keys (if omitted, the server generates and persists a keypair inside the `app_settings` table)

## Database Schema Push
```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts --force
```

## Build & Production Run
```bash
npm install
npm run build
NODE_ENV=production npm start
```

## HTTPS & Background Web Push Notes
- Web Push and Service Workers require HTTPS (automatically provided on AI Studio / Cloud Run deployments).
- Android Chrome, desktop Chrome, Edge, and Firefox receive push notifications even when WorkUpdate is closed.
- iOS Safari requires adding WorkUpdate to the Home Screen (iOS 16.4+) before enabling Web Push notifications.
- Email/Password authentication works once enabled under **Authentication → Sign-in method** in the Firebase Console; Google Sign-In is preconfigured out of the box.
