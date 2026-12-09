# The Android app (Google Play)

The app is a Trusted Web Activity: a small Android shell that opens the live site full screen in Chrome, with no address bar. Every deploy of the website updates the app at once, so the app only needs a new upload when its icon, name or Android settings change.

Inside the app, Google Play's rules apply: courses and Pro/Premium are bought through Google Play only. The site notices it is running in the app (Chrome offers the Digital Goods API there) and then:

- shows Google Play prices, in the buyer's own currency
- hides the cart, the WhatsApp/CliQ checkout and promo codes
- never points people to pay on the website

What people bought on the website still works in the app, because it is the same account.

## What lives where

| Thing | Where |
|---|---|
| Android shell settings | `android/twa-manifest.json` (the only Android file in git) |
| Generated Android project | `android/` (ignored by git, rebuilt by bubblewrap) |
| Signing key | outside the repository, e.g. `~/chessarena-upload.keystore`. Back it up. |
| Web manifest, service worker, asset links | served by `server/index.js` (`server/lib/webApp.js`) |
| Purchase checks | `server/routes/playBilling.js`, `server/lib/googlePlay.js` |

The Azure deploy packages only `server db src public dist node_modules`, and pushes that change only `android/` do not start a deploy.

## Server settings (Azure → App Service → Environment variables)

| Name | Value |
|---|---|
| `ANDROID_PACKAGE` | the app id, e.g. `com.chessarena.app`. It must match `packageId` in `android/twa-manifest.json`. |
| `ANDROID_SHA256` | the **app signing** key's SHA-256 fingerprint from Play Console → Test and release → App integrity. Add the upload key's fingerprint too, separated by a comma, to test builds you install yourself. |
| `GOOGLE_PLAY_SERVICE_ACCOUNT` | the service account's JSON key (pasted as is, or base64). Without it, purchases in the app are off and the Payments panel says so. |

Check `https://YOUR-DOMAIN/.well-known/assetlinks.json` after setting the first two. If it is wrong, the app shows a browser address bar at the top.

## One-time setup

1. **Play developer account.** Create one at play.google.com/console (one-time fee). Then create the app: Create app → name, default language, App, Free.
2. **Bubblewrap.** On your computer:
   ```sh
   npm i -g @bubblewrap/cli
   cd android
   ```
   Replace `YOUR-DOMAIN` in `twa-manifest.json` with the live domain, then:
   ```sh
   bubblewrap update      # downloads the JDK and Android SDK on first run, then generates the project
   ```
3. **Signing key.** Create the upload key once and keep it **outside** the repository:
   ```sh
   keytool -genkeypair -v -keystore ~/chessarena-upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```
   Point `signingKey.path` in `twa-manifest.json` at it. Store the file and its passwords in a password manager. If it is lost, Google has to reset the upload key, which takes days.
4. **Build.** `bubblewrap build` produces `app-release-bundle.aab`. Upload it in Play Console → Test and release → Internal testing.
5. **Asset links.** After the first upload, copy the app signing SHA-256 (App integrity) into `ANDROID_SHA256` and restart the site.

## Products in the Play Console

Monetize → Products → **One-time products**. Prices are set there, per country.

**Courses.** One product per paid course, for example `course_vienna_gambit`. Then open the course in the Studio → Settings → **Google Play product ID** and type the same id (only admins see this field). A course with no id shows "Not sold in the app".

**Pro and Premium.** These are one-time products too, one per plan length, named `<tier>_<plan id>`:

| Plan in Site settings → Pricing | Product id |
|---|---|
| Pro, 30 days | `pro_d30` |
| Pro, 90 days | `pro_d90` |
| Pro, 365 days | `pro_d365` |
| Premium, 30 days | `premium_d30` |
| Premium, 90 days | `premium_d90` |
| Premium, 365 days | `premium_d365` |

Use the plan ids your Pricing settings actually have. A plan with no matching product is not shown in the app. Each pass is used up when it is granted, so the same person can buy it again to add more days. Like the website, nothing renews automatically. Buying Premium while on Pro carries the Pro days over, the same as on the site.

## Service account (lets the server check purchases)

1. Google Cloud console → the project linked to Play → IAM → Service accounts → Create. No roles needed there.
2. Keys → Add key → JSON. This file is the value of `GOOGLE_PLAY_SERVICE_ACCOUNT`.
3. Play Console → Users and permissions → Invite new users → the service account's email. Under app permissions, give it **View financial data** and **Manage orders and subscriptions** for this app.
4. Enable the **Google Play Android Developer API** in that Cloud project.

It can take up to a day before a new service account's permissions work.

## How a purchase works

1. The person taps Buy. Google Play's own sheet opens and takes the payment.
2. The app sends the purchase token to `POST /api/play/verify`. The server asks Google whether it is paid, then gives the course or the pass. A token counts once, and only for the account that bought it.
3. The server confirms the delivery with Google (acknowledge for courses, consume for passes). If Google does not hear back within 3 days it refunds the buyer, so anything left unconfirmed is retried every hour.
4. If the app closed after paying, the purchase is picked up the next time the app opens.
5. Every hour the server reads Google's list of refunded purchases and takes the course or pass back.

Play purchases appear in Studio → Payments, under Google Play.

## Testing without real charges

- Play Console → Settings → License testing: add your Google account. Its purchases are free test purchases.
- Install the internal-testing build from the opt-in link on a phone signed in with that account.
- Buy a course and a pass, check they unlock, then refund one in Play Console → Order management and check it is taken back within the hour.

## Store listing checklist

- Privacy policy: `https://YOUR-DOMAIN/privacy`
- Account deletion URL: `https://YOUR-DOMAIN/account/delete` (people can also delete in Account settings)
- Data safety form: name, email, purchase history, app activity (progress), collected for account management and analytics; data is encrypted in transit; people can ask for deletion.
- App icon 512×512 and a feature graphic 1024×500. The icons in `public/icons/` were made from the 180px touch icon and are soft; replace them with versions made from the original logo (1024px or larger).

## Releasing an update to the shell

Only needed when the name, icon, colours or Android settings change: raise `appVersionCode` (and `appVersionName`) in `twa-manifest.json`, run `bubblewrap update` then `bubblewrap build`, and upload the new `.aab`.
