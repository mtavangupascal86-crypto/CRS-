# CIVE Single-Door Campus Issue Reporting System

## Project foundation

This monorepo contains a React (Vite + Tailwind) frontend and an Express + Prisma + PostgreSQL backend.

### Setup

Create a PostgreSQL database named `cive_issues`, copy `backend/.env.example` to `backend/.env`, and set the URL to match your PostgreSQL credentials.

```bash
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

The migration and seed commands require PostgreSQL to be running and reachable through `DATABASE_URL`.

- Frontend: `http://localhost:5173`
- Backend health: `http://localhost:4000/api/health`
- Demo password: `CIVE@2026`
- Demo handler accounts: `PF-EST-001` (Miundombinu), `PF-ICT-001` (TEHAMA), `PF-WARD-001` (Hosteli), `PF-SEC-001` (Usalama), and `PF-ENV-001` (Mazingira)
- Demo administrator: `PF-ADMIN-001`

## Backend API

Sign in with `POST /api/auth/login` using `{ "ssoId": "...", "password": "..." }`. Send the returned access token as `Authorization: Bearer <token>`.

- `GET /api/auth/me`, `PATCH /api/auth/profile` (set or remove your profile photo), `GET /api/categories`, `GET /api/locations`, `GET /api/locations/qr/:slug`
- `POST /api/uploads` with multipart field `file` (JPEG, PNG, or WebP; maximum 5 MB)
- `GET /uploads/:filename` requires authentication and ticket access
- `POST /api/tickets`, `GET /api/tickets/mine`, `GET /api/tickets/queue`, `GET /api/tickets/:id`
- `PATCH /api/tickets/:id/status`, `PATCH /api/tickets/:id/resolve` (form field `resolution_note`, optional `proof_photo`)
- `POST /api/tickets/:id/dispute` (reporter reopens a resolution) and `POST /api/tickets/:id/close` (reporter confirms resolution)
- `GET /api/routing-rules` and `PATCH /api/routing-rules/:id` (admin only)

Ticket list endpoints accept `limit` (maximum 15) and `offset`. Replace the seeded demo password before using demo accounts outside local development, and configure a unique random `JWT_SECRET`.

## Reporting wizard

The mobile-first report wizard supports QR links such as `/report?loc=cive-lab-3`, indoor/outdoor location selection, optional outdoor GPS, anonymous reports, and browser-side photo compression (900 px maximum width, 180 KB target). Its three-step progress indicator, immediate submission feedback, and follow-up link help reporters understand what to do next. If connectivity drops after sign-in, a report is stored in IndexedDB and submitted when the connection returns; stable request IDs prevent duplicate tickets if a submission succeeds but its response is lost. The production build caches the app shell and public category/location data for offline use. For deployments where the API is hosted on another origin, set `VITE_API_BASE_URL` at build time; otherwise route `/api` and `/uploads` to the backend on the same origin.

The reporter dashboard lists the signed-in user's reports with status filters, pagination, ticket details, and update history. Skeleton placeholders keep the layout responsive while reports load. The account menu lets users upload or remove a profile photo and manage language, theme, and sign-out settings. Profile photos are stored with the authenticated account; language and theme preferences are remembered in the browser. The sign-in page cycles through locally stored campus, lab, and grounds illustrations every 30 seconds; users can pause the rotation, and the current transition finishes before the subtle zoom pauses. The slides are cached for offline use, and all animations respect the operating system's reduced-motion preference.

## Handler and administrator dashboard

Unit handlers see the queue for their assigned unit, with status filters, SLA deadlines, overdue indicators, ticket history, and reporter details (anonymous reporter identities remain hidden). They can record a short progress note and resolve a ticket with a required resolution note and optional proof photo. Administrators can review queues across all units or filter to one unit, and can update routing rules for each issue category and location zone, including its assigned unit and SLA. These screens use the role-protected `/api/tickets/queue`, status, resolution, and routing-rule endpoints.
