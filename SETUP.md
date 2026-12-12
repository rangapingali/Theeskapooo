> Current storage setup: Supabase private storage replaces Firebase Storage. Follow [SUPABASE_SETUP.md](SUPABASE_SETUP.md). Firebase login and Singapore Realtime Database remain in use.

# KITSW Xerox — Tech Titans

Open `index.html` with VS Code Live Server. `college-source.html` redirects to it for older preview links.

## Enable real accounts

The UI and Firebase Authentication adapter are implemented, and the public web configuration for `theeskapooooo-a04b4` is installed. Email/Password provider settings and actual email delivery still need to be verified in Firebase and with a college mailbox. There is no fake local-password database. Database, Storage and Analytics are not initialized by this authentication step.

1. Create a Firebase project at https://console.firebase.google.com/ and register a Web app. Analytics is optional and is not used by this app.
2. Copy the public web configuration values (`apiKey`, `authDomain`, `projectId`, `appId`) from Project settings into `firebase-config.js`. These identify the client app; never use service-account credentials or a private key.
3. Enable Authentication > Sign-in method > Email/Password.
4. Configure the password policy to require at least 8 characters, uppercase, lowercase and a number, matching the registration form. Enable email enumeration protection where available.
5. Add your development and production hostnames under Authentication > Settings > Authorized domains. Add `localhost` if needed. Run through an HTTP local server and use HTTPS in production.
6. Review the verification and password-reset email templates. The app uses Firebase's default hosted email action handler. Students follow the email link, return to the app, and select **I've verified my email**.
7. Test with a college mailbox you control: register, receive verification, verify, refresh status, sign out, sign in, reset password, and sign in with the new password. Check incorrect-password and offline cases too.

Authentication uses local persistence: Firebase restores the signed-in account after reopening the browser unless the user signs out, clears browser data, or the session is revoked. App code never stores or logs passwords, and clears password inputs after submission and when switching screens.

## Rollout for about 2,000 students

The Spark plan currently lists 1,000 address-verification emails/day and 150 password-reset emails/day. Account creation is limited to 100 accounts/hour/IP. Spread onboarding over several days to allow retries, and monitor delivery. Firebase Authentication with Identity Platform on Spark additionally has a 3,000 daily-active-user limit. Recheck quotas before launch; do not enable billing without the project owner's decision.

Document storage, downloads and database usage are separate services and costs. The student dashboard and backend are now implemented; see [DASHBOARD_SETUP.md](DASHBOARD_SETUP.md) for activation and the remaining cloud/payment setup. Use the backend readiness check and deployed service health checks to confirm activation; local configuration is separate from Render configuration.

## Authorization before adding orders or documents

The email-domain check in JavaScript is user feedback, not a security boundary. Before enabling any order/file API, enforce the following on the server or in deployed Firebase Security Rules: verified email claim, exact `kitsw.ac.in` domain, and user ownership of each order/document. Shop staff access must use a server-assigned role, never a role selected in the browser. Firebase Authentication itself can still accept account requests made outside this UI; use server-side blocking controls if preventing all outside-domain account creation is required.

Do not publish Realtime Database or Storage with test-mode/public rules. No databases, storage buckets, or rules are deployed by this change.

## Multiple print shops

KITSW remains the default site with college-email login. Other shops use a separate verified owner email and the dedicated account pages:

- `/shop-signup.html` creates a shop-owner account.
- `/shop-login.html` signs in an existing shop owner.
- `/shop-register.html` submits the shop details.
- `/shop-status.html` shows only that account's approval status.
- `/shop-home.html` shows only approved shops' QR codes.

The administrator uses `/admin-login.html`, then `/admin-shops.html` to review applications. KITSW operators use `/kitsw-login.html`; the existing `rangapingali@gmail.com` account remains the temporary default KITSW/admin account until the owner supplies a separate KITSW operator email. Do not reuse a student account for shop ownership. Never share the temporary administrator login. A new KITSW owner can create and verify an account on /shop-signup.html, skip external shop registration, then use /kitsw-login.html after the operator email is assigned on Render. The KITSW My QR link opens the student login QR. Existing external owners with multiple shops should be migrated to unique verified accounts before rollout.

1. The owner enters the shop name, unique link name, contact phone, address, opening hours, closing days, A4 prices, UPI ID and recipient name.
2. The platform administrator signs into `/admin-login.html` and reviews the application at `/admin-shops.html`. Check the actual shop and payment recipient before approval; email verification alone does not verify either.
3. Once approved, the owner signs into `/shop-login.html` and opens `/shop-home.html` to download that shop's QR. Display that QR in the shop. It links to `/dashboard.html?shop=their-shop-name`.
4. Customers scan, upload, choose settings and place an order using the existing online-checkbox or offline-payment workflow. Prices, payment recipient, orders, earnings, queue numbers and files belong to the selected shop.
5. Guest customers should save the collection receipt, including the private six-digit pickup PIN. Orders remain accessible in the same browser for up to 30 days. Staff enter the customer's PIN before confirming handover. A queue number alone is not proof of ownership. Clearing cookies loses access; keep the downloaded receipt and PIN. There is no unauthenticated order lookup or automatic PIN recovery.

One verified email can submit one shop. Only a returned application can be edited and resubmitted. Check each UPI ID against the shop, including before reactivation. Keep MERCHANT_UPI_REFERENCE unique when changing the campus recipient. Admin suspension blocks new orders but keeps existing order tracking available. Shop staff select their normal printer app from the prepared PDF share menu. Direct printer automation remains available only in the existing KITSW setup.

### Account separation and access

- A shop-owner account can see only shops whose account ID and verified email both match the original registration. Changing the login email requires a coordinated update to the shop record. It cannot see another owner's applications, review controls or QR.
- An approved owner signs in at /shop-login.html and selects their order desk or customer QR. Their order desk uses /operator.html?shop=their-shop-name and their own shop data. See /account-guide.html for the user manual.
- The administrator account can review all shop applications, but it is not a shop-owner account.
- The KITSW operator account is configured through `PRINT_OPERATOR_EMAILS`; the administrator account is configured through `PRINT_ADMIN_EMAILS`. For a separate KITSW owner, create the Firebase account, verify it, and add its exact email to `PRINT_OPERATOR_EMAILS`. Keep `PRINT_ADMIN_EMAILS` for the administrator only.
- The current default owner account is preserved as `rangapingali@gmail.com` for continuity. Replace it in the server environment when a dedicated KITSW operator email is available.

The server validates shop selection and owner/customer access on every request. Other shops use separate `/shopData/<shopId>` database namespaces and `shops/<shopId>/student-uploads` private object prefixes. KITSW's existing records stay under `/kitswApp`. These are isolated namespaces on shared infrastructure, not separate servers. Client Firebase rules continue to deny direct reads and writes. `server/deploy-order-indexes.cjs` merges the required lookup indexes while preserving existing access rules.

File retention runs for each active or suspended shop: handover deletes uploaded documents immediately, cancelled and abandoned uploads are cleaned after 24 hours, and active orders keep their files. Scheduled cleanup requires the backend to be running and resumes on startup. `npm run storage:cleanup` also covers all shops.

Online checkbox confirmation is still a customer declaration, **not verified bank payment**. Each external shop uses its own UPI recipient. KITSW gateway credentials and webhooks are never reused for other shops; separate merchant onboarding is required before enabling verified gateway payments for them. No bank password, UPI PIN, service-account JSON or secret API key belongs in the shop registration form.

Set `PUBLIC_APP_URL=https://theeskapooo.onrender.com` on the backend to fix the canonical QR destination, especially if adding custom domains. The owner portal checks that generated links belong to the current website. Use the same canonical website to manage and download QR codes.

## Application files

- `index.html`, `styles.css`, `app.js`: responsive login, registration, reset and account-status screens.
- `auth-service.js`: replaceable Firebase adapter; pinned modular SDK loaded from Google's CDN only when configured.
- `firebase-config.js`: public project configuration.
- `tech-titans.svg`: editable vector logo: twin-T shield, forest green and sage wordmark.

## References

- https://firebase.google.com/docs/auth/web/password-auth
- https://firebase.google.com/docs/auth/web/manage-users
- https://firebase.google.com/docs/auth/limits
- https://firebase.google.com/docs/web/alt-setup
