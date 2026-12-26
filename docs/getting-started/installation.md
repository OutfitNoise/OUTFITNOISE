# Installation

OUTFITNOISE is one container image and a PostgreSQL database. Two ways lead to the same installation:

| Way | Good for | Guide |
| --- | --- | --- |
| Docker Compose | A server on which you run Docker yourself | [Docker Compose](../deployment/docker-compose.md) |
| Coolify | A server that already runs Coolify | [Coolify](../deployment/coolify.md) |

## Requirements

- **Docker** with Compose v2, or **Coolify**. PostgreSQL 16 is part of the installation, you do not need your own.
- **A `linux/amd64` server.** Images for other platforms, for example `arm64`, are not published and not tested.
- **HTTPS** for the public address. Without it, the camera and the installation as an app do not work in many browsers. See [Reverse proxy](../deployment/reverse-proxy.md).
- **Storage** for the photos. The default limit is 2048 MB per person.

An AI provider is optional. Closet, outfit selection, planning and statistics work without one.

## The image

```text
ghcr.io/outfitnoise/outfitnoise:<version>
```

The [release page](https://github.com/OutfitNoise/OUTFITNOISE/releases) names the newest version and its digest. Use a fixed version or the digest, not `:latest`, so that an update happens only when you want it.

If Docker answers `unauthorized` or `denied`, the image is not public for you. Then sign in once on the server with a GitHub token that has only the right `read:packages`: `docker login ghcr.io`.

## Build it yourself

In the folder of the repository. This image is not tested by the pipeline.

```sh
docker build -t garderobe:local .
```

The build needs no arguments and no secrets. Use `garderobe:local` as `GARDEROBE_IMAGE`.

## Names

The product is called OUTFITNOISE. Its technical name is still `garderobe`: service, database, volumes and variables such as `GARDEROBE_IMAGE`. A new name would break existing installations.

## After the installation

Go on with the [first setup](first-setup.md). Do it at once: until the first account exists, whoever knows the setup code can create it.
