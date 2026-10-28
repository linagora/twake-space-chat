# Release

One number per release, `MAJOR.MINOR.PATCH` (semantic versioning), kept in
`package.json`. The build injects it (`rsbuild.config.ts`): the settings
(« About ») show it and every analytics event carries it (`app_version`).

## Making a release

1. On `main`, green CI (lint, types, unit tests, build, size budgets): a
   pull request runs the lint alone, so run `gh workflow run ci.yml --ref
   main` first if the night has not.
2. Bump the version: `npm version minor` (or `patch`, `major`). It commits
   `package.json` and tags `vX.Y.Z`.
3. Push the tag: `git push origin main vX.Y.Z`. CI pushes the image
   `twake-space-chat:X.Y.Z` to GHCR and Harbor and creates the GitHub
   release. A tag with a suffix (`v1.2.0-rc.1`) makes a pre-release.
   `publish-manifest.yml` also publishes `manifest/manifest.webapp` and its
   icon on the dev channel of the registry as `X.Y.Z-dev.<commit>`, so the
   Twake Workplace home and bar list the app; the version comes from the tag
   and must equal the one in `package.json`.
4. Deploy the tag, not `latest`; `docs/deploy.md` lists the environment.

The e2e suite runs every night on `main` (01:00 UTC), or by hand:
`gh workflow run e2e.yml --ref <branch>`. It never runs on a pull request.

`twake-space-chat:latest` is published to both registries every night from
`main` (04:00 UTC), or by hand: `gh workflow run ci.yml --ref main`. A merge
alone publishes nothing.

## What bumps what

- `PATCH`: a fix, no new screen, no new environment variable.
- `MINOR`: a feature, or a new optional environment variable.
- `MAJOR`: a required environment variable, a removed one, or a change the
  homeserver or ToM must follow (a new Synapse setting, for instance).
