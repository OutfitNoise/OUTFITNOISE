#!/bin/sh
# Schreibt die .env für docker-compose.yml, mit eigenen Zufallswerten für jede Installation.
#   sh scripts/setup.sh --image ghcr.io/konto/outfitnoise:1.2.3 [--url https://kleider.example.org] [--port 3000] [--dir Ordner]
# Eine vorhandene .env bleibt immer unverändert. Fehlt darin etwas, bricht das Skript ab und erzeugt nichts neu:
# Mit einem neuen Schlüssel wären gespeicherte Fotos und API-Keys verloren.
set -eu
umask 077

fail() { printf '%s\n' "$@" >&2; exit 1; }

image=${GARDEROBE_IMAGE:-} url='' port=3000 dir=''
while [ $# -gt 0 ]; do
  case $1 in
    --image|--url|--port|--dir) [ $# -ge 2 ] || fail "Nach $1 fehlt ein Wert." ;;
    *) fail "Unbekannte Angabe: $1" "Erlaubt sind --image, --url, --port und --dir." ;;
  esac
  case $1 in --image) image=$2 ;; --url) url=$2 ;; --port) port=$2 ;; --dir) dir=$2 ;; esac
  shift 2
done
[ -n "$dir" ] || dir=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
[ -d "$dir" ] || fail "Den Ordner $dir gibt es nicht."
target=$dir/.env
required='GARDEROBE_IMAGE BETTER_AUTH_URL BETTER_AUTH_SECRET SETUP_TOKEN ENCRYPTION_KEY MEDIA_ENCRYPTION_KEY DB_PASSWORD AUTH_DB_PASSWORD POSTGRES_USER POSTGRES_PASSWORD'

if [ -e "$target" ] || [ -L "$target" ]; then
  [ -f "$target" ] && [ -r "$target" ] || fail "$target lässt sich nicht lesen. Es wurde nichts geändert."
  missing=
  for name in $required; do
    grep -Eq "^[[:space:]]*(export[[:space:]]+)?$name=[\"']?[^\"'[:space:]]" "$target" || missing="$missing $name"
  done
  [ -z "$missing" ] || fail "$target ist unvollständig. Es fehlt:$missing" \
    "Es wurde nichts geändert. Trage die alten Werte aus deiner Sicherung ein, siehe docs/installation-docker-compose.md, Abschnitt Wiederherstellen." \
    "Neue Schlüssel würden vorhandene Fotos und API-Keys unlesbar machen, deshalb erzeugt das Skript keine."
  echo "$target ist vollständig. Es wurde nichts geändert."
  exit 0
fi

[ -n "$image" ] || fail "Gib das Image an, zum Beispiel: sh scripts/setup.sh --image ghcr.io/konto/outfitnoise:1.2.3"
case $image in *[!A-Za-z0-9._:/@-]*) fail "Das ist keine gültige Image-Angabe." ;; esac
case $port in ''|*[!0-9]*) fail "Der Port muss eine Zahl sein." ;; esac
[ "$port" -ge 1 ] && [ "$port" -le 65535 ] || fail "Der Port muss zwischen 1 und 65535 liegen."
[ -n "$url" ] || url=http://localhost:$port
case $url in *[!A-Za-z0-9.:/_-]*|*://*/*) fail "Die Adresse muss wie https://kleider.example.org aussehen, ohne Pfad." ;; http://?*|https://?*) ;; *) fail "Die Adresse muss mit https:// oder http:// beginnen." ;; esac

# Volumes ohne .env heißen: Hier lief schon eine Installation, und ihre Schlüssel sind gerade nicht da.
if command -v docker > /dev/null 2>&1; then
  project=${COMPOSE_PROJECT_NAME:-$(basename -- "$(CDPATH='' cd -- "$dir" && pwd)" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_-]//g; s/^[_-]*//')}
  for volume in postgresql-data garderobe-media; do
    if docker volume inspect "${project}_$volume" > /dev/null 2>&1; then
      fail "Es gibt schon das Volume ${project}_$volume, aber keine $target." \
        "Es wurde nichts geändert. Stelle die alte .env aus deiner Sicherung wieder her, siehe docs/installation-docker-compose.md, Abschnitt Wiederherstellen."
    fi
  done
fi

bytes() { head -c 32 /dev/urandom; }
secret() { bytes | od -An -v -tx1 | tr -d ' \n'; }
key() { bytes | base64 | tr -d '\n'; }

temporary=$dir/.env.neu.$$
trap 'rm -f -- "$temporary"' EXIT
trap 'exit 1' HUP INT TERM
auth_secret=$(secret) setup_token=$(secret) ai_key=$(key) media_key=$(key)
app_password=$(secret) auth_password=$(secret) admin_password=$(secret) admin_name=admin_$(secret | cut -c1-12)
for value in "$auth_secret" "$setup_token" "$app_password" "$auth_password" "$admin_password"; do [ ${#value} -eq 64 ] || fail "Es ließen sich keine Zufallswerte erzeugen. Es wurde nichts geändert."; done
for value in "$ai_key" "$media_key"; do [ ${#value} -eq 44 ] || fail "Es ließen sich keine Schlüssel erzeugen. Es wurde nichts geändert."; done

{ cat > "$temporary" <<END
# Von scripts/setup.sh erzeugt. Diese Datei enthält alle Geheimnisse der Installation und gehört nicht in Git.
# ENCRYPTION_KEY und MEDIA_ENCRYPTION_KEY getrennt von den Volumes sichern: Ohne sie sind API-Keys und Fotos verloren.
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
} 2> /dev/null || fail "In $dir lässt sich nicht schreiben. Es wurde nichts geändert."
chmod 600 "$temporary"
# ln ersetzt nie eine vorhandene Datei. So gibt es .env entweder ganz oder gar nicht, auch bei zwei Läufen zugleich.
ln "$temporary" "$target" 2> /dev/null || fail "$target ließ sich nicht anlegen. Es wurde nichts geändert."

echo "$target ist angelegt."
echo "1. Sichere ENCRYPTION_KEY und MEDIA_ENCRYPTION_KEY jetzt in deinem Passwortmanager."
echo "2. Starte mit: docker compose up -d --wait"
echo "3. Öffne $url. Der Einrichtungscode steht in .env unter SETUP_TOKEN."
