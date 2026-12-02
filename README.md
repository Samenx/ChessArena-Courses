# Chess Arena

## Run locally

The app uses PostgreSQL. pgAdmin is the management app; connect it to a running PostgreSQL server first, then create a database named `chessboard_press`.

Create a `.env` file in the project folder:

```env
DATABASE_URL=postgresql://postgres:YOUR_POSTGRES_PASSWORD@localhost:5432/chessboard_press
API_PORT=3001
API_HOST=127.0.0.1
```

Use the PostgreSQL role password, not the pgAdmin master password. URL-encode special characters in the password (for example, `@` becomes `%40`). Keep `.env` private; it is ignored by Git.

Install dependencies, initialize the schema and start the app:

```sh
npm install
npm run db:setup
npm run dev
```

Open the Vite URL printed by `npm run dev` (usually `http://localhost:5173`).

## Admin access

For a fresh database, set `ADMIN_EMAIL` and a private `ADMIN_PASSWORD` of at least 12 characters in `.env` before running `db:setup`. Setup creates that administrator only when no administrator exists and the address is not already registered. It does not reset passwords or promote existing accounts. Existing databases retain their current admin accounts.

Only admins can open Admin Studio or use the server routes that create, edit, publish, delete books, upload media, change the hero image, and review user accounts. Regular signed-in users can create folders, save PGN lines, choose which color to play, and practice against automatic replies. A completed practice updates the line's review count.

## Database and payments

`db:setup` creates the relational schema and inserts the sample course catalogue only if the `books` table is empty. It does not delete existing data. Course content, user accounts, orders, saved lines, and hero image settings are stored in PostgreSQL. Cart contents remain in the browser until an order is created.

Set `PAYMENTS_MODE=beta` only for local testing. Beta checkout creates `test_paid` orders and grants test access; it does not collect card details or take payment. Checkout is disabled when the setting is absent or set to another value. Real orders must be confirmed by a payment provider before they are marked `paid`. A book must have at least one lesson before checkout. Free courses use a separate enrollment flow. Orders, enrollments, library access, cart items, course progress, categories, and course content are stored in PostgreSQL. Guest cart items are also stored in PostgreSQL and move to the account when the user signs in.

`npm run db:migrate` applies ordered, transactional SQL migrations recorded in `schema_migrations`. `db:setup` also applies pending migrations after the existing idempotent schema script.

## Personalized chess bots

Learners can build a bot that imitates one real player from their standard games on Lichess, Chess.com or a PGN file. There are three kinds:

- **Fast**: the latest 50 games. Free to build and to play, as often as you like; one per account without a subscription.
- **In-depth**: 200 games. Needs **Pro**, which also allows up to 10 bots.
- **Master**: up to 2,000 games, every position at full depth. Needs **Premium**, which also opens every paid course while it lasts.

When a subscription ends, nothing is deleted: In-depth and Master bots lock until it is renewed (or can be switched to Fast), and only the account's chosen free bot keeps playing. Bots are built on the owner's device; long builds resume where they stopped. Learners pay manually and an admin confirms the payment in **Studio → Chess bots**, where the Pro and Premium lengths, prices and payment instructions are set.

All chess analysis runs on the visitor's own device, never on the server: Stockfish 19 (the "lite",
single-threaded WebAssembly build from the `stockfish` npm package) runs in Web Workers, one per spare
CPU core (`src/engine/pool.js`). That covers building a bot (`src/botcore/build.js`, driven by
`src/bots/builder.js`), the bot's moves in a game (`src/botcore/select.js`), hints, and game reviews
(`src/botcore/gameAnalysis.js`). The server only fetches games from Lichess / Chess.com, checks and stores
results, and keeps the rules and clocks of every game, so it stays light however many people build bots.

The engine files are served from `node_modules/stockfish/bin` at `/engine/sf19/`, with Stockfish's GPL
licence at `/engine/sf19/COPYING.txt`; the Terms page links to the engine's source code, as the GPL
requires when the engine is sent to browsers.

How a bot decides: candidates come from Stockfish (MultiPV), the player's moves in the same and similar positions, and forcing tactical ideas. Any move Stockfish did not list is evaluated separately (`searchmoves`), so a player's favourite dubious line is scored, never discarded. A per-player model trained on the player's own decisions then picks the move. Its temperature is calibrated so the bot's mistake rate matches the player's. Each version is tested on the player's most recent games, which are held out from training, and only replaces the active version if it predicts the player better than plain Stockfish.

`npm run bots:selftest` builds a bot from a synthetic player with known habits (the unsound 4.Bxf7+, the dubious 3...Nd4, a liking for checks) and checks that the bot reproduces them. It needs `BOT_SELFTEST_DATABASE_URL` pointing at a throwaway database.

Not implemented yet: rating calibration by simulated games against reference engines (strength is matched by mistake rate instead), detection of decoys and deflections (in-between moves are approximate). Games can be played with an optional clock (3+2, 5+0, 10+0, 15+10); the server keeps the time, take-backs are off in timed games, and the time control whose behaviour the bot imitates is chosen separately.

## Tests

`npm test` runs the unit tests. The route-level access tests start a real API server and need a **throwaway** database (they create accounts and courses in it):

```sh
createdb chessarena_test
TEST_DATABASE_URL=postgresql://postgres:PASSWORD@localhost:5432/chessarena_test npm run test:integration
```

Without `TEST_DATABASE_URL` they are skipped.

## Backups

`npm run db:backup [label]` saves `backups/<label>-<time>.dump` with `pg_dump` and keeps the newest 20 (`BACKUP_KEEP`). Take one before running new migrations on a database you care about. Restore with `pg_restore --clean --if-exists -d "$DATABASE_URL" backups/<file>.dump`.

## Deploying with Docker

`docker compose up -d --build` starts PostgreSQL, the API (which also serves the built site on port 3001) and the bot worker with a native Stockfish. On first start, run `docker compose run --rm api node db/setup.js` to create the schema, sample courses and the admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD`. Set `APP_URL` to the public address (used for email links, canonical links and the sitemap), `COOKIE_SECURE=true` behind HTTPS, and `TRUST_PROXY=true` behind a reverse proxy. Uploaded media live in the `uploads` volume.

CI (`.github/workflows/ci.yml`) runs the unit tests, the route-level access tests against a PostgreSQL service, and the production build on every push and pull request.
