# Release

One number per release, `MAJOR.MINOR.PATCH` (semantic versioning), kept in
`package.json`. The build injects it (`rsbuild.config.ts`): the settings
(« About ») show it and every analytics event carries it (`app_version`).

## Making a release

1. On `main`, green CI (unit, integration, e2e on the dev server and on the
   production image, size budgets).
2. Bump the version: `npm version minor` (or `patch`, `major`). It commits
   `package.json` and tags `vX.Y.Z`.
3. Push the tag: `git push origin main vX.Y.Z`. The `Release` workflow
   checks that the tag is on `main`, above the last release and equal to
   `package.json`, runs the checks, pushes the image `twake-space-chat:X.Y.Z`
   and `:latest` to GHCR and Harbor, and writes the GitHub release from the
   Conventional Commits since the last tag. A tag with a suffix
   (`v1.2.0-rc.1`) makes a pre-release, and leaves `:latest` alone.
4. Deploy the tag, not `latest`; `docs/deploy.md` lists the environment.

Every push to `main` also publishes `twake-space-chat:latest` to both
registries.

## What bumps what

- `PATCH`: a fix, no new screen, no new environment variable.
- `MINOR`: a feature, or a new optional environment variable.
- `MAJOR`: a required environment variable, a removed one, or a change the
  homeserver or ToM must follow (a new Synapse setting, for instance).
