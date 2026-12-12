# Deployment & Operations

## Architecture

- **Lunafy:** one persistent Node.js 22 process running the compiled Discord bot only. No Express, Vite, dashboard files, HTTP listener, inbound port, or scheduler API.
- **GitHub Pages:** static Vite dashboard only.
- **Trusted API:** separate Node.js service built from `server.ts`; it serves authenticated `/api/*` routes and OAuth callbacks but does not start a Discord Gateway or scheduler. It must not be deployed on Lunafy.
- **Firestore:** shared persistent database and one-way bot-control queue. Bot and trusted API use Firebase Admin credentials only in their server environments.

The API is a necessary security boundary for the dashboard; GitHub Pages cannot call Firebase Admin or Discord privileged APIs directly. It validates each user's Discord permissions, signs authorized bot commands, and writes them to Firestore. The Lunafy bot polls and executes commands only for guilds in its Gateway session; no inbound Lunafy port is used. Live Discord/Firebase end-to-end testing is still required before production use.

### Does the API run on Firebase?

Not as currently implemented. Firebase provides Firestore for shared data; `server.ts` is a regular Express/Node.js API, not a Firebase Cloud Function. The trusted API is deployed separately on Google Cloud Run in the existing Firebase project.

At launch, the components fit together like this:

1. Keep the bot running as a persistent Node.js process on Lunafy. It connects to Discord and polls Firestore for authorized work.
2. Keep the trusted API on Cloud Run. Its HTTPS origin, server-side secrets, and Firestore runtime identity are configured there.
3. Keep the dashboard static on GitHub Pages and use the repository variable `VITE_API_BASE_URL` to point to the API's HTTPS origin.
4. Add the published Pages origin to the API's `ALLOWED_ORIGINS`, and register the API's `/auth/callback` URL as the Discord OAuth redirect.
5. Give the API and bot the same Firebase project and server-only `BOT_CONTROL_SECRET`. Do not put either service's secrets in dashboard variables.

### Current Cloud Run deployment

- Project: `shadowslayers-7f48f`
- Service and region: `shadowslayers-api` in `europe-west4`
- API origin: `https://shadowslayers-api-vloo4dmzfa-ez.a.run.app`
- Health endpoint: `GET /api/health` returned healthy with the Firestore adapter; dashboard-origin CORS preflight returned `204`.
- GitHub Actions variable `VITE_API_BASE_URL` is set to the API origin. The existing website's own dashboard build must use the same public value.
- Cloud Run runs as `shadowslayers-api@shadowslayers-7f48f.iam.gserviceaccount.com`, with Firestore access and access only to the API's required Secret Manager secrets. It uses Application Default Credentials; no Firebase service-account key is mounted in the container.
- Cloud Run is limited to one instance because OAuth state and rate-limit windows are currently held in process memory.
- API CORS currently allows the website origin `https://wolfyslayer.online`; the dashboard URL path does not belong in `ALLOWED_ORIGINS`.
- The GitHub Pages workflow exists, but Pages is not enabled. The planned website route `https://wolfyslayer.online/shadow-slayers/dashboard` returned `404` when checked, so the dashboard itself is not confirmed live there.
- Register `https://shadowslayers-api-vloo4dmzfa-ez.a.run.app/auth/callback` as an OAuth2 redirect URI in the Discord Developer Portal before testing sign-in. The API can generate the correct Discord authorization URL, but the full Discord callback flow has not been verified.

The Cloud Run image is built from `Dockerfile`. `.gcloudignore` excludes local environment files, the local `.data` database, dashboard files, tests, and generated outputs. Express is a production dependency. The API uses the Cloud Run service identity for Firestore rather than a downloaded service-account key.

### Changing API secrets

Use Google Cloud Console → Secret Manager to add a new version of the appropriate secret, then deploy a new Cloud Run revision so new instances receive it. Do not put secret values in the dashboard, website source, GitHub Actions variables, or chat.

| Secret Manager name | Used for | Rotation notes |
| --- | --- | --- |
| `discord-bot-token` | API's live Discord membership and permission checks | Update the bot host's `DISCORD_BOT_TOKEN` as well if the token is rotated. |
| `discord-client-secret` | Discord OAuth2 | Register the API callback URL in Discord Developer Portal; the client ID is a non-secret Cloud Run setting. |
| `session-secret` | Signing dashboard sessions and deletion tokens | Changing it invalidates existing sessions and outstanding deletion tokens. |
| `bot-control-secret` | Signing API-to-bot commands | The API and Lunafy bot must use the exact same value. Rotate both sides together. |

The Cloud Run service currently references each secret's `latest` version. After adding a version, deploy a new revision or update the secret reference to a specific version so the running service reloads it. `APP_URL`, `ALLOWED_ORIGINS`, `FIREBASE_PROJECT_ID`, and `DISCORD_CLIENT_ID` are configuration values, not secret values.

## Windows local development (PowerShell)

```powershell
npm ci
if (-not (Test-Path .env)) { New-Item -ItemType File -Path .env | Out-Null }
notepad .env
```

For local dashboard and OAuth testing, configure the API and frontend origins in the repository-root `.env`:

```dotenv
DATABASE_ADAPTER=firestore
PORT=3000
APP_URL=http://localhost:3000
ALLOWED_ORIGINS=http://localhost:5173
VITE_API_BASE_URL=http://localhost:3000
VITE_BASE_PATH=/
BOT_CONTROL_SECRET=<same random 32+ character secret for API and bot>
DISCORD_CLIENT_ID=<Discord application ID>
DISCORD_CLIENT_SECRET=<Discord OAuth client secret>
DISCORD_BOT_TOKEN=<bot token>
FIREBASE_PROJECT_ID=<Firebase project ID>
FIREBASE_CLIENT_EMAIL=<service account email>
FIREBASE_PRIVATE_KEY=<private key, with newlines encoded as \n>
```

For isolated tests without Firebase, use `DATABASE_ADAPTER=local`; API-to-bot actions require Firestore and the same project in both processes. Generate a control secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` and keep it server-side. `DISCORD_GUILD_ID` is not required: the bot discovers every guild where it is installed.

In the Discord Developer Portal, add `http://localhost:3000/auth/callback` as an OAuth2 redirect URI. Enable **Server Members Intent** and **Message Content Intent** under Bot → Privileged Gateway Intents. Keep the OAuth client secret and bot token server-side; never rename them with a `VITE_` prefix. `VITE_BASE_PATH=/` is the local default. The bot token is used by the API to verify live guild membership and permissions; configure it only in trusted server environments, never in the frontend.

Run the API, dashboard, and (when testing live Discord behavior) bot in separate terminals:

```powershell
npm run dev:dashboard
npm run dev:api
npm run dev:bot
```

The OAuth popup callback is registered on the API origin, while its response is sent only to the exact allowed frontend origin that initiated the flow. Builds and tests do not require Discord credentials:

```powershell
npm run build:bot
npm run build:dashboard
npm test
npm run lint
```

## Lunafy: bot-only deployment

### Manual GitHub build and Android download

The `Build Lunafy Bot` GitHub Action is build-only and never deploys or restarts the bot. It runs the locked install, repository security check, production dependency audit, TypeScript check, all automated tests, bot build, and startup validation. It then verifies a production-only dependency installation and uploads a ZIP artifact named `lunafy-bot-v<version>-<commit>` containing only:

- `dist-bot/index.js`
- `package.json`
- `package-lock.json`

From an Android phone:

1. Open the repository on github.com and select **Actions**.
2. Select **Build Lunafy Bot**, tap **Run workflow**, choose the intended branch, and tap the green **Run workflow** button.
3. Open the completed run and confirm every step is green.
4. Scroll to **Artifacts** and tap `lunafy-bot-v…-<commit>`. Android downloads a ZIP file directly.
5. In Lunafy, stop the bot, keep/export the currently working package as the rollback copy, upload and extract the new ZIP so `dist-bot/index.js` and both package files are at the application root.
6. Keep `MAIN_FILE=dist-bot/index.js`. Use `npm ci --omit=dev` as installation and `npm run start:bot` as the persistent start command.
7. Start the bot and verify its connected state, one existing read-only command, and the bot runtime/health indication in the dashboard. If it fails, stop it, restore the saved previous package, run `npm ci --omit=dev`, and restart.

The artifact never contains `node_modules`, `.env` files, credentials, private keys, tests, source files, dashboard/API builds, or local data. Lunafy's existing environment variables remain on Lunafy and must not be copied into the ZIP.

Build the bot on a CI/build machine using Node.js 22:

```sh
npm ci
npm run build:bot
```

Deploy `package.json`, `package-lock.json`, and the compiled `dist-bot/` directory. Configure these variables in Lunafy:

- `NODE_ENV=production`
- `DATABASE_ADAPTER=firestore`
- `DISCORD_BOT_TOKEN`
- `DISCORD_CLIENT_ID`
- `DISCORD_COMMAND_SCOPE=auto` (or `guild` / `global`)
- `BOT_CONTROL_SECRET` (same 32+ character secret as the trusted API)
- `DASHBOARD_URL` (the published HTTPS dashboard URL including its path, without query or fragment, for example `https://wolfyslayer.online/shadow-slayers/dashboard/` once that route is live)
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY` (newlines may be entered as `\n`)

Configure the same `BOT_CONTROL_SECRET` and Firebase project credentials on the API host. `DISCORD_GUILD_ID` is not required; the bot discovers installed guilds and registers commands in each guild.

Deploy the matching API and dashboard before updating Lunafy for Phase 0.9. The bot's `/setup` sends a private link. Open it, select **Sign in with Discord** and authenticate with the account that ran the command. The API requires current management permission in that guild and redeems the five-minute ticket once. The existing additive template tool remains available as `/legacy-setup` for explicitly enabled legacy guilds.

Lunafy installation and persistent startup commands:

```sh
npm ci --omit=dev
npm run start:bot
```

Configure `npm run start:bot` as the persistent process command. It validates configuration, initializes Firestore, starts the scheduler and Discord Gateway, registers slash commands, and handles SIGINT/SIGTERM. It does not open a port. The target's exact packaging/upload workflow has not been verified against Lunafy; no workspaces are assumed.

## Trusted API runtime configuration

Do not host the API on Lunafy. Cloud Run supplies `PORT`; configure the deployed service with:

`NODE_ENV=production`, `APP_URL` (the HTTPS API origin only), `ALLOWED_ORIGINS` (the exact dashboard origin), `DATABASE_ADAPTER=firestore`, and `FIREBASE_PROJECT_ID`. `DISCORD_CLIENT_ID` is a non-secret setting. `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_SECRET`, `BOT_CONTROL_SECRET`, and `SESSION_SECRET` are mounted from Secret Manager. The API's session and bot-control secrets were generated for this deployment; configure the same `BOT_CONTROL_SECRET` on Lunafy before bot-control operations are expected to work. Do not copy secret values into the dashboard or source repository.

The Cloud Run runtime identity uses platform Application Default Credentials for Firestore. Other hosts may continue using the existing server-side service-account credential fields. The API never starts a Gateway; live operations are sent to the bot through the shared Firestore queue.

### Manual Cloud Run deployment from GitHub

The `Deploy Cloud Run API` Action can run only when selected from `main`, requires the operator to type `shadowslayers-api`, uses the protected `production` GitHub environment, and serializes deployments so two production updates cannot overlap. It builds and tests before authenticating. Authentication is keyless GitHub OIDC through Workload Identity Federation; no Google credential is stored in GitHub.

`gcloud run deploy --source .` updates the image/revision while omitted flags preserve the service's existing environment variables, Secret Manager references, public URL, runtime service account, scaling, ingress, and other service settings. The workflow records the currently serving revision, verifies `/api/health`, and automatically sends 100% traffic back to that revision if health verification fails.

Repository owners must configure these GitHub **Actions variables** (not secrets):

| Variable | Value |
| --- | --- |
| `GCP_WIF_PROVIDER` | Full provider resource name, for example `projects/123456789/locations/global/workloadIdentityPools/github/providers/shadowslayers` |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Dedicated deployer email, for example `github-shadowslayers-deployer@shadowslayers-7f48f.iam.gserviceaccount.com` |

Also create a GitHub environment named `production`, add the repository owner as a required reviewer, prevent administrator bypass if available, and restrict deployment branches to `main`.

#### One-time Google Cloud setup from Android

These steps use Google Cloud Console in Chrome with **Desktop site** enabled and its browser-based Cloud Shell. They do not require a local computer. Replace `PROJECT_NUMBER` after the first command prints it; keep the repository spelling exact.

```sh
gcloud config set project shadowslayers-7f48f
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud projects describe shadowslayers-7f48f --format='value(projectNumber)'

gcloud iam service-accounts create github-shadowslayers-deployer \
  --display-name='GitHub ShadowSlayers Cloud Run deployer'

gcloud iam workload-identity-pools create github \
  --location=global \
  --display-name='GitHub Actions'

gcloud iam workload-identity-pools providers create-oidc shadowslayers \
  --location=global \
  --workload-identity-pool=github \
  --display-name='ShadowSlayers main deployments' \
  --issuer-uri='https://token.actions.githubusercontent.com' \
  --attribute-mapping='google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref' \
  --attribute-condition="assertion.repository=='Wolfyslayer/ShadowSlayers-Bot' && assertion.ref=='refs/heads/main'"

gcloud iam service-accounts add-iam-policy-binding \
  github-shadowslayers-deployer@shadowslayers-7f48f.iam.gserviceaccount.com \
  --role='roles/iam.workloadIdentityUser' \
  --member='principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/Wolfyslayer/ShadowSlayers-Bot'

gcloud projects add-iam-policy-binding shadowslayers-7f48f \
  --member='serviceAccount:github-shadowslayers-deployer@shadowslayers-7f48f.iam.gserviceaccount.com' \
  --role='roles/run.sourceDeveloper'

gcloud iam service-accounts add-iam-policy-binding \
  shadowslayers-api@shadowslayers-7f48f.iam.gserviceaccount.com \
  --member='serviceAccount:github-shadowslayers-deployer@shadowslayers-7f48f.iam.gserviceaccount.com' \
  --role='roles/iam.serviceAccountUser'

gcloud iam workload-identity-pools providers describe shadowslayers \
  --location=global \
  --workload-identity-pool=github \
  --format='value(name)'
```

The workflow selects a dedicated builder. Create it once and grant the deployer permission to use that specific account:

```sh
PROJECT_ID=shadowslayers-7f48f
BUILD_SA="shadowslayers-api-build@${PROJECT_ID}.iam.gserviceaccount.com"
DEPLOY_SA="github-shadowslayers-deployer@${PROJECT_ID}.iam.gserviceaccount.com"

gcloud iam service-accounts create shadowslayers-api-build --project="$PROJECT_ID" &&
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${BUILD_SA}" --role=roles/run.builder &&
gcloud iam service-accounts add-iam-policy-binding "$BUILD_SA" \
  --project="$PROJECT_ID" \
  --member="serviceAccount:${DEPLOY_SA}" --role=roles/iam.serviceAccountUser
```

Give the deployer `roles/serviceusage.serviceUsageConsumer` on this project. Keep Firestore and Secret Manager permissions on the API runtime identity. Scope the deployer's Service Account User grants to the dedicated builder and existing runtime identity.

On GitHub mobile: open **Settings → Environments → New environment**, create `production`, configure required reviewer and `main`; then open **Settings → Secrets and variables → Actions → Variables** and add the two values above. Do not add a JSON key.

To deploy: open **Actions → Deploy Cloud Run API → Run workflow**, select `main`, enter `shadowslayers-api`, run it, approve the `production` environment request, and confirm the health step and deployment summary are green.

#### Manual revision rollback from Android

The failed-health path rolls back automatically. For a later functional regression:

1. Open Google Cloud Console → **Cloud Run** → `shadowslayers-api` → **Revisions**.
2. Identify the last known-good revision from the successful workflow summary or revision list.
3. Select **Manage traffic**, set that revision to `100%`, set all others to `0%`, and save.
4. Open `https://shadowslayers-api-vloo4dmzfa-ez.a.run.app/api/health` and confirm `ok` is `true`; then verify dashboard sign-in and one read-only API function.

Rollback changes traffic only. It does not delete revisions, change secrets, modify Firestore, or rebuild the bot.

## GitHub Pages

1. Enable GitHub Pages with GitHub Actions as the source.
2. The repository **variable** `VITE_API_BASE_URL` is set to the public HTTPS API origin (origin only, no credentials or query string). It is configuration, not a secret.
3. The workflow supplies `VITE_BASE_PATH` from the repository name, executes `npm run build:dashboard`, and uploads `dist/`. No bot or Firebase credential is needed.
4. Configure the API's `ALLOWED_ORIGINS` for the published Pages origin. OAuth2 redirect URLs must target the trusted API's `/auth/callback`.

The Pages workflow has not yet been enabled in repository settings. The intended dashboard host is the existing website, not GitHub Pages. Build the dashboard for the website's route with `VITE_API_BASE_URL` set to the public API origin and `VITE_BASE_PATH=/shadow-slayers/dashboard/`; upload the resulting `dist/` contents to that route. The API CORS setting uses only `https://wolfyslayer.online`, without the route path. If `VITE_API_BASE_URL` is unset, the static build still succeeds, but authentication/data requests cannot reach an API. Static dashboard deployment never builds or restarts the bot.

## Firebase setup

1. Create or select a Firebase project and enable a Firestore Native database.
2. Keep browser access denied. The dashboard has no Firebase client SDK authentication or direct Firestore operation; Admin SDK requests bypass Firestore Security Rules.
3. Create a server-side service identity with the minimum required Firestore IAM permissions. The Cloud Run API identity already has `roles/datastore.user` for this project and uses Application Default Credentials.
4. Configure the bot's server-side Firebase credentials and the exact same `BOT_CONTROL_SECRET` in Lunafy and the trusted API only. The API's `BOT_CONTROL_SECRET` is held in Secret Manager; never commit a service-account JSON file or place an Admin credential/control secret in a `VITE_` variable.
5. Firestore Admin SDK requests bypass Firestore Security Rules. Preserve the API's authentication, guild-ID validation, capability checks, command signatures, and audit writes; Firestore rules do not replace these controls.

## CI

GitHub Actions uses Node.js 22 and `npm ci`. Independent bot and dashboard jobs build without live Discord/Firebase credentials. A separate quality job runs `npm test`, `npm run lint`, `npm run security:check`, and `npm audit --audit-level=high`.

### Phase 1.0 server templates

Deploy the matching API and dashboard first, then update the Lunafy package from
the same release. Template previews and applications use the signed Firestore
bot-control queue and require the connected bot. The bot and the actor need
Manage Channels, Manage Roles, and all permissions included in the template.
The dashboard also checks Manage Server and any configured role policy.

Open **Server template**, build and save a draft, then select **Preview Discord
changes**. Review resources, permission overwrites and module channel choices
before confirming. A conflicting existing resource stays intact. If a change
fails or Discord changes the plan, request a fresh preview before retrying.
Exact matches are retained. The module channel choices are saved as guild-scoped
Discord IDs. This phase does not add notification delivery to modules.

No manual Firestore migration or new environment variable is required. The bot
writes a short-lived application lease under the guild to prevent overlapping
template applications. The ordinary Phase 1.5 checklist covers live verification.

### Phase 1.1 guild feature selection

Publish the matching API and dashboard, then update the Lunafy bot. In the
dashboard, **Settings** lists module descriptions, bot permissions, dependencies
and the built-in command roots. Command choices apply to all subcommands under
that root. The bot refreshes guild registrations every two minutes while
running and checks the current settings when handling an interaction. The
global registration is reconciled to keep only the core /setup fallback when
global scope is active. The scheduler requires Community. Disabling Community
while Scheduler is active requires a separate confirmation in Settings.

Existing guilds keep their module configuration and built-in commands unless
an administrator changes the choices. No manual migrations, variables or new
bot permissions are required for these controls.

### Phase 1.2 custom commands

Publish the matching API and dashboard first, then update the Lunafy package
from the same release. In **Custom commands**, create a command, save the
draft, run a preview and confirm publication. Preview renders a sample reply
without executing effects. Editing a draft leaves the current published version
active until the new draft is published. Unpublishing stops execution immediately
and the Discord command list is reconciled on the next registration refresh.

Each guild can keep up to 20 custom commands. Role actions must be published by
the Discord server owner and apply only to the caller. In addition to configured
channel, permission and role restrictions, both the caller and the bot need
Manage Roles and must be allowed to manage the selected low-privilege role.
Discord mentions are suppressed. Explicit hyperlinks belong in the HTTPS button.

No manual migration or new environment variable is required. The role action is
optional and may require adding Manage Roles to the bot where it is used.

### Phase 1.3 portable templates and reusable automations

Publish the matching API and dashboard first, then update the Lunafy package
from the same release. The library inside **Server template** saves up to
eight portable templates per guild. Download or import the JSON from there.
Loading a saved or starter template fills the editor. Save, preview and confirm
through the ordinary template flow to make any Discord changes.

Enable **Community** to see **Reusable automations**. Create a disabled rule
for a member join or exact message in a text channel, choose a text channel for
the bot response, and save it. Only the Discord server owner can save an enabled
rule. The bot needs View Channel and Send Messages in the destination and the
existing Gateway intents for the chosen trigger. Status is shown in **Execution
history**. A run whose outcome is unconfirmed is not replayed automatically.
Bots and webhooks cannot trigger rules. Limits are one send per rule and six per
guild in a rolling minute, with up to 40 recent run records per guild.

No manual migration or new environment variable is required. The Phase 1.5
checklist records the deferred live multi-guild test.
