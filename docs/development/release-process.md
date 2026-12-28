# Release process

The pipeline tests, a person decides. Nothing is published by a push or by a tag alone.

Before the tag, move the entries under "Unreleased" in [CHANGELOG.md](../../CHANGELOG.md) to the new version, with the date. Also write `.github/release-notes/<version>.md` for the release page: English first, then the line `<!-- Deutsch -->`, then German. "Test release" stops at once when a stable version has no such text.

## Publish a version

A push to `main` only checks and publishes nothing. An image is made by a release:

1. On a commit of `main` with a green pipeline: `git tag v1.2.3 && git push origin v1.2.3`.
2. The workflow "Test release" (`release.yml`) checks that the tag is on `main` and runs the whole pipeline with the extended matrix. It publishes nothing and keeps the tested image for 3 days.
3. If the run is green: in GitHub **Actions → Publish release → Run workflow**, branch `main`, enter the version without `v` (`1.2.3`). This start is your approval.
4. `publish.yml` looks for the green run of exactly this tag and commit and pushes its image unchanged to `ghcr.io/<account>/<repository>` with the tags `1.2.3` and `sha-<commit>`, for a pre-release `1.2.3-rc.1` and `sha-<commit>-rc.1`. So the same commit can first appear as a pre-release and then as a stable version. It builds nothing again. Without a green run it stops. Tags are never overwritten. `latest` moves only for stable versions and only forward.
5. After that, the same run creates the page of the version under **Releases**: with the values for `GARDEROBE_IMAGE` to copy (for stable versions `latest`, which is recommended, and then the digest) and the written text in English and German. A pre-release without a text lists the commits since the last published stable version. Pre-releases are marked as "Pre-release" there. You can edit the text. A repeated run does not change it.
6. For a new page of a stable version, the job "Post to Discord" posts the same text with the values to copy, in English and German, to the channel of the secret `DISCORD_RELEASE_WEBHOOK`. A text that is too long for Discord ends with a link to the page. Without the secret the job posts nothing and stays green. If Discord refuses the message, the version is published anyway: look into the channel, repair the secret, and choose "Re-run failed jobs".

If the 3 days are over, start the run of the tag again with "Re-run all jobs" and publish after that. The approval is its own workflow, because GitHub offers reviewers for environments in private repositories only with Enterprise ([GitHub documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)). Whoever has write access to the repository can publish.

## Rollback

Back to an old version: enter its reference as described in the installation guides. Nothing is built again. If the newer version contains a migration that changes data, also restore the backup from before the update.

## Deploying to Coolify

Off, as long as `COOLIFY_DEPLOY` is not `true`. When it is on, the last job of "Publish release" sets `GARDEROBE_IMAGE` for stable versions through the Coolify API to the reference with digest, starts the deployment and waits until `PUBLIC_URL/api/health` answers. The deployment call is not yet tested against a real Coolify instance.

## Registry and visibility

The repository moved from `panic-Patrick` to the organization `OutfitNoise` on 2026-12-25. GitHub does not move images: versions up to 0.6.3 stay under `ghcr.io/panic-patrick/outfitnoise`, versions from 0.6.4 on are under `ghcr.io/outfitnoise/outfitnoise`. The changelog names the address of each image. The versions before 0.7.0 have no tag and no release page any more, only their images.

The image is a package of the account on `ghcr.io`. Its visibility is a setting of its own: a public repository does not make an existing private package public ([GitHub documentation](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)). The owner sets it once under **Package settings → Change visibility**.
