# Deploying to Azure App Service

One Linux Web App runs the site, the API and the bot worker (`npm run start:prod` starts the web server
and the worker; the worker runs at a lower CPU priority). PostgreSQL is external (Neon, free plan).
Uploads live on the App Service disk under `/home`, which survives restarts and redeploys.
GitHub Actions (`.github/workflows/deploy-azure.yml`) tests, builds and deploys every push to `main`.

## Azure resources
| Resource | Tier | Cost |
|---|---|---|
| App Service plan (Linux) | **B1** (1 core, 1.75 GB) | about $13/month from student credits |
| Web App | Node 24 LTS | included in the plan |
| Managed certificate for the custom domain | free | $0 |

Free tier F1 is not enough: no custom domain, 60 CPU-minutes/day, no Always On (the worker would stop).

## Web App configuration
**General settings**
- Startup command: `npm run start:prod`
- Always On: **On** (keeps the bot worker running)
- HTTPS Only: **On**
- SCM Basic Auth Publishing Credentials: **On** (needed for the publish profile GitHub uses)
- Health check path: `/api/live` (does not touch the database, so it can sleep)

**Application settings** (never commit these; generate new values, do not reuse local ones)
| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `APP_URL` | `https://<app>.azurewebsites.net`, later `https://<your domain>` |
| `COOKIE_SECURE` | `true` |
| `TRUST_PROXY` | `true` |
| `DATABASE_URL` | Neon connection string, with `?sslmode=require` |
| `MEDIA_DIR` | `/home/data/uploads` |
| `STOCKFISH_PATH` | `/home/site/wwwroot/bin/stockfish` |
| `BOT_ANALYSIS_ENGINES` | `1` |
| `BOT_PLAY_ENGINES` | `1` |
| `BOT_REVIEW_ENGINES` | `1` |
| `SCM_DO_BUILD_DURING_DEPLOYMENT` | `false` (the workflow ships a finished build) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | first start only (password 12+ characters); **delete `ADMIN_PASSWORD` once the admin exists** |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | optional; Google redirect URI is `APP_URL` + `/api/auth/google/callback` |
| `SMTP_URL` / `MAIL_FROM` | optional; password-reset and confirmation emails |
| `CHESSCOM_CONTACT` | optional; a contact address Chess.com asks API clients to send |

Not needed on Azure: `PORT` (Azure sets it), `API_HOST`, `PAYMENTS_MODE`, `WORKER_WAKE_PORT` (defaults to 3091).
The server refuses to start in production with unsafe settings and prints what to fix in the log stream.

## GitHub
- Repository variable `AZURE_WEBAPP_NAME`: the Web App's name.
- Repository secret `AZURE_WEBAPP_PUBLISH_PROFILE`: the Web App's publish profile (Overview → Download publish profile).

## First start
On an empty database the server creates the schema and runs the migrations by itself, then creates the
admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Sample courses are never added in production.

## Keeping the database free (Neon)
Neon's free plan sleeps after 5 idle minutes and pauses when its monthly compute runs out. The app is built
to let it sleep: the health probe skips the database, the brand name is cached, session cleanup runs only
while the site has visitors, and the worker checks for jobs every 30 minutes when idle (the web server wakes
it immediately when a bot build or game review is queued).

## Custom domain
Web App → Custom domains → Add: a CNAME `www` → `<app>.azurewebsites.net` (or an A record for the apex)
plus the `asuid` TXT record Azure shows. Then add a free managed certificate, set `APP_URL` to the domain,
and update the Google OAuth redirect URI.
