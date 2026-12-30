# Encryption keys

OUTFITNOISE encrypts two things before it stores them. Each has its own key.

| Variable | Coolify | Protects | If it is lost |
| --- | --- | --- | --- |
| `ENCRYPTION_KEY` | `SERVICE_REALBASE64_32_AIKEY` | The API keys and ChatGPT sign-ins of the people | Everybody enters their API key or signs in with ChatGPT again |
| `MEDIA_ENCRYPTION_KEY` | `SERVICE_REALBASE64_32_MEDIAKEY` | All photos | **All photos are lost.** Nobody can recover them, not even with a backup |

The keys protect copied volumes and backups. They do not protect against somebody who controls the running server, because the keys are there.

## Keep them safe

- Copy both keys into a password manager directly after the installation, with their version number.
- Keep them **separate** from the backup of the data. `ops/backup.sh` does not contain them on purpose.
- Never create new keys for an existing installation. The setup scripts refuse it.

The app checks the format at the start: Base64 of exactly 32 bytes. With a wrong format it does not start. With a wrong but valid photo key the app runs and shows no photos. It never replaces a key and changes no file, so the correct key brings everything back.

## Change the key for API keys

1. Make a [backup](../administration/backups.md) and write down the old value and its version, for example version 1.
2. Create a new value:

   ```sh
   openssl rand -base64 32
   ```

3. Enter it, together with the old one:

   ```text
   ENCRYPTION_KEY=<new value>
   ENCRYPTION_KEY_VERSION=2
   ENCRYPTION_KEY_PREVIOUS=1:<old value>
   ```

   In Coolify, change `SERVICE_REALBASE64_32_AIKEY` instead of `ENCRYPTION_KEY`.
4. Start again. The app encrypts each API key and each ChatGPT sign-in again the next time it is used.

## Change the key for photos

The same steps with `MEDIA_ENCRYPTION_KEY`, `MEDIA_ENCRYPTION_KEY_VERSION` and `MEDIA_ENCRYPTION_KEY_PREVIOUS` (Coolify: `SERVICE_REALBASE64_32_MEDIAKEY`).

New photos use the new key. **Old photos are not encrypted again.** Keep the old key in `MEDIA_ENCRYPTION_KEY_PREVIOUS` as long as old photos exist. Only one previous key can be active, so a second change makes the photos of the first key unreadable.

## A key became public

1. **Photo or API key encryption key:** change it as above. This protects new data. Whoever has the old key and a copy of the volumes can still read that copy.
2. **API keys of people:** if the encryption key and a copy of the database are in foreign hands, everybody should also create a new key at their AI provider. Whoever uses a ChatGPT plan chooses **Disconnect** in the settings and signs in again.
3. **`BETTER_AUTH_SECRET`:** enter a new value and start again. Everybody is signed out.
