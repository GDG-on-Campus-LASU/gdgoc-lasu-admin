# gdgoc-lasu-admin

The admin dashboard for [gdgoc-lasu-api](../gdgoc-lasu-api): review team submissions, edit member
records, and run the tenure rollover.

A lead signs in with Google. The dashboard holds **no credential of its own** — no shared secret,
no service account, no server. The browser gets a Google ID token, sends it to the API, and the API
decides whether that address is allowed.

```
browser ──(1) sign in──▶ Google
        ◀─(2) ID token──┘
        ──(3) Authorization: Bearer <ID token>──▶ API
                                                  verifies Google's signature,
                                                  checks `aud` is our client id,
                                                  checks the email is in ADMIN_EMAILS
```

Step 3 is the only gate that matters. This app decides what to *render*; the API decides what is
*allowed*, and it is the one on the public internet. Anyone can call it with curl, so nothing in
this repo is a security boundary.

## Stack

| Piece       | Choice                                    |
| ----------- | ----------------------------------------- |
| Framework   | Next.js 16 (app router), React 19         |
| Styling     | CSS Modules + tokens in `app/globals.css` |
| Data        | TanStack Query v5 + axios                 |
| Auth        | Google Identity Services, in the browser  |
| Icons       | lucide-react                              |

Same conventions as the website repo, so a change made in one reads the same in the other. There is
no Tailwind here: the dashboard shares the site's design tokens and CSS-module approach instead.

## Running it

```bash
npm install
cp .env.example .env.local   # then fill in both values
npm run dev                  # http://localhost:3001
```

Port 3001, deliberately — the website runs on 3000, and both are often up at once.

### Both values are public

```
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
NEXT_PUBLIC_GOOGLE_CLIENT_ID=<the web client id>
```

Neither is a secret; both ship in the browser bundle. A client id names an app, it does not
authorise anything.

## What the API needs set for this to work

Three variables on **gdgoc-lasu-api**, and all three are needed — missing any one of them is the
usual reason sign-in fails:

| Variable           | Value                                                                   |
| ------------------ | ----------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID` | The **same** client id this app uses. The API refuses tokens issued for anything else. |
| `ADMIN_EMAILS`     | Comma-separated addresses allowed to sign in, e.g. `lead@gmail.com,colead@gmail.com` |
| `CORS_ORIGINS`     | Must include this app's origin: `http://localhost:3001` in development, the deployed URL in production |

`CORS_ORIGINS` is the one people forget. Unset, no browser origin is allowed, and every request
fails as if the API were offline — which is why the sign-in screen names that possibility when a
request gets no response at all.

### Google Cloud setup, once

1. [console.cloud.google.com](https://console.cloud.google.com) → **APIs & Services →
   Credentials → Create credentials → OAuth client ID**.
2. Application type: **Web application**.
3. **Authorised JavaScript origins**: `http://localhost:3001`, plus the deployed origin.
   Origins only — no paths.
4. There are no **redirect URIs** to add: this flow never redirects.
5. On the OAuth consent screen, `email` and `profile` are the only scopes needed. While the app is
   in *Testing*, every lead who will sign in must also be listed as a test user.
6. Copy the client id into this app's `NEXT_PUBLIC_GOOGLE_CLIENT_ID` **and** the API's
   `GOOGLE_CLIENT_ID`.

## How sign-in behaves

An ID token lasts about an hour and this flow has no refresh token, so staying signed in means
asking Google for a new one. `app/lib/auth/AuthProvider.tsx` does that two minutes before expiry,
and again if the API ever answers 401.

The token is kept **in memory only** — no `localStorage`, no cookie — so it dies with the tab. The
cost is that a reload has to get a fresh one, which Google does silently for an account that has
already consented (`auto_select`). When it cannot — consent revoked, cookies cleared, a different
account — the sign-in screen comes back and says why.

Signing out calls `disableAutoSelect()` and clears the React Query cache. That second part is not
tidiness: the cache holds submitter email addresses and IPs, and on a shared committee laptop
leaving them in memory for the next person is a quiet data leak.

## Pages

| Route          | What it does                                                                     |
| -------------- | -------------------------------------------------------------------------------- |
| `/`            | Pending count, members in the current session, sessions on record, latest queue  |
| `/submissions` | The review queue: approve with overrides, reject with a note, delete spam        |
| `/team`        | Member records per session: add, edit, upload a photo, delete                    |
| `/tenure`      | The two session settings, and the rollover procedure                             |

Events and blog posts are **not** in this dashboard yet, though the API supports full CRUD for both
(`/events`, `/posts`, including drafts). Adding them is a page each, against hooks that follow the
same shape as the team ones.

## Known limitations

These are API-side, not oversights in the UI:

- **Hidden members cannot be listed.** `GET /team` serves only `published: true` records and does
  not return the `published` field, so a member hidden from the site cannot be seen — or restored —
  from here. That is why the member form has no "hide from site" toggle: it would let a lead create
  a record they can no longer reach. An admin-only `?includeUnpublished=1` on the API would fix it.
- **Accents are inferred.** The API returns `color`/`glowColor` (CSS variable references), never
  the stored accent name, so `app/lib/accents.ts` maps the colour back to a name to pre-select it
  in the edit form. If those strings ever change on the API, the form falls back to blue.
- **Reviews made by a script are not attributed to a person.** `reviewedBy` is the signed-in
  lead's email for a dashboard review, but the fixed label `api-token` when the write came from
  `ADMIN_API_TOKEN` (seeding, the smoke suite, curl). The review dialog shows whichever it is
  verbatim.

## Scripts

```bash
npm run dev        # dev server on :3001
npm run build      # production build
npm run start      # serve the build on :3001
npm run lint       # eslint
npm run typecheck  # tsc --noEmit
```

## Deploying

A static-ish Next app with no server-side data fetching; Vercel needs only the two
`NEXT_PUBLIC_*` variables. After the first deploy, two things must be updated or sign-in will fail:

1. Add the deployed origin to the Google client's **Authorised JavaScript origins**.
2. Add it to the API's **`CORS_ORIGINS`**.

`next.config.ts` sends `no-store` and `X-Frame-Options: DENY` for every route, and the app is
`noindex`: it renders submitter email addresses and should never be cached by an intermediary or
turn up in a search result.
