# Part 7: NAS media storage

**Status:** not started
**Location:** host mounts on the Ubuntu VM, and the storage module in `media-worker/`
**Features:** YT-05 (footage intake), YT-07 and YT-08 (renders and delivery), NF-05 (backups)

![NAS layout and access](../images/nas-layout.png)

## Purpose

Define where footage, staging files, renders, and backups live. Define how workers reach them safely. Handle copying, checksums, quarantine, and retention.

## Scope

**In:** the share and mounts, the directory layout and permissions, checksums, malware scanning, quarantine, retention, pre-flight checks, low-space alerts.
**Out:** Drive transfers (part 8). Video processing (part 9).

## Depends on

- Part 1: the `assets` table.
- A decision on the NAS: TrueNAS, which uses NFS, or ZimaOS, which typically uses SMB.
- Note: if the NAS is a ZimaOS VM on the same Proxmox host, put both VMs on an internal bridge. That keeps NAS traffic off the 1 GbE network.

## Layout

One share, `media`, mounted on the VM at `/mnt/media`:

| Folder | Contents | Who writes | Who reads | Retention |
|---|---|---|---|---|
| `footage/` | Original files | Intake step only | Workers, read-only | Kept. Deletion needs approval |
| `broll/` | Your own B-roll library, shared across videos | You | Workers, read-only | Kept. Deletion needs approval |
| `staging/` | Downloads waiting for validation | Intake | Storage module | Deleted after 7 days if unclaimed |
| `quarantine/` | Files that failed a scan | Storage module | Nobody. Not mounted into any worker | Kept until you delete it |
| `renders/` | Finished outputs | Render worker | Workers, you | Kept |
| `backups/` | Database and n8n dumps (part 1) | Backup job | Restore only | 14 daily copies |

Local SSD: `/srv/ai-studio/scratch/<job-id>/` holds job working files. Deleted 24 hours after the job finishes.

## Build steps

### Step 1: Share

Create the share. Limit access to the VM's address or its VLAN.

**Done when:** the share is visible from the VM with the expected permissions.

### Step 2: Mount on boot

Add the mount to `/etc/fstab` with automount and `nofail`, so a NAS that's off at boot doesn't block the VM. Use NFS or SMB, depending on step 1.

**Done when:** the share mounts after a VM reboot, and a VM boots normally while the NAS is off.

### Step 3: Directories and ownership

Create the layout above. Use one fixed UID and GID for the media worker, and match them to the NAS mapping.

**Done when:** the media worker can write to `staging/` and `renders/`, and it cannot write to `footage/`.

### Step 4: Container mounts

Mount `footage/` read-only. Mount `staging/` and `renders/` read-write. Don't mount `quarantine/` into any container. Put scratch on the local SSD.

**Done when:** a test container can't write to `footage/` and can't see `quarantine/`.

### Step 5: Checksums

Compute SHA-256 for every file at intake, and save it in `assets`.

**Done when:** a recomputed checksum matches the stored one.

### Step 6: Malware scan

Run ClamAV in the storage module. Update its signatures on a schedule.

**Done when:** the EICAR test string, which is harmless, is detected.

### Step 7: Quarantine

A file that fails validation moves to `quarantine/`, and its reason is recorded.

**Done when:** the EICAR test file ends up in `quarantine/` with a recorded reason.

### Step 8: Pre-flight checks

Before any job starts, confirm the mount is present (a marker file) and that free space is above a threshold, for example 20 percent.

**Done when:** unmounting the share makes new jobs fail immediately with a clear reason.

### Step 9: Retention dry run

A nightly job that lists what it would delete: scratch older than 24 hours after the job finished, and staging older than 7 days. Run it in dry-run mode first.

**Done when:** the dry run lists only the expected files.

### Step 10: Retention for real

Turn the job on. It deletes only what the dry run listed.

**Done when:** one real run deletes the listed files and nothing else.

### Step 11: Footage deletion needs approval

Deleting footage creates an approval request. The job never deletes footage on its own.

**Done when:** a deletion request creates an approval, and no file is removed until it's approved.

### Step 12: Low-space alerts

Show disk and mount status in the API health endpoint. Send one notification through n8n (part 6) when space drops below the threshold.

**Done when:** crossing the threshold sends one notification.

## Verification

- Mount test: reboot the VM with the NAS on and off.
- Permission test: write attempts from a test container.
- Retention dry run, then a real run.
- EICAR test for quarantine.

## Risks and open questions

- Permission mapping between the NAS and the VM is the most common failure. Test it with real files early.
- SMB permissions can behave differently from NFS. Test writes, not only reads.
- Choose the protocol first, because the mount steps depend on it.

## Done when

- Steps 1 to 12 pass.
- Footage, staging, quarantine, and renders work as described.
