# Users, email and passwords

## Roles

| Role | Who | Can |
| --- | --- | --- |
| Operator | The first account | Everything a member can, and invite people |
| Member | Everybody else | Use the own wardrobe |

Nobody sees the wardrobe of another person in the app, not even the operator. But whoever controls the server can technically reach the data, see [Security overview](../security/overview.md).

If the operator deletes their account, the oldest account becomes the operator. If the last account is deleted, the installation opens the first setup again, with the same setup code.

## Invite somebody

There is no open registration.

1. Settings → Invitations. Choose the language of the invitation.
2. **Create link** and send it to the person. The link is visible only now, the app does not send it.
3. It is valid for seven days and works once. You can revoke an unused link.

## Sign-in

- A password has 10 to 128 characters.
- A session lasts 30 days and is renewed when the app is used. **Settings → Account** can sign out other devices.
- Five attempts per minute and internet address are possible.

## Reset a password by email

Set `SMTP_URL` and `MAIL_FROM`, both are necessary. See [Environment variables](../configuration/environment-variables.md#optional). Then **Forgot your password?** sends a link in the language of the person. It is valid for 30 minutes.

If no mail arrives, the log of the app says `password reset mail could not be sent`, without a reason, because the reason could contain the password of the mail server. Check address, port and encoding of `SMTP_URL`.

## Reset a password on the server

Works without a mail server. Replace the address. The input stays invisible, and all devices of the person are signed out.

Docker Compose, in the folder with `docker-compose.yml`:

```sh
docker compose exec garderobe node /app/scripts/reset-password.mjs person@example.org
```

Coolify, in the terminal of the server. Find the name of the container with `docker ps`:

```sh
docker exec -it <web container> node /app/scripts/reset-password.mjs person@example.org
```

## Export and delete

- **Download my data** (Settings → Account) gives a JSON file, without photos, without the API key and without the ChatGPT sign-in.
- **Delete account** removes the account with all pieces, photos, conversations and settings at once. It also ends the access to a connected ChatGPT plan at OpenAI. This cannot be undone. Backups still contain the data until you delete them.
