#!/bin/sh
# Writes the .env for docker-compose.yml, with its own random values for each installation.
#   sh scripts/setup.sh --image ghcr.io/account/outfitnoise:1.2.3 [--url https://clothes.example.org] [--port 3000] [--dir folder]
# An existing .env always stays as it is. If something is missing in it, the script stops and creates nothing new:
# With a new key, stored photos and API keys would be lost.
set -eu
umask 077

fail() { printf '%s\n' "$@" >&2; exit 1; }

image=${GARDEROBE_IMAGE:-} url='' port=3000 dir=''
while [ $# -gt 0 ]; do
  case $1 in
    --image|--url|--port|--dir) [ $# -ge 2 ] || fail "A value is missing after $1." ;;
    *) fail "Unknown option: $1" "Allowed are --image, --url, --port and --dir." ;;
  esac
  case $1 in --image) image=$2 ;; --url) url=$2 ;; --port) port=$2 ;; --dir) dir=$2 ;; esac
  shift 2
done
[ -n "$dir" ] || dir=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
[ -d "$dir" ] || fail "The folder $dir does not exist."
target=$dir/.env
required='GARDEROBE_IMAGE BETTER_AUTH_URL BETTER_AUTH_SECRET SETUP_TOKEN ENCRYPTION_KEY MEDIA_ENCRYPTION_KEY DB_PASSWORD AUTH_DB_PASSWORD POSTGRES_USER POSTGRES_PASSWORD'

if [ -e "$target" ] || [ -L "$target" ]; then
  [ -f "$target" ] && [ -r "$target" ] || fail "$target cannot be read. Nothing was changed."
  missing=
  for name in $required; do
    grep -Eq "^[[:space:]]*(export[[:space:]]+)?$name=[\"']?[^\"'[:space:]]" "$target" || missing="$missing $name"
  done
  [ -z "$missing" ] || fail "$target is incomplete. Missing:$missing" \
    "Nothing was changed. Enter the old values from your backup, see docs/installation-docker-compose.md, section Restore." \
    "New keys would make existing photos and API keys unreadable, so this script creates none."
  echo "$target is complete. Nothing was changed."
  exit 0
fi

[ -n "$image" ] || fail "Name the image, for example: sh scripts/setup.sh --image ghcr.io/account/outfitnoise:1.2.3"
case $image in *[!A-Za-z0-9._:/@-]*) fail "This is not a valid image reference." ;; esac
case $port in ''|*[!0-9]*) fail "The port must be a number." ;; esac
[ "$port" -ge 1 ] && [ "$port" -le 65535 ] || fail "The port must be between 1 and 65535."
[ -n "$url" ] || url=http://localhost:$port
case $url in *[!A-Za-z0-9.:/_-]*|*://*/*) fail "The address must look like https://clothes.example.org, without a path." ;; http://?*|https://?*) ;; *) fail "The address must start with https:// or http://." ;; esac

# Volumes without .env mean: an installation ran here before, and its keys are not here now.
if command -v docker > /dev/null 2>&1; then
  project=${COMPOSE_PROJECT_NAME:-$(basename -- "$(CDPATH='' cd -- "$dir" && pwd)" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_-]//g; s/^[_-]*//')}
  for volume in postgresql-data garderobe-media; do
    if docker volume inspect "${project}_$volume" > /dev/null 2>&1; then
      fail "The volume ${project}_$volume already exists, but there is no $target." \
        "Nothing was changed. Restore the old .env from your backup, see docs/installation-docker-compose.md, section Restore."
    fi
  done
fi

bytes() { head -c 32 /dev/urandom; }
secret() { bytes | od -An -v -tx1 | tr -d ' \n'; }
key() { bytes | base64 | tr -d '\n'; }

temporary=$dir/.env.new.$$
trap 'rm -f -- "$temporary"' EXIT
trap 'exit 1' HUP INT TERM
auth_secret=$(secret) setup_token=$(secret) ai_key=$(key) media_key=$(key)
app_password=$(secret) auth_password=$(secret) admin_password=$(secret) admin_name=admin_$(secret | cut -c1-12)
for value in "$auth_secret" "$setup_token" "$app_password" "$auth_password" "$admin_password"; do [ ${#value} -eq 64 ] || fail "Random values could not be created. Nothing was changed."; done
for value in "$ai_key" "$media_key"; do [ ${#value} -eq 44 ] || fail "Keys could not be created. Nothing was changed."; done

{ cat > "$temporary" <<END
# Created by scripts/setup.sh. This file contains every secret of the installation and does not belong in Git.
# Back up ENCRYPTION_KEY and MEDIA_ENCRYPTION_KEY separately from the volumes: without them, API keys and photos are lost.
GARDEROBE_IMAGE=$image
BETTER_AUTH_URL=$url
GARDEROBE_BIND=127.0.0.1
GARDEROBE_PORT=$port
BETTER_AUTH_SECRET=$auth_secret
SETUP_TOKEN=$setup_token
ENCRYPTION_KEY=$ai_key
MEDIA_ENCRYPTION_KEY=$media_key
DB_PASSWORD=$app_password
AUTH_DB_PASSWORD=$auth_password
POSTGRES_USER=$admin_name
POSTGRES_PASSWORD=$admin_password
END
} 2> /dev/null || fail "Cannot write in $dir. Nothing was changed."
chmod 600 "$temporary"
# ln never replaces an existing file. So .env exists either completely or not at all, even with two runs at once.
ln "$temporary" "$target" 2> /dev/null || fail "$target could not be created. Nothing was changed."

echo "$target was created."
echo "1. Save ENCRYPTION_KEY and MEDIA_ENCRYPTION_KEY in your password manager now."
echo "2. Start with: docker compose up -d --wait"
echo "3. Open $url. The setup code is in .env, under SETUP_TOKEN."
