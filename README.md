# Photo Journal

An independent Next.js and Firebase photo-sharing demo by Perry Smith-Moss, with posts, comments, likes, profiles, following, and email or social authentication. The repository retains its original name, `instagram-clone`; the app is not affiliated with or endorsed by Instagram, Meta, or Facebook.

Use a separate demo account and a unique password. Instagram credentials do not work here. Email/password authentication and reset requests go directly to Firebase Authentication; social sign-in uses Firebase's provider popup flow. The public `/about` page explains account and data handling without requiring sign-in or JavaScript.

## Local setup

Use Node **v26.13.0** and Yarn Classic **1.22.22**.

```sh
nvm use
cp .env.example .env.local
yarn install --frozen-lockfile
yarn dev
```

Replace the example values in `.env.local` with your Firebase web app configuration from Firebase Console → Project settings. Enable the authentication providers you use and configure Firestore and Storage access rules for your own project. Never put service-account keys or OAuth client secrets into `NEXT_PUBLIC_` variables: those values are delivered to the browser.

The app uses hosted Firebase services directly. There is no local database or Docker Compose service to start. The example configuration supports builds and browser tests; it does not connect to a real Firebase project.

## Validation

```sh
yarn run check      # ESLint (no warnings), TypeScript, unit tests, production build
yarn audit          # All dependency severities, including development packages
yarn format:check
yarn playwright install chromium
yarn test:e2e       # Desktop and mobile browser checks against the production build
```

Browser tests stub Firebase Authentication requests, so they do not create accounts or send password-reset emails. Unit tests cover profile preservation, subscription cleanup, following updates, feed queries, and search debouncing. End-to-end authenticated Firebase writes require a configured Firebase test project and are not exercised by these checks.

GitHub Actions runs these checks and CodeQL's `security-and-quality` query suite on pushes and pull requests. Workflow actions are pinned to verified commit SHAs.

On a pull request, the quality job fetches GitHub’s proposed merge and both parents from the base repository. It checks that the second parent is the event’s PR head and that both trees are identical, then runs the suite on the PR head. If the trees differ, update the PR branch and rerun the checks. CodeQL fetches the PR head through the base repository’s pull request ref and verifies its SHA before scanning.

The [Mac maintenance worker](https://github.com/PerrySmithMoss/repo-maintenance/pull/24) verifies the candidate’s entire `.github/workflows` directory independently before accepting the hosted results. Its Photo Journal configuration pins the reviewed enrollment tree for this rollout. For subsequent target revisions, a change from the target branch’s workflow tree requires a separate operator review in the maintenance repository.

## Dependency compatibility

- Next.js 16, React 19, Firebase 13, and Tailwind CSS 4 are used throughout the app.
- TypeScript 7 runs `yarn typecheck`. The `typescript` alias provides Microsoft's TypeScript 6 compatibility API for Next.js and typescript-eslint, which still require that API. See [Microsoft's side-by-side installation guidance](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6.0).
- Firebase's current Firestore package pins `@grpc/grpc-js` to the vulnerable 1.9 release line. A Yarn resolution selects patched **1.14.7** until Firebase updates that constraint. The full dependency tree is audited in CI.
- The discontinued `faker` package has been replaced with `@faker-js/faker`. Loading indicators use a local SVG component rather than an extra UI dependency.

## Deployment

The Vercel project is `instagram-clone-ohdn`, linked to the `main` branch. Select Node **26.x** in its build settings. Vercel manages minor and patch releases automatically; `.nvmrc` pins the local version to **26.13.0**, while `package.json` accepts **26.x**. An exact engine requirement would reject Vercel's managed patch updates (for example, 26.13.1).

Store the Firebase web configuration in the Vercel project's environment variables. Local `.env` files and browser test output are ignored by Git.

The project is currently subject to a Vercel abuse restriction. Source changes do not clear that restriction automatically. See [the review notes](docs/vercel-review.md) for confirmed facts, the suspected presentation issue, and the information prepared for Vercel's review.
