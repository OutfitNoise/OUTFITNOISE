# Security overview

How to report a vulnerability: [SECURITY.md](../../SECURITY.md). Which data leaves the server: [Data protection](data-protection.md).

## What protects what

| Protection | Against |
| --- | --- |
| No open registration, setup code and invitations work once | Unknown people on your server |
| Row level security in PostgreSQL, forced also for the owner of the tables | A query in the code that forgets to ask whose piece it is |
| Two separate database roles. The administration account reaches only the job `migrate` | An error in one part that reaches everything |
| Photos, API keys and ChatGPT sign-ins encrypted (AES-256-GCM), bound to the person | A copied volume or a stolen backup |
| Limits for sign-in, registration and AI actions | Guessing passwords, unwanted cost |
| Every address that people, shops or providers name is checked before the request. Internal addresses are refused | Requests into your own network (SSRF) |
| Content Security Policy with a new nonce for each page, no foreign scripts, no embedding | Injected scripts, clickjacking |
| The sign-in with a ChatGPT plan works only in the browser that began it, once and for ten minutes (`state`, `nonce`, PKCE) | Somebody who makes you connect a foreign account, or who sees the copied address |
| The sign-in at OpenRouter has the same limits (`state`, PKCE). The key goes from OpenRouter to the server, never through the browser | Somebody who sees the address or the code, or who makes you use a foreign key |
| Check of the origin for each change, `httpOnly` and `SameSite` cookies | Requests from other websites |
| The container runs as user 1000, without capabilities and without new privileges | Damage after a break-in |
| Uploaded pictures are decoded and written again, metadata is removed | Prepared files, hidden locations |
| Answers of the AI are checked: pieces that are not yours or do not exist are removed | Invented or injected answers |

## What it does not protect against

- **The operator of the server.** The app shows no foreign wardrobes. But whoever controls the server has the keys and the data. Use only an installation whose operator you trust.
- **A completely taken over web server.** It sets the person for the database itself.
- **A weak password.** There is no second factor in the app.
- **Your AI provider.** What it does with the data depends on its rules.
- **A public installation without care.** Keep Docker, the server and OUTFITNOISE up to date.

## Checklist for operators

- [ ] HTTPS, and only the app is reachable from outside
- [ ] Both keys are in a password manager, separate from the backup
- [ ] A backup runs regularly, is on another computer, and a restore was tested
- [ ] A backup before each update. With `:latest`, each deployment that pulls the image can be an update
- [ ] Only the servers that are needed are in `AI_ALLOWED_PRIVATE_HOSTS`
- [ ] The proxy sets `X-Forwarded-For` itself
- [ ] You watch the releases on GitHub (**Watch → Custom → Releases**)

## In the pipeline

Each change passes gitleaks, `pnpm audit`, a check of the licences, Semgrep and Trivy, see [Pipeline](../development/ci-cd.md). An independent security audit has not taken place.
