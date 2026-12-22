# SwiftTrack

SwiftTrack is a parcel tracking application with a React customer site and administrator dashboard, an Express API, and a SQLite database powered by sql.js. Administrators record shipment and tracking-event updates; the app does not simulate GPS or claim live carrier integrations. Public tracking responses omit customer names, contact details, street addresses, and administrator notes.

## 1. Technologies

- React 18, React Router, Vite, and Lucide icons
- Node.js and Express 4
- SQLite through sql.js
- Zod request validation, bcryptjs password hashing, JWT-backed HTTP-only cookies, Helmet, and express-rate-limit

## 2. Requirements

- Node.js 20 or later
- npm
- Docker only if using the included container image

## 3. Install and configure

From the project directory:

```powershell
npm ci
Copy-Item .env.example .env
```

Edit `.env` for local use. Replace `JWT_SECRET` and `ADMIN_PASSWORD`; the example values are intentionally rejected by the server. Keep `.env` private: it is excluded from Git and Docker build contexts.

## 4. Development

```powershell
npm run dev
```

Open `http://127.0.0.1:5173`. Vite proxies `/api` requests to the Express API on port `3001`. Alternatively, run `npm run dev:client` and `npm run dev:server` in separate terminals.

Do not open `dist/index.html` directly with a `file://` URL. For a production-like local preview, run:

```powershell
npm run build
npm start
```

Then open `http://127.0.0.1:3001`. The Express process serves both the built frontend and API.

## 5. Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | In production | Set to `production` for production cookie settings, demo-data suppression, and container network binding. |
| `JWT_SECRET` | Yes | Unique random secret, at least 32 characters in production. Never use a sample or placeholder. |
| `ADMIN_EMAIL` | First database initialization | Email for the first administrator. Must be valid. |
| `ADMIN_PASSWORD` | First database initialization | Initial password, at least 12 characters and not a placeholder. It is hashed before storage. |
| `PORT` | No | HTTP port; defaults to `3001`. Hosting platforms commonly supply this automatically. |
| `HOST` | No | Bind address override. Defaults to `127.0.0.1` outside production and `0.0.0.0` in production. |
| `SQLITE_DATABASE_PATH` | No | SQLite file path. Defaults to `server/data/swifttrack.sqlite`; set it to a path on persistent storage in production. |
| `TRUST_PROXY` | Only behind a proxy | Set to `1` only when the app is behind exactly one trusted reverse proxy. |

On the first database initialization, production requires both administrator variables. After the administrator exists, those two variables may be omitted on later starts. Changing them does not change an existing administrator account. The JWT secret remains required at every production start.

## 6. Database and administrator setup

The database schema and migrations initialize automatically at server startup. Local data is stored in `server/data/swifttrack.sqlite`; database files are ignored by Git. A new non-production database receives sample shipments for development. Production databases are never seeded with demo records.

Create the initial production database only after setting the production environment and initial administrator credentials. Sign in through the admin login page. The application stores password hashes, not plaintext passwords.

## 7. Shipment workflows

After signing in, use the admin dashboard to:

1. Create a shipment. The API validates the fields and assigns a unique `ST-YYYY-XXXXXX` tracking number.
2. Search, filter, inspect, edit, or delete shipments.
3. Update shipment status and location, or add dated tracking events. Events are stored separately and remain in history.
4. Share the generated tracking number with the customer.

Public tracking is available from the homepage and at `/track/<tracking-number>`. Public data contains shipment route, service, status, timestamps, current location, and tracking events only; private sender/recipient details and internal notes are not returned.

## 8. API and health check

- `GET /api/health` — process health endpoint.
- `GET /api/track/:trackingNumber` — public shipment status and event history.
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` — administrator session.
- `GET /api/admin/dashboard`, `GET /api/admin/shipments` — protected overview and shipment search.
- `POST /api/admin/shipments`, `PUT /api/admin/shipments/:id`, `DELETE /api/admin/shipments/:id` — protected shipment management.
- `GET /api/admin/shipments/:id/events`, `POST /api/admin/shipments/:id/events` — protected tracking-event management.

The frontend and API are designed to share one origin; CORS is not enabled. If hosting the frontend separately, configure an explicit trusted-origin policy before deployment rather than enabling wildcard CORS.

## 9. Tests and tracking checks

Run the build and automated API/database workflow tests:

```powershell
npm run build
npm test
```

Development sample tracking numbers (only present in a newly initialized non-production database):

- `SW-12AB34-CD56` — in transit
- `SW-6F93A2-884C` — delivered
- `SW-8CD741-A2F0` — registered

An unknown but well-formed tracking number returns not found. Do not rely on sample records in production.

## 10. Production deployment

Build and run the Express application as one web service. It serves the Vite build and `/api` routes from the same origin:

```powershell
npm ci
npm run build
npm prune --omit=dev
npm start
```

Set `NODE_ENV=production`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` as secret environment variables for the first boot. Configure the platform's `PORT`. Attach a durable writable volume and set `SQLITE_DATABASE_PATH` to a file on that volume. Terminate public HTTPS at the hosting platform or a reverse proxy; do not expose the app over public plain HTTP. In production, the administrator cookie is Secure, HTTP-only, and SameSite strict.

The API binds to all interfaces in production by default, as required by most containers and PaaS services. Keep the service behind the platform's HTTPS ingress/reverse proxy. Set `TRUST_PROXY=1` only after confirming there is exactly one trusted proxy hop; incorrect proxy trust can affect client IP handling and rate limits.

### Docker

Build the image:

```powershell
docker build -t swifttrack .
```

For a local container, provide strong secrets through your deployment secret manager (do not put them in the image), and mount persistent storage at `/app/server/data`, which is the default database directory:

```powershell
docker run --name swifttrack -p 3001:3001 `
  -e NODE_ENV=production `
  -e JWT_SECRET="<unique-random-secret-at-least-32-characters>" `
  -e ADMIN_EMAIL="admin@your-domain.example" `
  -e ADMIN_PASSWORD="<unique-password-at-least-12-characters>" `
  -v swifttrack-data:/app/server/data `
  swifttrack
```

The image installs only server runtime dependencies in its final stage and runs as the non-root `node` user. If mounting a host directory, grant that user write access. For local preview visit `http://127.0.0.1:3001`; production must use HTTPS through an ingress.

## 11. Hosting choices and database limits

This architecture is appropriate for a modest-traffic, single-instance deployment with a durable disk:

- **A VPS or VM** with a persistent attached disk and a reverse proxy gives the most control. Configure HTTPS, service restart policies, firewall rules, backups, and monitoring yourself.
- **Render** can run the web service with an attached persistent disk. Its default filesystem is ephemeral; only files under the disk mount path persist, and persistent disks are available for paid services. Mount the disk at `/app/server/data` for the default Docker database location (or configure `SQLITE_DATABASE_PATH`). See [Render persistent disks](https://render.com/docs/disks).
- **Railway** supports service volumes and is a reasonable single-service option. Its volume deployment limitations include no replicas for a service using a volume and a short period of downtime during deployments. See [Railway volumes](https://docs.railway.com/reference/volumes).
- **Fly.io** supports persistent volumes attached to Machines. A volume belongs to one host/Machine and is not replicated or shared automatically; a single-volume SQLite deployment is therefore a single-instance setup requiring its own backup strategy. See [Fly.io volumes](https://fly.io/docs/volumes/overview/).
- **Vercel Functions** are not suitable for this SQLite file-backed Express deployment: their filesystem is read-only except for temporary `/tmp` storage, which is not durable or shared between function instances. See [Vercel filesystem support](https://vercel.com/docs/functions/runtimes#filesystem-support).

sql.js loads the complete SQLite file into process memory and exports the database back to disk after writes. Use one application process and one writer against a local persistent disk. Do not run multiple app replicas against separate local volumes and expect shared data, or place multiple writers on an ordinary shared network filesystem. For horizontal scaling, high availability, or larger workloads, migrate the database layer to a managed server database such as PostgreSQL and use a shared rate-limit store; this requires application changes.

The login and tracking rate limiters use in-process memory. Their counters are not shared across instances or retained across restarts, another reason this application is currently a single-instance design.

## 12. Backups and maintenance

- Back up the SQLite file on the persistent volume regularly, encrypt backups, restrict access, and retain copies outside the hosting account/region.
- Prefer a quiesced backup: stop writes (or stop the service) before copying the database file. Test restoring a backup to a separate database path and verify login, shipment records, and event history before relying on it.
- Monitor free disk space, process memory, startup logs, health checks, and failed requests. Express logs request errors to standard error; collect these through the host's log service.
- Rotate the JWT secret and administrator credentials through a planned maintenance process. A JWT secret rotation invalidates existing sessions. Changing `ADMIN_PASSWORD` in the environment does not reset the stored administrator password.
- Keep Node.js and npm dependencies patched; run `npm audit` and review any reported advisories before upgrades.
- Test upgrades and database migrations against a copy of the production database before deployment. Keep a recoverable backup before each schema-affecting release.

## Deployment status

Builds, automated tests, and an isolated production-mode smoke test should be run before release. A successful local check does not verify a hosting provider's environment, TLS, volume mount, DNS, secrets, or backup restoration; those must be confirmed in the actual deployment environment.
