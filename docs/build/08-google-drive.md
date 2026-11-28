# Part 8: Google Drive

**Status:** not started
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
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth client (stored in the secret file, not `.env`) |

## Interfaces (storage module, `media` queue)

- `list(folderId)`: returns id, name, mime type, size, MD5, and modified time. It must never return anything outside the configured folder.
- `intake(fileId)`: downloads to `staging/`, verifies the MD5 against Drive's value, computes SHA-256, creates the `assets` row, and queues validation (part 7).
- `deliver(assetId, deliveryFolderId)`: resumable upload. Returns the Drive file ID and link. Runs only after the external-action approval.

## Build steps

### Step 1: Google Cloud project

Create the project, enable the Drive API, set up the consent screen, and add yourself as a test user. Create an OAuth client.

**Done when:** a one-time auth script can start the consent flow.

### Step 2: Refresh token on the VM

Run the authorization on your laptop. Copy the refresh token into an encrypted file on the VM. Don't commit it.

**Done when:** the VM can get an access token from the refresh token.

### Step 3: List the folder

Implement `list` with read-only access.

**Done when:** it returns your footage folder's contents, and a test file outside the folder never appears.

### Step 4: Small intake

Download one small file to `staging/`. Verify the MD5 with Drive's value. Compute SHA-256.

**Done when:** the MD5 matches, and the `assets` row has the SHA-256.

### Step 5: Large intake

Make the download resumable, with progress and retry.

**Done when:** a multi-gigabyte file finishes after you interrupt the network mid-download.

### Step 6: Delivery upload

Implement `deliver` as a resumable upload into the delivery folder, using `drive.file`.

**Done when:** a test render appears in the delivery folder under your account.

### Step 7: Idempotency

Key intake and delivery on the Drive file ID plus its checksum. A repeated call doesn't create a second file.

**Done when:** running the same delivery twice leaves one file in Drive.

### Step 8: Rate limits

Back off on 403 and 429 responses, and stop after a set number of attempts.

**Done when:** a simulated quota error produces backoff, then a recorded failure.

### Step 9: Reauthorization

If the refresh token fails, set the integration's health to `needs_reauth`, send one notification through n8n, and show the state in the UI.

**Done when:** a revoked token produces one notification, and the UI shows "reauthorize."

### Step 10: Production status

Move the consent screen to production publishing status. Regenerate the refresh token after the switch, then confirm it still refreshes during the first week.

**Done when:** the token refreshes after the first week, and the date is noted in the project log.

## Verification

- A test folder with a few small files, including one with a Unicode name.
- A permissions check: `list` cannot reach files outside the folder.
- The duplicate-delivery test (step 7).

## Risks and open questions

- Scope creep: keep access to the configured folder only.
- Drive shortcuts and Google-native files (Docs, Sheets) aren't video files. Skip them.
- Confirm which Google account holds the footage before step 3.

## Done when

- Steps 1 to 10 pass.
- A footage file goes from the folder to staging, and an approved render goes to the delivery folder, with no duplicates.
