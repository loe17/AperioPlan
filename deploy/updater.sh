#!/bin/sh
# Wartet auf eine Aktualisierungsanfrage aus der Weboberfläche (Datei /update/request)
# und spielt den gewünschten Stand von GitHub ein. Nur das Programm wird neu gebaut –
# Datenbank, Dateien, Sicherungen und Einstellungen bleiben unberührt.
set -u
if ! command -v git >/dev/null 2>&1; then
  apk add --no-cache git >/dev/null 2>&1 || true
fi
git config --global --add safe.directory "$PWD"
echo "Updater bereit"
while true; do
  if [ -f /update/request ]; then
    REF=$(tr -d '[:space:]' < /update/request)
    rm -f /update/request
    [ -z "$REF" ] && REF=main
    # Strenge Prüfung: nur 'main' oder semantische Release-Tags (vX.Y.Z)
    case "$REF" in
      main) VALID=1 ;;
      *)
        if printf '%s\n' "$REF" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
          VALID=1
        else
          VALID=0
        fi
        ;;
    esac
    if [ "$VALID" -ne 1 ]; then
      printf '{"status":"failed","ref":"invalid","at":"%s"}\n' "$(date -Iseconds)" > /update/status.json
      printf '== Ungültiges Ziel abgelehnt (%s)\n' "$(date)" > /update/log.txt
      sleep 5
      continue
    fi
    printf '{"status":"running","ref":"%s","at":"%s"}\n' "$REF" "$(date -Iseconds)" > /update/status.json
    {
      echo "== Aktualisierung auf $REF gestartet $(date)"
      git fetch --tags origin && git checkout -q -- "$REF" && { [ "$REF" != "main" ] || git pull -q --ff-only origin main; } \
        && { [ -f deploy/Caddyfile ] || cp deploy/Caddyfile.example deploy/Caddyfile; } \
        && docker compose build app && docker compose up -d app
    } > /update/log.txt 2>&1
    if [ $? -eq 0 ]; then S="done"; else S="failed"; fi
    printf '{"status":"%s","ref":"%s","at":"%s"}\n' "$S" "$REF" "$(date -Iseconds)" > /update/status.json
  fi
  sleep 5
done
