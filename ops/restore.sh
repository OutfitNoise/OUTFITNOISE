#!/bin/sh
# Restores a backup into a fresh installation with the original keys. Run after its first successful start:
#   ops/restore.sh <web container> <postgres container> <backup directory>
# Replaces the database content and adds the photo files of the backup.
set -eu
export MSYS_NO_PATHCONV=1
web=$1 db=$2 source=$3
(cd "$source" && sha256sum -c SHA256SUMS)
docker stop "$web" > /dev/null
docker exec -i "$db" sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --single-transaction --exit-on-error' < "$source/database.dump"
docker run --rm -i --user 1000:1000 --volumes-from "$web" postgres:16-alpine tar -C /data/media -xf - < "$source/media.tar"
docker start "$web" > /dev/null
echo "Restored. Check /api/health and open a photo."
