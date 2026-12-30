# Updates and rollback

New versions are on the [release page](https://github.com/OutfitNoise/OUTFITNOISE/releases), all changes are in the [changelog](../../CHANGELOG.md).

The app shows the installed version under **Settings → General**. The operator also sees there if a newer stable version exists, with a link to its notes. For this, the server asks GitHub when the operator opens the settings, at most every 15 minutes. GitHub sees the address of the server, but not who asks and not which version is installed. `UPDATE_CHECK=false` switches it off. The app never updates itself.

## Update

1. **Make a backup**, see [Backups](../administration/backups.md). Some versions change the database, and there is no other way back.
2. Read the notes of all versions between yours and the new one, also the table below.
3. Look at `GARDEROBE_IMAGE`. We recommend `latest`, the newest stable version. Then there is nothing to change:

   ```text
   ghcr.io/outfitnoise/outfitnoise:latest
   ```

   To choose each version yourself, enter `ghcr.io/outfitnoise/outfitnoise@sha256:<digest from the release page>` instead, and change it for each update.

4. Pull the image and start it. A restart without a pull keeps the old version, also with `latest`.

   | Installation | How |
   | --- | --- |
   | Docker Compose | In the folder with `docker-compose.yml`: `docker compose pull && docker compose up -d --wait` |
   | Coolify | In the menu next to **Restart**: **Restart (pull latest)**. The button **Restart** alone pulls nothing |

The job `migrate` runs before the app, each migration in its own transaction. If one fails, the job ends with an error, the new app does not start, and the database stays in the last good state.

Do not run `scripts/setup.sh` for an update. It is not needed. If you do it by mistake, it changes nothing, because `.env` exists.

## Rollback

1. Set `GARDEROBE_IMAGE` to the old version or its digest, not to `latest`, and start it.
2. If the new version changed the database, also [restore the backup](../administration/backups.md#restore) from before the update. Migrations only run forward.

> **Data loss:** a restore replaces the whole database content. Everything that people entered after the backup is gone.

## Versions that change the database

| Update to | Migration | What changes | Way back |
| --- | --- | --- | --- |
| 0.3.1 | `0011_languages` | Stored words such as colours and materials change from German to language-independent values. Existing accounts stay in German | Backup needed |
| 0.4.0 | `0012_appearance` to `0014_ask_again_for_ai_looks` | Columns for the theme and for the looks of the AI. Existing accounts keep their look. Each person is asked again before the AI puts the daily looks together | Backup recommended |
| 0.5.1 | `0015_real_world_details` | The answer about fit is split into upper and lower body, some answers become lists. Nothing is lost | Backup needed |
| 0.6.1 | `0016_worn_garments` | New table for single pieces that a person recorded as worn. Existing data does not change | Backup needed |
| 0.8.0 | `0017_looks_with_photos` | One more setting: whether the AI may see the pieces. It is off | Backup recommended |
| 0.12.0 | `0018_chatgpt` | New table for connected ChatGPT plans, and one more setting: whether the AI uses the plan or the key. Existing accounts keep their provider | Backup needed |

## Remove an installation

`docker compose down` stops the app and keeps the data.

> **Data loss:** with the option `--volumes`, Docker also deletes the database and all photos. This cannot be undone.
