# Release

One number per release, `MAJOR.MINOR.PATCH` (semantic versioning), kept in
`package.json`. The build injects it (`rsbuild.config.ts`): the settings
(« About ») show it and every analytics event carries it (`app_version`).

## Making a release

1. On `main`, green CI (unit, integration, e2e on the dev server and on the
   production image, size budgets).
2. Bump the version: `npm version minor` (or `patch`, `major`). It commits
   `package.json` and tags `vX.Y.Z`.
3. Notes: the Conventional Commits since the last tag,
   `git log --oneline vPREVIOUS..HEAD`, grouped by `feat`, `fix`, the rest
   left out unless it changes how the image is run.
4. Image: `docker buildx build --platform linux/amd64 -t
   <registry>/twake-chat:X.Y.Z -t <registry>/twake-chat:latest --push .`
5. Deploy the tag, not `latest`; `docs/deploy.md` lists the environment.

## What bumps what

- `PATCH`: a fix, no new screen, no new environment variable.
- `MINOR`: a feature, or a new optional environment variable.
- `MAJOR`: a required environment variable, a removed one, or a change the
  homeserver or ToM must follow (a new Synapse setting, for instance).
