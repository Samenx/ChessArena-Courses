# Technical audit

Audit date: 2026-11-23

## Verified baseline

- Frontend production build: `npm.cmd run build` succeeds with Vite 6.4.6.
- Backend syntax: `node --check server/index.js` and `node --check db/setup.js` succeed.
- API health: the running API reports PostgreSQL connected.
- Course catalogue: `GET /api/books` returns HTTP 200.
- Installed core versions: React 18.3.1, Vite 6.4.6, chess.js 1.4.0, react-chessboard 4.7.3, pg 8.23.1.
- A Node test runner now runs 32 tests for exercise rules, lesson access and ownership, lesson page normalization and compatibility, localization, progress calculation, reordering validation, metadata validation, media signatures, and branding validation.
- Registration, purchase, and authoring flows were not exercised against the connected database because the project has no safe cleanup path for test records.

## Current implementation

The browser application is concentrated in `src/main.jsx` and a single large `src/style.css`. The React `App` owns navigation, API calls, authentication state, catalogue, cart, checkout, library, progress, and chess position state. `AuthorStudio`, `LessonSectors`, and `LessonContentBlock` are embedded in the same module. The interface has a `dark` state; the reader hardcoded dark surfaces, which caused a mismatch on navigation. The first theme fix now persists the choice and gives the reader a light palette as well.

The backend is a single Node HTTP server in `server/index.js`. It combines route matching, authentication, validation, SQL, file upload, and static serving. PostgreSQL access uses parameterized SQL. The schema in `db/schema.sql` is applied by the setup script and has additive `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements, but there is no ordered migration history.

## What works today

- React/Vite app and Node API start/build in the current environment; a pre-existing API instance is connected to PostgreSQL.
- Passwords are stored using scrypt with per-user salts; session tokens are random and stored as hashes in the database.
- Admin checks exist on course mutation, category creation, media upload, and user role changes.
- Courses/books, chapters, and lessons can be created and edited. Lessons persist a JSONB array of content blocks.
- The position editor uses chess.js to build FEN positions; line parsing and board moves also use chess.js.
- The marketplace has a persistent cart, order history, purchases, and library access. New paid checkout requests now return HTTP 503 because no payment provider is configured; no new order or purchase is created. Existing `test_paid` records remain readable as historical data, and free enrollment remains available.
- Free enrollment now has a dedicated table and authenticated API route; the storefront action and library ownership use that enrollment record.
- Student progress now stores the last lesson/page and per-lesson completion separately. Completion is explicit, idempotent, and determines the course percentage; free enrollments satisfy the same ownership check as purchases.
- Courses now store an `en` or `ar` language, defaulting existing records to English, and the API returns the metadata for course overview display.
- Instructors can create courses and manage their own courses only. Migration `005_course_ownership.sql` adds nullable `books.created_by` without changing existing rows; instructors see the published catalogue plus their own drafts, while admins retain global access. Brand settings and role management remain admin-only.
- Exercise completion is saved independently of lesson completion in `lesson_progress.completed_exercises` by additive migration `006_exercise_progress.sql`. The API confirms the exercise block belongs to an enrolled lesson, stores completion idempotently, and returns saved exercise IDs for the learner's lesson navigation.
- Lesson pages now use `lesson_pages` with ordering, schema version, and JSONB content blocks via additive migration `007_lesson_pages.sql`. Existing JSONB lesson blocks were copied one per page, reads prefer the page rows, and create/update routes dual-write the legacy content mirror and page records in one transaction.

## Partial, weak, or missing behavior

- Lessons retain a legacy JSONB block mirror and now also have first-class ordered pages with schema-versioned JSONB block arrays. Studio currently treats each content block as its own page; grouping multiple blocks into one page and rich-text editing remain absent. Students can navigate/resume pages and use the chapter/lesson table of contents.
- A line block is a single mainline. The trainer expects one SAN move at each student turn; it cannot represent alternate accepted moves or branch-specific paths.
- Incorrect line feedback names the expected SAN move, revealing the answer. Explanations are attached to line steps but are not a real move-tree transition model.
- The course overview now exposes the description through “About this course,” course language, instructor display name, outcomes, chapter structure, enrollment/purchase action, and learner progress for owned courses. Instructor profiles and a more complete instructor bio are still missing.
- Instructor profile metadata beyond the existing author display name is not modeled yet.
- The branching engine has visual authoring and student play. Exercise completion persists as a separate lesson-level progress record, while course percentage still counts explicitly completed lessons only.
- Lesson and sector navigation saves a resume position without completing the lesson. Students explicitly mark lessons complete, and cannot finish the course until each lesson is complete. Exercise-specific completion is not yet connected to this course progress model.
- Chapter/lesson authoring is a multi-screen custom form. Lesson deletion and chapter/lesson reordering are scoped to the course owner or an admin; route-level integration tests and chapter deletion/reordering semantics remain to be verified more broadly.
- The frontend still has substantial inline English copy. A small English/Arabic catalog, persistent language selection, document language/direction, and RTL/LTR layout rules now exist, but most marketplace and instructor copy remains untranslated and has not had full RTL usability verification.
- Global settings now cover the hero image and platform name, logo, and primary color. Theme choice is visitor-persistent and shared across light/dark surfaces, but the design token system and appearance coverage still need consolidation.
- The initial audit found that `/api/books` exposed full paid lesson payloads. The first implementation slice now filters lesson text, PGN, FEN, and content blocks for viewers without ownership; a live API check confirmed five unowned paid courses returned no lesson payload. Course API access still needs a broader authorization review as new lesson/page endpoints are added.
- `server/index.js` accepts a broad JSON body limit and has no centralized schema validation or general API error boundary. Uploads now check common media signatures against the claimed MIME type and responses set `X-Content-Type-Options: nosniff`; files are not decoded by a full media parser and upload security needs further review.

## Preserve

- Existing PostgreSQL records and the current book/chapter/lesson tables.
- Existing React, Vite, chess.js, and react-chessboard dependencies unless a concrete need justifies replacement.
- Parameterized database queries, hashed session tokens, and the existing authoring and study-line workflows while they are migrated.
- Legacy lessons and their `content` blocks; new models must remain readable alongside them during migration.

## Architectural risks and direction

1. **Application concentration:** extracting API, chess, lesson rendering, authoring, and localization modules is prerequisite to a maintainable redesign.
2. **Page and block compatibility:** lesson pages now have a versioned additive store and a legacy backfill; Studio still needs to preserve and edit multiple blocks within one page.
3. **Unvalidated JSONB:** content blocks and future move trees need versioned schemas and server-side validation before persistence.
4. **Course access:** the API response itself must filter paid lesson content by enrollment/ownership, not rely on hidden frontend routes.
5. **Paid checkout:** paid checkout is manual: CliQ, arranged on WhatsApp. When the admin sets a WhatsApp number (Studio → Payments), checkout creates a `pending_payment` order with a short reference such as `CA-7K3QX` and opens a `wa.me` chat that already holds the order. The buyer pays by CliQ and sends the confirmation in the chat. Nothing is granted until an admin approves the order (`fulfilOrder` in `server/lib/orders.js`, idempotent); a promo code counts as used only on approval, and unpaid orders expire after 7 days. Without a number, paid checkout returns 503. Frontend state cannot authorize access. The legacy `test_paid` schema value remains only so existing historical rows remain readable.
6. **Progress meaning:** lesson, page, and exercise completion need separate events and a stated completion rule; URL/navigation alone cannot complete learning work.

Migration `007_lesson_pages.sql` copied each existing JSONB content block into an ordered page row. The legacy content remains intact as a compatibility mirror; no existing rows or fields were deleted.

## UI/UX redesign — 2026-11-26

- `src/main.jsx` is now a bootstrap only. Code is split by area: `app/` (App shell, Nav, API helper), `lib/chess.js`, `ui/` (shared Board, covers, dialog, prose), `store/`, `reader/`, `studio/`, `practice/`. Styles live in `src/styles/` (tokens, base, store, reader, studio) and replace the six previous CSS files.
- **Lesson model for authors and students:** a lesson is a flat list of *steps* (`src/courses/steps.js`). Each step is stored as one `lesson_pages` row holding one block, so legacy multi-block pages and PGN-only lessons stay readable. Step kinds: Explanation (`text` / `position` / `line`), Your move (`exercise`), Media (`image` / `video` / `lichess`). Exercises still being built save as `draft-exercise` so autosave never fails and students never get a broken exercise.
- **Studio:** a single workspace (outline + editor) replaces the Books → Details → Chapters → Lessons wizard. Changes autosave (`studio/useAutosave.js`). Publishing is gated by a readiness checklist (`bookReadiness`). Lessons can be previewed as a student from the editor.
- **Conditional move feedback:** authors play correct and wrong answers on the board, each with its own message, plus scripted opponent replies and later decisions. The exercise schema gains optional `revealAfter` (show the answer after N wrong tries) and `hint`. Engine state tracks `mistakes` / `totalMistakes`.
- **Reader:** one step at a time with a step track, a contents drawer, and move-by-move feedback. A lesson completes when the student finishes it with every exercise solved (no separate "mark complete" button).
- Fixed: the lesson-page reader called `tr()` outside `App` (a crash). A duplicate sign-up now returns a clear message. Legacy `position + expectedMove` blocks are accepted as exercises by the progress API.

## Text book import — 2026-11-26

- **Spec in one place:** `src/import/template.js` (version 1.0) holds the labels, the downloadable template, the complete example book and the in-app syntax reference. A test makes sure the template and the example import with zero errors.
- **Parser:** `src/import/bookText.js` is pure and runs in both browser and server. It replays every move with chess.js. Positions can be written as `After 3...Bc5` (looked up in earlier MOVES blocks; if more than one position matches, the author is asked to clarify), a full sequence, `Start`, or a FEN. Variations become extra line steps; `{comments}` become move notes. Illegal, ambiguous and mis-numbered moves, unknown labels, and text outside a lesson are reported with line number and location. Nothing is dropped silently.
- **Import:** `POST /api/books/import` re-parses the raw text on the server and creates the book, chapters, lessons and pages in one transaction (as a draft). Any error means nothing is created.
- **New step type:** `quiz` (single or multiple correct answers, feedback per answer, hint, optional board). It is in `src/courses/quiz.js`, with a reader in `reader/QuizStep.jsx` and an editor in `studio/QuizEditor.jsx`. Quiz completion uses the existing per-lesson exercise-progress record.
- **Exercise blocks** gain an optional `solution` text shown once solved.

## Roadmap round — 2026-11-29

- **Addresses:** every view has a path (`src/app/routes.js`); refresh, back/forward and shared links work. The server injects per-page title, description, canonical and Open Graph tags (`server/lib/seo.js`) and serves `robots.txt` and `sitemap.xml`.
- **Server structure:** `server/index.js` is a dispatcher; helpers live in `server/lib/` and routes in `server/routes/`. Each route module returns `NOT_HANDLED` for requests it does not own. A catch-all wrapper keeps one failing request from stopping the process (a malformed URL used to).
- **Security:** per-client rate limits and body caps (`server/lib/security.js`), security headers, hourly expired-session cleanup, constant-time password comparison, emailed reset links and address confirmation when `SMTP_URL` is set.
- **Tests:** 183 unit and route-level tests. `server/integration.test.js` runs the API against a throwaway database (`TEST_DATABASE_URL`) and checks paid-content filtering, role checks, reviews and stats. CI runs both suites and the build.
- **Learning:** hint ladder in exercises, spaced repetition with a due queue, streaks and weekly goal (`learning_days`), level check, reviews and ratings, puzzle of the day, keyboard shortcuts, optional clock in bot games.
- **Authoring:** drag-to-reorder, autosave retries, PGN and Lichess study import.
- **Migrations added:** 017 email verification, 018 review streak, 019 reviews and instructor bio, 020 learning days and weekly goal, 021 bot game clock.
- **Payments:** manual CliQ checkout over WhatsApp, for both courses and bot subscriptions, with an approval queue in the Studio. Bot subscriptions come in several plans (`src/bots/plans.js`; default monthly, 3 months and yearly), shown on a public `/pricing` page. The bot pages always show a Subscribe button that follows the state: subscribe, subscribed until a date, or waiting for payment (reopens the chat). A gateway can later call the same `fulfilOrder`.
- **Open:** automatic payment confirmation (a CliQ/card gateway through a Jordanian acquirer), instructor roles with revenue share and course approval, email digests, and `booksList` loading every lesson and page on each catalogue request (fine at today's size; split into summary and per-course queries before the catalogue grows).
