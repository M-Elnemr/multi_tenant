#!/bin/sh
# Prints the TXT records (one per line) that publish the public key of a PKCS8 PEM private key for Domain Connect request signing.
set -eu
key="${1:?usage: make-key-records.sh private-key.pem}"
openssl pkey -in "$key" -pubout -outform DER | openssl base64 -A | python3 -c '
import sys
b = sys.stdin.read().strip()
n = 1
for i in range(0, len(b), 200):
    print("p=%d,a=RS256,d=%s" % (n, b[i:i+200])); n += 1
'
