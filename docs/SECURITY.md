# Security Architecture – ShadowSlayers Bot

## 1. Credential & Secret Boundaries
- **Frontend (GitHub Pages / Vite SPA)**: Zero private secrets. Never contains `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_SECRET`, `FIREBASE_PRIVATE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `SESSION_SECRET`.
- **Trusted Runtime**: `apps/bot/src/main.ts` runs on Lunafy and owns the Discord Gateway and Firestore Admin SDK. The separate `server.ts` API owns OAuth2 exchanges, session verification, capability checks, and trusted database routes. The API does not open a Gateway or run on Lunafy; live actions use signed Firestore commands executed by the bot.

## 2. Authentication & Session Model
- **Discord OAuth2 (Popup + State Verification + Default-Deny)**:
  1. Dashboard requests `/api/auth/discord/url` (receives CSRF `state` with 5-minute TTL bound on server).
  2. Popup opens Discord's `https://discord.com/oauth2/authorize` directly (works safely inside cross-origin iframes).
  3. `/auth/callback` verifies `state`, exchanges `code` server-side, fetches `/users/@me` and `/users/@me/guilds`, then intersects guilds where the user is an owner/Administrator/Manage Server with guilds where the bot is installed and the user still qualifies by live role permissions. The resulting signed session is guild-scoped and revalidated against Discord before each protected API operation.
  4. `postMessage` and CORS restrict origins explicitly to configured `APP_URL` / `ALLOWED_ORIGINS` (never wildcard `*`).
- **Sign-in**:
  - Dashboard authentication is Discord OAuth2 only; passcode claim and login routes are removed.
- **Session Transport**:
  - Client holds bearer token in React memory only (never `localStorage` or `sessionStorage`), paired with `Authorization: Bearer <token>` headers and `Origin`/`X-Requested-With` verification on mutations.

## 3. Role Hierarchy, Discord OR-Combination & RBAC
Clan rank hierarchy (`👑 Shadow King` > `🛡️ Shadow Council` > `⚔️ Warlord` > `🔥 Elite Warrior` > `🖤 ShadowSlayer` > `🌱 Recruit`) is enforced server-side in `packages/permissions/src/hierarchy.ts`:
- Moderators cannot warn, timeout, kick, or ban members of equal or higher clan rank; Discord bot role-position checks enforce `botHighestPosition > targetPosition`.
- Language roles (`🇬🇧 English`, `🇷🇺 Русский`), Class roles (`⚔️ Warrior`, `🔮 Sorcerer`, `🗡️ Swordsman`), and Notification roles carry zero moderation privilege and remain independent of clan ranks.
- Discord evaluates channel `Allow ViewChannel` overwrites via logical **OR** across roles; protected categories (`02`–`09`) explicitly deny `@everyone` `ViewChannel` so unverified members cannot bypass `📜 01 — GATE OF SHADOWS`, Class Halls stay isolated, read-only channels (`📜・rules`, `🏰・clan-announcements`, `📋・clan-roster`, etc.) deny ordinary member `SendMessages`, and `👑 07 — THE INNER SANCTUM` remains leadership-only.
- Automated setup never creates `👑 Shadow King` (`excludeFromAutoSetup: true`) and never auto-grants privileged permissions (`Administrator`, `ManageGuild`, `ManageRoles`, `BanMembers`).
- Ticket transcripts and `👑 07 — THE INNER SANCTUM` configs require verified leadership permissions.

## 4. Rate Limiting, Validation & AutoMod Safety
- All API endpoints validate request bodies with Zod (`packages/shared/src/validation.ts`).
- Per-IP sliding-window limits: `/api/auth/*` 30 requests/minute, OAuth callback 10/minute, guild mutation routes 60/minute, privacy deletion endpoints 5/minute, and guild backup export 10/minute. Responses include `Retry-After`; the in-memory limiter state is capped per process and is not shared across instances or restarts.
- Express trusts one proxy hop for client IP resolution. Deployments with multiple API instances must add a shared rate limiter or edge protection if a global per-IP limit is required.
- Audit logs are pruned on bot startup and daily according to each guild's configured retention period. Firestore log documents are deleted from the per-guild `logs` subcollection; cleanup errors are reported and retried.
- Self-service data deletion uses Discord OAuth identity verification and a purpose-specific HMAC token with a ten-minute lifetime. The token can call only the self-deletion route; guild-admin permissions are not required. Firestore deletion anonymizes matching audit and bot-control records and refuses to proceed while a related bot command is processing.
- AutoMod uses deterministic rules (never AI) and forbids automated permanent bans on uncertain triggers.

## 5. Security & Authorization Hardening (Phase 0.3 Audit)
1. **Unranked Member Privilege Escalation Prevention**:
   - `resolveClanRankFromRoleNames(memberRoles)` matches strictly against canonical clan hierarchy roles (`👑 Shadow King` through `🌱 Recruit`).
   - Members with no clan role (or only holding language/class/notification/verification roles) are assigned `clanRank: null` (never `'🌱 Recruit'`).
   - Members with `clanRank: null` possess 0 clan capabilities and are blocked from executing privileged commands.
   - Administrator-configured game rank labels are separate descriptive data and never grant bot capabilities.
2. **Reflected XSS Sanitization in `/auth/callback`**:
   - Error messages returned in 403 HTML denial bodies are sanitized with `escapeHtml(authz.reason)` to prevent script injection.
3. **Dynamic Discord OAuth2 Session Re-verification (`revalidateDiscordOAuthSession`)**:
   - Session tokens are re-checked against live Discord member roles and guild membership on each authorized API request (or via 30s cached REST checks).
   - If a member is kicked, leaves the guild (404), or is demoted below leadership (`⚔️ Warlord`), access is revoked immediately with HTTP 403.
   - If a member is promoted to a higher clan rank, capabilities are dynamically updated in the session in memory.
4. **Route Parameter Validation (`safeIdSchema`)**:
   - Express router parameter guard (`app.param('guildId', ...)`) enforces `safeIdSchema` on all `/api/guild/:guildId/*` routes, rejecting directory traversal characters (`..`, `/`) and malformed IDs before database operations.
5. **API-to-Bot Command Boundary**:
   - The API verifies session guild access and action-specific Discord permissions before it writes a typed command to Firestore.
   - Commands and results carry HMAC signatures from `BOT_CONTROL_SECRET`; the bot rejects unsigned or modified commands, claims each queued job transactionally, and executes only allowlisted operations for a guild currently in its Gateway cache. The API verifies result signatures before trusting a completion.
   - Both services must use the same Firestore project and a server-only `BOT_CONTROL_SECRET` of at least 32 characters. Firestore Security Rules do not protect Admin SDK writes.
6. **Offline Discord Operation Safety**:
   - The API checks the bot's Firestore heartbeat and connected guild list. Stale/offline status returns HTTP 503 without queueing the operation.
   - Discord errors are returned as failed command results; API routes preserve or update database state only according to the actual command result. If the API times out after the bot claims a command, the action outcome is unknown; inspect Discord before retrying.

## 6. Guild, Firebase, and Deployment Boundaries
- The API validates `:guildId` and checks it against the authenticated session's guild ID before accessing a guild document. The dashboard uses the returned session guild ID rather than a hard-coded primary guild.
- Firebase Admin credentials are server-only. Firestore Security Rules deny client access by default; the dashboard has no Firebase client SDK or Firebase Auth identity, so no direct browser read/write path is currently permitted. Do not weaken rules to make the Pages app appear functional.
- Production API sessions require a configured `SESSION_SECRET`; production bot and API processes require Firestore and the shared bot-control secret.
- `VITE_API_BASE_URL` is public origin configuration only, not a credential. The browser validates HTTPS (except localhost development) and rejects embedded credentials, query strings, and fragments. Never put private credentials in any `VITE_` variable.
- The GitHub Pages build is static and contains no Discord bot token, OAuth client secret, session secret, or Firebase Admin private key. The frontend build does not require Discord credentials.
- The separate API never performs Gateway operations itself; the signed bot-control queue is the only path for dashboard actions that require Discord Gateway access. The API must never open a second bot Gateway on Lunafy.


## Phase 1.4 threat model and verification

| Boundary | Abuse or failure | Control |
|---|---|---|
| Dashboard to API | A caller changes the server ID, signs in with a revoked role, or attempts repeated mutations | Signed sessions constrain guild IDs. Mutations and backup exports fetch current Discord access. Paths are validated, role policy applies to the target guild and authenticated mutations are rate-limited per guild and actor in each API instance. |
| API to Firestore | A draft, automation, template or private backup crosses guilds | API operations select guilds through the authorized path. Firestore guild writes use revisions. Exports authorize the current guild, set no-store and audit the export. Portable format omits live resource references and tenant data fields. |
| Firestore queue to Discord | A worker replays interrupted work or trusts another tenant's result | Signed operation and result, transactional claim, guild binding, expiry and worker-checked completion. An interrupted Discord command has an unknown outcome and is not automatically replayed. |
| Scheduled jobs | A restart, concurrent tick or stale write duplicates work | Status and attempt are compared transactionally. Only interrupted known data-only work may resume, up to three attempts. A potentially external outcome requires inspection. |
| Container and health probes | A public probe leaks a guild identifier or failure details, or the container depends on privileged hosting | Public liveness has no database dependency, readiness checks one metadata read, and responses contain no guild identifiers or bot status. Readiness transitions use structured logs. CI starts a non-root, read-only container with a local adapter and no external network. |

The automated checks exercise signed-session parsing, tenant-bound storage,
queue claims, simulated worker restart, retention confirmation, and a local
restore. Phase 1.5 requires testing with real Discord guilds and credentials.
In-memory API throttling is per instance. Discord role changes can still occur
between verification and execution. Scheduler recovery of local records is
separate from verifying delivery or expiry in Discord.

### Backup and restore rehearsal

Use **Settings → Export Backup JSON** in the intended guild. Treat the download
as private. It is an application export and is not a full Firestore backup.
Before approving a shorter retention period, save and verify the backup.

From a checkout on Android Cloud Shell, run `npm ci` and place the downloaded
JSON in Cloud Shell using **Upload file**. Run the following with the intended
Discord server ID and the uploaded filename:

```bash
npx tsx scripts/rehearse-guild-restore.ts YOUR_GUILD_ID backup.json
npx tsx scripts/rehearse-guild-restore.ts YOUR_GUILD_ID backup.json rehearsal-local.json
```

The first invocation only validates the single-guild backup. The second creates
a new private local file with module settings and portable templates in an empty
guild. It refuses to overwrite an existing file and never connects to Firestore.
This deliberately excludes users, Discord actions, audit history, jobs, credentials
and other operational records.

For a full data restore, use an approved managed Firestore export and rehearse
on a separately approved isolated database with bot/API writers offline. Record
the export location, source and destination, intended document scope, expected
counts and rollback checkpoint. Confirm the dry-run outcome and obtain explicit
approval before any production import or overwrite. This phase performs no
production import and creates no cloud resources.
