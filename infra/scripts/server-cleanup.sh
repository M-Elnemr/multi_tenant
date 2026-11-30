#!/usr/bin/env bash
# Frees disk on the production server: old DB dumps, old config copies and unused multitenant images.
# Run ON the server (or:  ssh scanner-vps 'bash -s' < infra/scripts/server-cleanup.sh   for the dry run,  ... bash -s -- --run  to delete).
# Default is a DRY RUN: it only prints what it would remove and what it keeps.
#
# KEEPS: every running container's image, ONE previous backend/web version (the rollback pair named below), the newest DB dump,
#        the live docker-compose*.yml, .env, secrets/, docker volumes (database, uploads, Evolution sessions), nginx conf and certificates.
# REMOVES: all older db dumps, *.pre-lawyer* config copies, nginx-backup tarballs, /opt/multitenant/*.bak*|*.pre-* copies,
#          old multitenant backend/web image tags, and dangling image layers.
set -u
RUN=0; [ "${1:-}" = "--run" ] && RUN=1
BACKEND_ROLLBACK=${BACKEND_ROLLBACK:-multitenant-backend:rollback-c21d65a}
WEB_ROLLBACK=${WEB_ROLLBACK:-multitenant-web:rollback-bd05895}
say() { echo "$@"; }
do_rm() { if [ $RUN = 1 ]; then rm -f "$@"; else printf 'would remove %s\n' "$@"; fi; }

say "disk before: $(df -h / | tail -1 | awk '{print $3" used, "$4" free"}')  [$([ $RUN = 1 ] && echo DELETING || echo DRY RUN)]"

# --- images
for t in "$BACKEND_ROLLBACK" "$WEB_ROLLBACK"; do docker image inspect "$t" >/dev/null 2>&1 || { say "!! rollback tag $t not found: stopping so nothing important is removed"; exit 1; }; done
KEEP=$( (docker ps -q | xargs -n1 docker inspect -f '{{.Image}}'; docker image inspect -f '{{.Id}}' "$BACKEND_ROLLBACK" "$WEB_ROLLBACK") | sort -u)
docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep -E '^(ghcr.io/m-elnemr/multi_tenant-(backend|web)|multitenant-(backend|web)):' | while read -r tag short; do
  full=$(docker image inspect -f '{{.Id}}' "$short")
  if echo "$KEEP" | grep -q "$full"; then say "keep   $tag"; else
    if [ $RUN = 1 ]; then docker rmi "$tag" >/dev/null 2>&1 && say "removed $tag"; else say "REMOVE $tag"; fi
  fi
done
[ $RUN = 1 ] && docker image prune -f | tail -1

# --- DB dumps: keep only the newest
cd /root/backups 2>/dev/null && { say "keeping newest dump: $(ls -t *.dump | head -1)"; ls -t *.dump | tail -n +2 | while read -r f; do do_rm "/root/backups/$f"; done; }

# --- config copies
for f in /root/backups/*.pre-lawyer-sub /root/backups/env.pre-lawyer-* /root/nginx-backup-*.tgz; do [ -e "$f" ] && do_rm "$f"; done
find /opt/multitenant -maxdepth 1 -type f \( -name '*.bak*' -o -name '*.pre-*' \) | while read -r f; do do_rm "$f"; done

say "disk after:  $(df -h / | tail -1 | awk '{print $3" used, "$4" free"}')"
say "containers:"; docker ps --format '  {{.Names}} {{.Status}}'
