# Start here — final content workflow, 2026-11-29

Latest UI update (2026-11-29): content screen now shows the saved template reference on the LEFT and a clickable product-photo card on the RIGHT (large plus before selection), kept side by side on mobile. Attachment menu removed; direct microphone button beside the initial text explanation. Transcribed voice appends to typed text and populates the same editable explanation, preserving local draft text. Default global theme, dialogs and browser/PWA colors are dark. Passed typecheck, focused UI tests, production build and 13 mocked API workflow checks including voice+text. Read-only live health/current bundle/template preview verified. PID 35536 after idle restart and backup db.before-dark-layout-*.json. Browser visual check reached only the logged-out dark login screen; no signed-in mobile visual acceptance or real microphone capture was performed.

Implementation status (2026-11-29): completed the scoped reference-image workflow. The remaining sections preserve the original requirements and design context; their descriptions of the old implementation are historical.

- User gallery selects a template directly, without platform/goal/caption wizard steps. Upload a product photo, optionally enter text or voice, then generate. A real ambiguity still asks a short question with none-of-the-above.
- src/content-template-store.js persists immutable, versioned template records in db.contentTemplates. Admin multi-image upload, names/tags, metadata editing and deactivation are available at #/admin. Templates appear without restart. Existing JSON templates seed the store once.
- src/content-routes.js sends the normalized product photo FIRST and frozen full reference SECOND through the existing image[] transport. Thumbnails are gallery-only. Existing users, drafts and outputs were preserved.
- src/content-prompts.js owns the role-bound image prompt and revised Persian caption instructions. Caption generation uses source product facts and the original photo, rejects known OCR-reporting/invented-order-route regressions, and retries separately from the saved image. This is technical coverage, not a paid visual/prose acceptance test.
- Passed: typecheck, production UI build, 17 focused UI/transport/error tests, scripts/test-content-reference.mjs (12 checks), scripts/test-content-templates.mjs (asset integrity, ownership, admin permissions, persistence and batch outcomes). No paid calls. scripts/test-content-v1.mjs now delegates to the superseding reference workflow contracts.
- Local service started at http://192.168.1.100:3015/creator/ (PID 33804 at verification). DATA_DIR=data/test-out/template-ui-review, APP_EDITION=content-v1. Existing configured owner verified as admin via /api/me; health, catalog, admin catalog and current bundle returned 200. Actual image/caption quality and mobile usability still require the user's next real attempt.
- Database backup: db.before-reference-*.json inside the same data directory. No tunnel was started. No keys or session tokens printed.

Continue narrowly from these files; do not review the whole repository.

## 1. Authoritative new requirements

The user's latest decision replaces the old **one product photo + descriptive template prompt** approach:

1. User opens a searchable grid of template pictures and selects one.
2. User supplies their original product photo and optional supplementary text OR voice.
3. Server sends **both actual images** to GapGPT: the user's source photo and the selected template/reference picture, plus the supplementary instructions.
4. Model makes a new picture using the user's actual product and taking visual direction from the selected reference.
5. Deliver one downloadable image and a usable Persian caption, copyable/downloadable.

The reference is no longer just a gallery preview: it is a real model input. Product identity comes from the USER image; composition/style comes from the TEMPLATE image. Never copy the reference product's branding, wording, or product identity into the output.

**No Instagram/Telegram/platform selection.** Keep template search by name/text/tags. Category/subcategory may remain internal metadata, never a required user step.

Implement the simplest main path: template → photo + optional text/voice → generate → image/caption. Do not reintroduce the old mandatory fragrance-family, wearer, goal, caption-style, or planner wizard as requirements for every new template. If a genuine product ambiguity requires a question, ask a short targeted one; do not substitute a long setup flow. Removing the additional legacy wizard selectors is the implementation default inferred from the user's “همین”; the explicitly requested removal is platform selection.

Admin needs to **upload multiple template pictures directly**, give them names/tags, edit tags, and control whether they appear in the gallery. This must not require editing JSON/source, writing a custom prompt for each image, or restarting the server whenever a template is uploaded.

**Caption quality is now in scope.** The prior request to defer captions is superseded by this finalization request. Merely producing valid text/JSON is not caption-quality acceptance.

## 2. Read only this narrow starting set

Follow applicable AGENTS.md instructions, then read these targeted files. Expand to dependencies only for a concrete implementation need. Do not read all source, historical handoffs, video modules, or run a general refactor/security audit first.

| Concern | Starting location | Current relevant behavior |
|---|---|---|
| User flow | `web/ContentStudio.tsx` | `Wizard`, `searchTemplates`, `VoiceInput`, `ContentStudio`; currently platform → grid → goal → caption → size |
| Content API/queue | `src/content-routes.js` | `contentRoutes`, `render`, `caption`, `/api/content/*`; snapshots templates in each content |
| Catalog | `src/content-catalog.js` | Strict JSON loader, currently static imports/cache, `contentSelection` still requires Instagram/goal/caption metadata |
| Actual image transport | `src/image-assets.js` | `editImageAsset({inputs,prompt,output,...})`; accepts 1–4 image files; sends multipart `image[]` and hashes each input in private receipt |
| Existing admin UI | `web/AdminPage.tsx` | Users/plans only; no template management |
| Wiring/admin auth | Relevant sections of `server.js`, `web/App.tsx` | `requireAdmin`, `/api/admin/*`, `APP_EDITION=content-v1`, early `ContentStudio` return |
| Caption evidence | `docs/CAPTION-BACKLOG.md`, `templates/caption/*.json` | Specific observed failures, not a solved system |

If needed: `src/content-media.js`, `src/uploads.js`, `src/photo-motion.js` (`preparePhoto` only), `src/user-errors.js`, `src/product-observation.js`, `src/store.js`, `src/plans.js` (`isAdmin` only). Avoid diving into their legacy video dependencies.

Current render call is near `src/content-routes.js`'s `render` function:

```js
edit({ inputs: [file(e, e.source.file)], prompt: /* template text */, ... })
```

It must become an explicitly role-bound two-image request, conceptually:

```js
edit({
  inputs: [userProductImage, selectedTemplateReferenceImage],
  prompt: buildReferenceEditPrompt(userInstructions),
  // preserve existing receipts, bounded size and delivery handling
})
```

Use the current transport; **do not add a new image SDK/provider or switch to another image-generation tool**. Current image integration already supports several images. Text/voice content must be treated as data within application instructions; never as permission to override product identity or server rules.

## 3. Minimal implementation plan

### A. Reference-image templates + admin

- Introduce a durable server-owned template record with ID, version, name, tags, active state, original reference asset/hash, and thumbnail. Optional internal category metadata is fine.
- Keep reference originals separate from gallery thumbnails. Normalize supported uploads for the existing image transport; do not send only a tiny thumbnail as the style reference.
- Add actual multi-file upload in admin with clear per-item progress/results and name/tag editing; one upload failure must not be silently reported as success.
- Reuse server-side `isAdmin`/`requireAdmin`; hiding a UI button is not authorization. Ordinary users cannot create/change/deactivate templates or supply arbitrary disk paths.
- Make the new admin entry reachable in `content-v1`: the current early `ContentStudio` branch bypasses the old app's admin navigation.
- `scripts/preview-server.mjs` currently HARD-CODES a test admin phone. Check actual admin configuration so the owner can use the feature; do not expose phone numbers/keys or make every user admin.
- Existing three templates can be seeded/adapted from their pictures in `public/templates/`. They are NOT a requirement to keep the old per-template prompt/classification machinery.
- Snapshot reference/version/hash for each submitted job. Editing/deactivating a template must not alter a pending job, invalidate an existing output, or expose another user's source photo.
- New uploads appear in search without editing code/restarting. No platform chooser, category chooser, or compulsory per-template programmer setup.

### B. Two-image generation and small user flow

- Give clear image roles: image 1 = identity/product source; image 2 = style/composition reference. Preserve order and distinct hashes in requests/receipts.
- Transfer lighting, composition, palette and appropriate scene treatment; preserve actual product geometry/material/branding. Do not turn incidental rings into extra bracelets or hallucinate ingredients from packaging artwork.
- Use one shared reference-edit instruction, supplemented by the user's text or voice transcription. Mandatory arbitrary selectors are not the main product anymore.
- Keep current optional brief limits (1500 chars / 90 seconds) unless the user changes them. Voice should be previewable/discardable before sending. After the initial explanation, bounded factual corrections/choices remain the existing default; do not require repeated free-form planning conversations.
- Remove visible platform selection and its client/server creation dependency. Legacy metadata can remain for compatibility, but must not block the new entry path.
- A selected photo must leave an obvious enabled next action. Preserve the viewport/flex layout: global body has `overflow:hidden`; new content panels need their own scroll region and a visible footer. This has already caused real mobile failures.
- Keep one active draft per user, resume after leaving, private output downloads and confirmed cancel. Do not erase/recreate existing users or chats.
- Do not let a caption failure discard a successfully generated picture or cause a retry to generate/pay for the picture again. Respect separate image/text checkpoints.
- The image-edit endpoint returns image media; do not promise image + caption in one response if the provider does not support it. A separate bounded caption call is appropriate; voice transcription is an additional call only when voice is used.

### C. Caption work

Observed unacceptable example described the label as “با عبارت ULTRA PROTECTION روی بسته‌بندی”. It repeated “رول ضدتعریق / رول‌آن / Deo Roll-On”, used generic filler, mixed awkward Persian/English, and assumed an in-person visit/DM ordering flow without supplied details.

- Write to the customer's audience, not an image-analysis report. OCR is input evidence, not prose to narrate.
- Use the user's intent/voice and available product facts. Do not invent effects, ingredients, medical claims, discounts, stock, testimonials, store presence, or ordering routes.
- Prefer natural, concise Persian; do not pad to the current fixed 40–80-word instruction when facts are sparse. Product name/type should not be explained repeatedly.
- No compulsory platform-specific CTA now that platform selection is removed. If ordering details are absent, omit unsupported instructions rather than invent them.
- Test a few representative caption fixtures covering sparse information, clear user intent, and factual correction. Mechanical checks do not establish writing quality; inspect the actual sample texts and state the remaining uncertainty.
- The original private caption audit is in `data/test-out/template-ui-review/contents-caption-audit-mpeypnHXck.json`; access only if necessary, never commit user data.

## 4. Scope and operational constraints

- No video/motion input or output in public V1; retain backend byte-content validation, including disguised videos. Old video code stays internal; don't review/rewrite it.
- Keep the general maximum of 3 target products per content; a template may support fewer. Do not silently duplicate or drop user products.
- Customer-facing messages must NEVER name upstream providers/models, show their codes/keys/billing, or tell users to recharge the upstream account. Diagnostics belong in private logs. The developer/operator can receive an accurate technical explanation in this chat.
- Paid development calls require explicit user authorization. Latest user preference is **basic/critical tests only, no field tests**. Don't generate images or spend credits just to verify code. If a real acceptance example is needed, prepare the concrete request and get authorization first.
- Preserve receipt/checkpoint semantics: no blind paid retries after ambiguous timeouts, reuse saved successful responses/assets, never claim a failed HTTP request was necessarily unbilled.
- `src/product-observation.js` already normalizes nullable optional brand and unambiguous product-level context into the expected shape; it keeps uncertainty and strict factual types. Do not break it or restart the historical schema-patching project unless the new flow actually needs it.
- Repo has MANY existing uncommitted files. No `git reset`, broad clean, destructive migration, key printing or all-user reset. New requirements do not authorize deleting current user data.
- Do not block user testing because browser automation is unavailable. Start/verify the local service first; test APIs/mocks while the user continues working. Browser file chooser automation previously stalled for several minutes; don't repeat that loop.

## 5. Targeted validation and release

Essential checks for the changed path:

1. Image request contains the two distinct correct assets in order and the user's supplementary text; retry reuses completed media and never swaps source/reference roles.
2. Non-admin template mutations are rejected, malicious/invalid/non-image uploads are rejected, batch results are explicit, tags persist/search works, and inactive templates cannot be selected for new work.
3. New UI goes directly to template search, upload/text/voice action is clear, original content remains private, drafts and old outputs survive changes.
4. Caption sample tests catch raw-OCR reporting, fabricated claims and invented ordering details; caption failure/retry does not regenerate an already-successful image.
5. Typecheck/build and the directly affected API/UI tests. No full old reel/video suites, broad audits or browser field-testing campaign.

Useful existing commands (adapt fixtures/assertions intentionally to the new two-image flow):

```text
npm run typecheck
npm run build:ui
node scripts/test-content-v1.mjs
npx vitest run web/ContentStudio.test.tsx web/image-assets.test.js web/user-errors.test.js
```

Some current tests assert ONE image or a platform step; those describe the old contract and need updating, not preserving against the new requirements. Mocked tests are not proof of real reference-transfer quality.

Local preview settings previously used:

```text
PORT=3015
HOST=0.0.0.0
BASE_URL=/creator
DATA_DIR=<repo>/data/test-out/template-ui-review
APP_EDITION=content-v1
ENABLE_REAL_AI=1
node --dns-result-order=ipv4first --env-file=.env scripts/preview-server.mjs
```

`.env` historically sets another port; explicitly set the preview port/environment rather than relying on defaults. Do not print `.env`. On Windows launch background helpers with a hidden window. Main preview URL was `http://192.168.1.101:3015/creator/`; recheck LAN address if the network changed.

**Live state was NOT rechecked on 2026-11-29.** Historical PID19244/deployment notes are stale until inspected. Verify the actual command/process and idle content queue before stopping anything. Do not interrupt an active render. Back up current app DB before necessary migration/restart, preserve accounts/sessions/outputs, then verify localhost/LAN health. No tunnel deployment is requested.

## 6. First response in the new session

Acknowledge the new two-image/reference approach, open only the relevant files above, and implement the three bounded work areas. Ask only for a genuinely missing consequential decision. Do not ask the user to recount the history, start with a whole-codebase review, or claim completion before the updated flow works. Report what was actually tested and what remains unverified.
