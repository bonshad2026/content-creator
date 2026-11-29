# Staging release contract

The tag-push workflow in `.github/workflows/release.yml` builds on Linux
`node:22-bookworm`, installs from the lockfile, tests/builds the UI, and prunes
development dependencies. No dependency or application routing change was needed.

For a tag `v0.1.6` it uploads:

- `content-creator-0.1.6.tar.gz`
- `content-creator-0.1.6.tar.gz.sha256`
- `content-creator-0.1.6.tar.gz.manifest.json`

All match staging's `content-creator-*` download pattern. The checksum contains
the archive's **basename**, so `sha256sum -c *.sha256` works from the download
directory. The archive extracts `server.js`, `node_modules/`, `public/` and the
other application files directly, without a wrapper directory. Start with
`node server.js`; `npm start` has a prestart UI build requiring dev dependencies.

After **all** assets upload successfully, the workflow posts to
`/repos/bonshad2026/devops-stage/dispatches` with:

```json
{"event_type":"release","client_payload":{"project":"content-creator","version":"0.1.6"}}
```

The version comes from the pushed tag with its leading `v` removed, not from
`package.json` or a hardcoded value. Invalid version tags fail before packaging.
Manual `workflow_dispatch` runs build and retain artifacts only, even if a tag is
selected; they never publish or dispatch. Failed publication prevents dispatch.
Missing dispatch credentials or an API rejection fails the workflow visibly;
the already-published release remains available.

## Required setup

In **bonshad2026/content-creator**, configure Actions secret
`DEVOPS_DISPATCH_TOKEN`. Use a fine-grained PAT scoped to
**bonshad2026/devops-stage** with **Contents: Read and write** (Metadata read is
implicit), or a GitHub App token with equivalent repository access. Approve it
for the organization/SSO if required. The source repository's default
`GITHUB_TOKEN` is used only for publishing its own release, not cross-repository
dispatch. Do not paste credentials into source or documentation.

The repository secret **name already exists** (read-only API check on
2026-11-29). Its value and target authorization were not inspected or exercised;
confirm it has the permissions above. The source repository is public, so the
receiver's release-download step does not need private-source access.

Permission reference:
[GitHub: create a repository dispatch event](https://docs.github.com/en/rest/repos/repos#create-a-repository-dispatch-event).

## Runtime and environment compatibility

Verified against `devops-stage/apps/content-creator/app.json`, the receiving
workflow and launcher on 2026-11-29:

- The launcher sets `PORT=3001`, `BASE_URL=/creator`, `DATA_DIR=/data/creator`
  and `NODE_ENV=production` directly. The app mounts its router at `/creator`;
  Nginx keeps the prefix (`strip_prefix: false`). No proxy or server change is
  needed. Health path: `/creator/api/health`.
- Required AI credential `GAPGPT_API_KEY` is allowlisted. Configure its staging
  value as `CONTENT_CREATOR__GAPGPT_API_KEY`. Without it, image generation cannot
  work. Configure `CONTENT_CREATOR__ADMIN_PHONE` for admin template management.
- Optional allowed settings: `GAPGPT_BASE_URL`, `GAPGPT_IMAGE_MODEL`, `AI_MODEL`,
  `APP_EDITION`, `MAX_UPLOAD_MB`, `RAW_RETENTION_DAYS`, `TRACE_RETENTION_DAYS`,
  `MAX_PARALLEL`, `FFMPEG_PATH`, `PRODUCT_TEMPLATE_SAMPLE_URL`, and the paired
  `KAVENEGAR_API_KEY` / `KAVENEGAR_TEMPLATE`. All need the `CONTENT_CREATOR__`
  prefix at the staging platform. SMS credentials are needed for real SMS;
  without them login uses the existing development-code behavior. `AI_DRYRUN`
  is also allowlisted but should remain unset for normal service.
- **Missing required allowlist variables: none.** Optional internal/debug
  overrides `USAGE_LOG`, `KEEP_PRE`, `AI_PLAN_MODE`, `DEBUG_REEL` are not on the
  allowlist; they are not needed for this content release. Usage logs default
  inside DATA_DIR. No allowlist expansion is requested.
- Remote secret/environment **values** have not been audited or modified.
  Imported local Pinterest templates reside in the local database/assets and
  are not part of the release; they require a separate approved data migration
  if staging should contain them.

## Validation without publishing

`node scripts/test-release-workflow.mjs` runs the actual publication/notification
shell bodies against a local `gh` stub: it checks payload/version, missing token,
API failure, upload failure and manual-run gates without contacting GitHub.

`bash scripts/check-release.sh out/content-creator-<version>.tar.gz` verifies the
checksum, root layout, pruned production dependencies, referenced UI bundles,
Linux Debian Bookworm/Node 22, executable ffmpeg, startup under `/creator`, health
and static/API routing, and DATA_DIR usage. Run it inside the build container,
where port 3001 is free. It starts only an isolated local app with AI/SMS keys
removed, never a release or deployment.

### Local results, 2026-11-29

An isolated Docker run using the exact `node:22-bookworm` image passed npm ci,
typecheck, all **137 tests across 19 files**, UI build, production dependency
pruning, the offline dispatch tests, and the actual package shell body followed
by the archive/startup validator. Observed runtime: Node **22.23.5**, Debian
**12.15**. Test tag `v9.8.7-rc.1` produced matching tar/checksum/manifest names and
a 170,677,462-byte archive. DATA_DIR writes were checked in an isolated temporary
directory; `/data/creator` is supplied by the verified staging launcher.
No release was published, no repository_dispatch was sent, and no deployment or
paid AI request was triggered. Results are retained under the ignored
`data/test-out/staging-compat/` directory.

## Handoff limitation

The receiver updates `deploy.lock.json` **only within that deployment run**.
It does not commit the selected version back to the repository. A later
deployment can revert content-creator to the older checked-in pin unless DevOps
persists the new version separately. This change does not modify the receiver.

## v0.1.7 — scoped editing instructions

The product source supplies target identity; the selected template supplies the
base scene, people and pose. Explicit user keep/replace constraints take priority
over reference defaults. Recognition now enumerates requested target items and
asks about missing ones instead of silently selecting just the most prominent.
Image transport retains the exact brief; changed briefs produce different goal
hashes and cannot resume a prior delivery. No blanket cache disabling or
provider switch. GAPGPT_IMAGE_MODEL now takes precedence over the model stored
in template snapshots, so CONTENT_CREATOR__GAPGPT_IMAGE_MODEL actually controls
new image requests, including existing templates. Existing outputs require
explicit regeneration.

Validation: typecheck, 137 UI/transport regression tests and 15 mocked content
API checks, including clothing-only and sandwich-only replacement requests.
These verify instructions, target lists and fresh requests; real rendered visual
adherence was not tested with paid calls.
