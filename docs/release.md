# Release

One number per release, `MAJOR.MINOR.PATCH` (semantic versioning), kept in
`package.json`. The build injects it (`rsbuild.config.ts`): the settings
(« About ») show it and every analytics event carries it (`app_version`).

## Making a release

1. On `main`, green CI (lint, types, unit tests, build, size budgets): a
   pull request runs the lint and the specs of its changed files only (D922),
   so run `gh workflow run ci.yml --ref main` first if the night has not.
2. Write the notes of the release in `release-notes.json` (one text per
   language, `en` and `fr`, a `- ` list of the 4 points that matter most, in
   user words; the whole note goes to the Release notes room, which « Reload »
   opens, `RELEASE_NOTES_ROOM`), by a pull request
   merged before any image is built: the build copies them into
   `/version.json` and the « new version » dialog shows them (D744). The
   same holds before `gh workflow run ci.yml --ref main` publishes `latest`.
   A file left as it was shows the notes of the release before; `{}` shows
   none.
3. Bump the version: `npm version minor` (or `patch`, `major`). It commits
   `package.json` and tags `vX.Y.Z`.
4. Push the tag: `git push origin main vX.Y.Z`. CI pushes the image
   `twake-space-chat:X.Y.Z` to GHCR and Harbor and creates the GitHub
   release. A tag with a suffix (`v1.2.0-rc.1`) makes a pre-release.
   `publish-manifest.yml` also publishes `manifest/manifest.webapp` and its
   icon on the dev channel of the registry as `X.Y.Z-dev.<commit>`, so the
   Twake Workplace home and bar list the app; the version comes from the tag
   and must equal the one in `package.json`.
5. Deploy the tag, not `latest`; `docs/deploy.md` lists the environment.

The e2e suite runs every night on `main` (01:00 UTC), and only there (D616):
never on a pull request, by hand or locally.

`twake-space-chat:latest` is published to both registries every night from
`main` (04:00 UTC), or by hand: `gh workflow run ci.yml --ref main`. A merge
alone publishes nothing.

## Source maps

Each image build uploads its source maps to Sentry under the release the app
reports, `<version>+<BUILD_ID>`, then deletes them: the image serves none,
and its bundle names none (`@linagora/twake-feedback/rsbuild`). The `image`
job reads the repository or organization variables `SENTRY_URL`,
`SENTRY_ORG`, `SENTRY_PROJECT` and the secret `SENTRY_AUTH_TOKEN` (an
organization token of Sentry, scope `org:ci`). Without one of them the build
makes no map and logs a warning, as does a failed upload; the image is the
same otherwise.

## What bumps what

- `PATCH`: a fix, no new screen, no new environment variable.
- `MINOR`: a feature, or a new optional environment variable.
- `MAJOR`: a required environment variable, a removed one, or a change the
  homeserver or ToM must follow (a new Synapse setting, for instance).
