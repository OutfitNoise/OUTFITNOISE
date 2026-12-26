# Security policy

## Report a vulnerability

Please **do not open a public issue**, pull request or discussion for a vulnerability.

Use the private report of GitHub: open the [Security tab](https://github.com/OutfitNoise/OUTFITNOISE/security) of this repository and choose **Report a vulnerability**. Only you and the maintainer can read it.

If the button is not there, open a normal issue with the title "Security contact", **without any detail**. The maintainer then opens a private way.

English or German, both are fine. Helpful are:

- the version, and whether you use Docker Compose or Coolify
- what somebody can reach with it, and which account they need for it
- the steps, best with synthetic data

Do not send real keys, passwords, photos or data of other people. Test only on your own installation.

## What happens then

One person maintains this project in their free time, so there is no promised time for an answer. You get an answer in the report, the repair comes as a new version, and the note about it names you if you want. Please publish the details only after the repair is available.

There is no reward for reports.

## Supported versions

Only the newest stable [release](https://github.com/OutfitNoise/OUTFITNOISE/releases) gets security repairs. Older versions do not. How to update: [Updates and rollback](docs/deployment/updates.md).

## In scope

The code in this repository and the published image. Not in scope: your AI provider, your proxy, Coolify, or an installation whose operator has published its keys.

A vulnerability in a dependency is best reported to that project. Tell us if OUTFITNOISE makes it reachable.

What the app protects and what it does not: [Security overview](docs/security/overview.md).
