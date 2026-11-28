# Operations

**Status:** Draft. Written for the first deployment. Update it after each real incident or change.

**To reach Final:** The first deployment is done, a backup has been restored, and the runbooks are corrected after real use.

![Backup and restore](images/backup-restore.png)

## The system at a glance

Everything runs in Docker Compose on one Ubuntu VM, on a Proxmox host. Access is through Tailscale. The services are listed in [architecture.md](architecture.md).

## Where things live

| Thing | Location |
|---|---|
| Project files and Compose file | The project folder on the VM |
| Secrets | `.env` in the project folder, and the encrypted token file under `secrets/` |
| Database | The `db-data` Docker volume |
| Redis data | The `redis-data` volume |
| n8n data | The n8n volume and the `n8n` database |
| Footage | `/mnt/media/footage` on the VM (the NAS share) |
| Renders | `/mnt/media/renders` |
| Scratch | `/srv/ai-studio/scratch`, on the local SSD |
| Backups | `/mnt/media/backups` on the NAS, encrypted |
| Logs | Docker's logs, through `docker compose logs <service>` |

## Deploying an update

Do this in a maintenance window, and only after the regression suite passes on the new version.

1. Take a backup (see below) and check it's recent.
2. Pull the new pinned images, and check their tags in the Compose file.
3. Run the migration job: `docker compose --profile tools run --rm migrate`. Check the output lists the expected new files.
4. Start the services: `docker compose up -d`.
5. Check health: `docker compose ps` shows every service healthy. `GET /health/ready` returns OK.
6. Run the smoke test: start a small YouTube run with a fake input, and confirm it reaches its first gate.
7. Record the version, the date, and any issue in the change log at the bottom of this file.

To roll back: stop the services, restore the previous image tags, and if a migration ran, restore the backup taken in step 1. Migrations are not reversed automatically.

## Backups

- **What:** a nightly dump of the `aistudio` database and the `n8n` database, plus the encryption key file for n8n and the `.env` file (stored in the password manager, not on the NAS).
- **When:** 03:00 each night.
- **Where:** `/mnt/media/backups`, on the NAS.
- **How:** `pg_dump` in custom format, piped through `age` for encryption.
- **How many:** 14 daily dumps. Delete older ones.
- **Check:** a dump file's size and time, every morning, from the monitoring alerts.

### Restore

1. Stop the services that write data: `docker compose stop api worker media-worker n8n`.
2. Decrypt the dump with `age`.
3. Restore into a fresh database: `pg_restore --clean --if-exists -d aistudio <file>`.
4. Start the services again, and run the migration job, which should apply nothing new.
5. Check row counts against the notes taken when the backup was made.

Test the restore once a month, into a throwaway container, not into the live database.

## Monitoring

| Check | Frequency | Alert when |
|---|---|---|
| Service health (`docker compose ps`) | Every 5 minutes | Any service is unhealthy for more than 5 minutes |
| `GET /health/ready` | Every 5 minutes | Not OK |
| Disk space on the VM and the NAS | Hourly | Below 20 percent free |
| Queue length on `runs` and `media` | Every 5 minutes | Over 20 jobs waiting for 10 minutes |
| Runs in `failed` in the last 24 hours | Hourly | Any |
| Spend this month against the budget | Daily | Over 80 percent |
| Backup age | Daily | Over 26 hours old |
| Drive and ClickUp integration health | Daily | `needs_reauth` |

Alerts go to the owner through the notification channel (see [integrations.md](integrations.md)). A small check script run from cron is enough at first.

## Logs

- Logs are structured JSON, one line per event.
- Every line has a timestamp, the service name, a level, and a `correlationId` where one applies.
- Docker rotates logs. Each service is limited to 50 MB, with five files kept.
- Logs never contain keys, tokens, passwords, full prompts, or full file contents.
- To find what happened to a run, search by its run ID. The execution history screen does the same from the dashboard.

## Runbooks

### R1: A run is stuck in `running`

1. Check the worker: `docker compose ps worker`, and its recent logs.
2. If it's down, start it. On start it resumes runs still marked `running`.
3. If the run doesn't move within a few minutes, open its execution history and check the last event.
4. If the step can't complete, retry the step from the run screen, or cancel the run.

### R2: A run failed with reason `budget`

1. Open the run and check which step spent the money, in the execution history.
2. Decide whether the result so far is usable. The artifacts saved so far remain.
3. To continue, start a new run with a larger budget, and say why in the notes. Changing a run's budget in place is not allowed, so the change is recorded.

### R3: A model provider is down or rate-limiting

1. Check the provider's status page.
2. Retries happen automatically for transient errors. If they keep failing, the step fails.
3. Pause the affected agents by setting them to disabled. Runs in progress stop at their next step.
4. Or switch an agent to another provider. Run its evaluation examples first (see [testing.md](testing.md)).

### R4: Drive needs reauthorization

1. The notification says `needs_reauth`. Runs using Drive are paused.
2. Run the authorization on your laptop, following [build/08-google-drive.md](build/08-google-drive.md).
3. Copy the new token to the VM's encrypted token file, and restart `media-worker`.
4. Retry the paused delivery from the run screen.

### R5: The NAS is unreachable

1. Check Tailscale or the VLAN route to the NAS, and that the NAS is on.
2. Remount: `sudo mount -a`, then check the mount marker file.
3. Jobs that started during the outage fail with reason `storage`. Retry them after the mount is back.

### R6: The disk is nearly full

1. Find the largest folders: `du -sh /srv/ai-studio/scratch /var/lib/docker/*`.
2. Run the retention job manually, after checking its dry run.
3. Move finished renders to the NAS, if the NAS has space.
4. Check that the scratch cleanup ran for the last few jobs.

### R7: Redis is down

1. Jobs already queued are kept on disk (append-only mode). New jobs wait.
2. Restart Redis. The services reconnect automatically.
3. Check the queue length afterwards. Runs that were `running` are resumed by the worker.

### R8: A migration failed

1. The failing file was rolled back. Earlier files stay applied.
2. Read the error from the migration job output.
3. Fix the file, or write a new migration if the file has already been applied. Never edit an applied migration.
4. Run the migration job again.

### R9: A key may have leaked

1. Revoke the key at the provider, or the token at its service.
2. Create a new key with the same spending cap. Update `.env` or the token file.
3. Restart the services that use it.
4. Search the logs and the audit log for the key's first few characters to see where it appeared.
5. Record the incident and update [security.md](security.md).

### R10: The database is corrupt or lost

1. Stop the services.
2. Restore the latest good backup (see the restore steps above).
3. Check the data against the last known counts.
4. Note what was lost, from the time between the backup and the failure. Some runs may need to be started again.

## Maintenance calendar

| Frequency | Task |
|---|---|
| Daily | Check alerts and the backup. Review failed runs |
| Weekly | Check disk space, spend, and integration health. Review the audit log for anything unexpected |
| Monthly | Restore a backup into a throwaway container. Update the dependency audit. Run the infrastructure tests. Update images in a maintenance window |
| Quarterly | Review the approval policy, the threat table in [security.md](security.md), and the model prices in `models.json` |
| Twice a year | Rotate provider keys. Review the ClickUp and Google permissions |
| On each LangChain or LangGraph upgrade | Run the regression suite and the API checks in [build/03-llm-api-worker.md](build/03-llm-api-worker.md) |

## Port check

Run this from a device outside Tailscale, or from a host on another network:

```bash
nmap -Pn -p 1-65535 <vm-public-address-if-any>
```

Expected: no open ports. From inside Tailscale, only the proxy's HTTPS port is open. Run `docker compose ps` on the VM to confirm only `proxy` lists a published port.

## Change log

| Date | Change | By |
|---|---|---|
| (add the first deployment here) | | |
