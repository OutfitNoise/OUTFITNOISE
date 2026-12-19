#!/bin/sh
# Consistent backup of database and photos. Run on the Docker host:
#   ops/backup.sh <web container> <postgres container> <target directory>
# The web container pauses for the copy. Keys are NOT included: store them separately, without them the photos stay locked.
set -eu
export MSYS_NO_PATHCONV=1
web=$1 db=$2 target=$3
umask 077
mkdir -p "$target"
docker stop "$web" > /dev/null
trap 'docker start "$web" > /dev/null' EXIT
docker exec "$db" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$target/database.dump"
docker run --rm --volumes-from "$web:ro" postgres:16-alpine tar -C /data/media -cf - . > "$target/media.tar"
(cd "$target" && sha256sum database.dump media.tar > SHA256SUMS)
echo "Backup written to $target. Copy it to another host."
