# Part 8: Google Drive

**Status:** the code is done and passes its tests against a fake Drive server (40 tests). Nothing has run against real Google yet: steps 1, 2 and 10 are yours (Google Cloud setup, the consent, the production switch), and steps 3 to 9 still need one live run each (see "Still to do"). The API routes the module calls (assets and integration health) are not built, as with part 9.
**Location:** the storage module in `media-worker/`
**Features:** IN-01 (Drive connector), YT-05 (footage intake), YT-08 (delivery)

![Google Drive flow](../images/drive-flow.png)

## Purpose

Read footage from a folder you choose into staging. Upload approved renders to a delivery folder. The media worker talks to Drive directly, without going through n8n.

## Scope

**In:** Google Cloud setup, OAuth, token storage, listing a folder, intake to staging, delivery upload, idempotency, rate limits, reauthorization.
**Out:** validation and scanning (part 7). The approval that gates delivery (FLOWS Flow 6).

## Depends on

- Part 1: `integrations` table.
- Part 2: internal endpoints and the `media` queue.
- Part 7: staging and renders folders.

## Decisions

- **Scopes:** `drive.readonly` to read the footage folder you choose, and `drive.file` for files the app creates. No full `drive` scope.
- **Account:** one Google account, yours.
- **Consent screen:** keep it in Testing status with your account as a test user while you build. Before you rely on the token, move it to production publishing status. Google expires refresh tokens for apps still in Testing after about seven days. For personal use, the unverified-app warning is acceptable. After switching, regenerate the refresh token, because a token issued during Testing may keep the seven-day limit. Check the current rules in Google's documentation.
- **Token storage:** the refresh token is encrypted in a file on the VM. `integrations.credential_ref` points to that file. Never store the token in a JSON column.
- **Why not n8n:** large uploads through a webhook are slow and fragile.

## Configuration

| Variable | Purpose |
|---|---|
| `GOOGLE_DRIVE_FOLDER_ID` | Footage source folder (already in `.env.example`) |
| `GOOGLE_DRIVE_DELIVERY_FOLDER_ID` | Delivery folder (add to `.env.example` in this part) |
| `DRIVE_CREDENTIALS_FILE` | Path to the encrypted file holding the OAuth client ID and secret and the refresh token. `integrations.credential_ref` points at it |
| `DRIVE_CREDENTIAL_KEY` | 64 hex characters that decrypt that file. In `.env` only |

The client ID and secret are not in `.env`: they live in the encrypted file with the token, so one file is replaced on reauthorization.

## Interfaces (storage module, `media` queue)

Code: `media-worker/src/drive/` (`drive.ts` is the module, `credentials.ts` the encrypted file, `oauth.ts` the consent flow) and `scripts/drive-auth.ts`. They run as three job types on the `media` queue (`drive_list`, `drive_intake`, `drive_deliver`, in `src/schemas.ts`). Jobs carry paths and Drive IDs, not asset IDs, as in part 9. Drive IDs are checked against `[\w-]{10,100}` before they reach a query.

- `list(folderId)`: the folder must be `GOOGLE_DRIVE_FOLDER_ID`. Returns id, name, mime type, size, MD5, and modified time. It must never return anything outside the configured folder.
- `intake(fileId)`: downloads to `staging/`, verifies the MD5 against Drive's value, computes SHA-256, creates the `assets` row, and queues validation (part 7).
- `deliver(path, deliveryFolderId)`: `path` is a `renders/` file, and the folder must be `GOOGLE_DRIVE_DELIVERY_FOLDER_ID`. Resumable upload. Returns the Drive file ID and link. Runs only after the external-action approval.

## Build steps

### Step 1: Google Cloud project

Create the project, enable the Drive API, set up the consent screen, and add yourself as a test user. Create an OAuth client.

**Done when:** a one-time auth script can start the consent flow.

**Result:** the script is done and its flow is tested against a fake token endpoint (consent URL, loopback redirect, PKCE, state check). The Google Cloud project, consent screen and OAuth client are yours to create. Make the client type **Desktop app**. Then run `GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... npm run drive-auth -- --out drive-credentials.enc --create-delivery-folder "AI Studio renders"` in `media-worker/`.

### Step 2: Refresh token on the VM

Run the authorization on your laptop. Copy the refresh token into an encrypted file on the VM. Don't commit it.

**Done when:** the VM can get an access token from the refresh token.

**Result:** `drive-auth` writes the encrypted file itself (AES-256-GCM, mode 600) and prints a key if you have none. Copy the file to the VM and set `DRIVE_CREDENTIALS_FILE` and `DRIVE_CREDENTIAL_KEY`. The file is read again on every token refresh, so replacing it after a reauthorization needs no restart. A wrong key or an edited file fails to load. Not yet run against real Google.

### Step 3: List the folder

Implement `list` with read-only access.

**Done when:** it returns your footage folder's contents, and a test file outside the folder never appears.

**Result:** done in tests. Only files directly in the folder come back. Subfolders, shortcuts and Google-native files are skipped. The folder ID must equal the configured one, and the module also drops any file Drive returns whose `parents` lacks the folder. The tests cover a Unicode name and an outside file. The real-account permissions check is still to do.

### Step 4: Small intake

Download one small file to `staging/`. Verify the MD5 with Drive's value. Compute SHA-256.

**Done when:** the MD5 matches, and the `assets` row has the SHA-256.

**Result:** done in tests. The file lands in `staging/<fileId>-<md5>/<name>`, with an `intake.json` written last. The name on disk is plain ASCII (the jobs' path rules are ASCII), and the real name is in the result. The module checks Drive's MD5 and size, and a mismatch deletes the bad copy and fails. The API creates the `assets` row through `registerAsset` (see the contract below).

### Step 5: Large intake

Make the download resumable, with progress and retry.

**Done when:** a multi-gigabyte file finishes after you interrupt the network mid-download.

**Result:** done in tests. A 1.5 MB file whose connection is cut at 600 KB finishes with a `Range` request from where it stopped, and an old `.part` file is picked up too. Attempts are counted only for failures that made no progress, so a long download on a flaky link isn't capped. Not yet run on a multi-gigabyte file over a real interrupted network.

### Step 6: Delivery upload

Implement `deliver` as a resumable upload into the delivery folder, using `drive.file`.

**Done when:** a test render appears in the delivery folder under your account.

**Result:** done in tests: 256 KiB chunks in the tests and 8 MiB by default, with an offset query after any failure, a new session if Drive has dropped the old one, and Drive's MD5 compared to the local one. **Risk to check first:** `drive.file` may only let the app write into folders it created itself. That is why `drive-auth --create-delivery-folder` makes the delivery folder. If you want to use a folder you made by hand, test step 6 on it before anything else.

### Step 7: Idempotency

Key intake and delivery on the Drive file ID plus its checksum. A repeated call doesn't create a second file.

**Done when:** running the same delivery twice leaves one file in Drive.

**Result:** done in tests. Intake's key is the file ID plus its MD5, as the folder name. Delivery's key is the file's SHA-256, stored on the Drive file as `appProperties.aistudio_sha256`, and a repeat finds it there. Delivering the same file twice, even under a new name, leaves one file. The check and the upload are not atomic. That is fine while the consumer runs one job at a time.

### Step 8: Rate limits

Back off on 403 and 429 responses, and stop after a set number of attempts.

**Done when:** a simulated quota error produces backoff, then a recorded failure.

**Result:** done in tests. 429, 5xx and 403 with a rate-limit reason back off at 1, 2, 4, 8 and 16 seconds plus jitter (or `Retry-After`, if longer), then fail after 6 attempts with `gave up after 6 attempts`, and the consumer reports that failure to the API. Any other 403 or 4xx fails at once.

### Step 9: Reauthorization

If the refresh token fails, set the integration's health to `needs_reauth`, send one notification through n8n, and show the state in the UI.

**Done when:** a revoked token produces one notification, and the UI shows "reauthorize."

**Result:** the worker side is done in tests. A token Google rejects (`invalid_grant`) stops the job with no retry, with no backoff, and calls `integrationHealth('google_drive', 'needs_reauth')` once however many jobs hit it. The next successful refresh reports `healthy`. **Not built:** the API route that stores the health and sends the one n8n notification on the change, and the "reauthorize" state in the UI. Both are in the contract below.

### Step 10: Production status

Move the consent screen to production publishing status. Regenerate the refresh token after the switch, then confirm it still refreshes during the first week.

**Done when:** the token refreshes after the first week, and the date is noted in the project log.

## Contract with part 2

None of these exist in the API yet. `media-worker/src/consumer.ts` (`MediaApi`) is the typed source. All take `X-Internal-Token`.

| Endpoint | Body and answer |
|---|---|
| `POST /internal/assets` | `{ source: 'drive', sourceRef, storageUri, mimeType, sizeBytes, sha256 }`. Answers `{ id }`. Idempotent on `source` + `sourceRef` + `sha256`: a repeat returns the same row |
| `POST /internal/integrations/google_drive/health` | `{ health: 'healthy' \| 'needs_reauth', reason? }`. Updates `integrations.health`. Sends one `notify` through n8n (title and link only) when the value changes to `needs_reauth`, and not again until it has been `healthy` |
| **queue** `media` | `drive_list { folderId }`, `drive_intake { fileId }`, `drive_deliver { input: 'renders/…', deliveryFolderId }`. Results: the file list, the intake record plus `assetId`, and `{ driveFileId, link, alreadyDelivered }` |

The pipeline enqueues `drive_deliver` only after the `drive.upload` approval. The worker does not check for it. The `integrations` row (`provider = 'google_drive'`, `credential_ref` = the file's path) is created by the API's setup.

## Verification

- A test folder with a few small files, including one with a Unicode name.
- A permissions check: `list` cannot reach files outside the folder.
- The duplicate-delivery test (step 7).

## Still to do (needs your Google account)

- Steps 1, 2 and 10, and one live run of steps 3 to 9 on a small test folder, including one file with a Unicode name and one file outside the folder.
- The multi-gigabyte intake over a network you interrupt.
- A first-week check that the production token still refreshes. Put the date in the project log.
- The API routes and the UI state in the contract above. Intake does not queue validation itself (part 7): the pipeline's next step does.

## Risks and open questions

- `drive.file` and existing folders: see step 6.

- Scope creep: keep access to the configured folder only.
- Drive shortcuts and Google-native files (Docs, Sheets) aren't video files. Skip them.
- Confirm which Google account holds the footage before step 3.

## Done when

- Steps 1 to 10 pass.
- A footage file goes from the folder to staging, and an approved render goes to the delivery folder, with no duplicates.
