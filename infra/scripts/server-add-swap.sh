#!/usr/bin/env bash
# Adds a 2 GB swap file on the production server (the existing 512 MB swap is full). Run ON the server as root; it is safe to run twice.
# Why: the outreach scraper (Chromium) must never push the database or the backend out of memory.
set -euo pipefail
F=/swapfile2
if swapon --show=NAME --noheadings | grep -qx "$F"; then echo "$F already active"; swapon --show; exit 0; fi
[ -e "$F" ] || { fallocate -l 2G "$F" 2>/dev/null || dd if=/dev/zero of="$F" bs=1M count=2048 status=none; }
chmod 600 "$F"
mkswap "$F" >/dev/null
swapon "$F"
grep -q "^$F " /etc/fstab || echo "$F none swap sw 0 0" >> /etc/fstab
swapon --show; free -m | head -3
