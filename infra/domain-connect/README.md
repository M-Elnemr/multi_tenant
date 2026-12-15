# Domain Connect (one-click DNS for a shop's own domain)

Lets a shop owner press "Connect automatically": their DNS host (GoDaddy, Cloudflare ...) writes the TXT proof, the root A record and the www CNAME.
Backend: `core/tenant/DomainConnectService`, endpoint `GET /api/v1/tenant/domains/{id}/auto-connect`. Off until configured.

## One-time setup
1. **Signing key** (keep the private key secret, e.g. `/opt/multitenant/secrets/domainconnect.pem`):
   ```
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out domainconnect.pem
   ./make-key-records.sh domainconnect.pem      # prints the TXT records to add
   ```
2. **Publish the public key** in DNS of `elmanassa.shop` (GoDaddy): one TXT record per printed line, all with host `_dck1`
   (value `p=1,a=RS256,d=...`, `p=2,...`). Check with `dig +short TXT _dck1.elmanassa.shop`.
3. **Submit the template** (root domains only; it writes `_platform-verify` TXT `elmanassa-verify=<token>`, the root A record and the www CNAME; the backend accepts that prefixed value as well as the bare token) `elmanassa.shop.custom-domain.json` as a pull request to https://github.com/Domain-Connect/Templates
   (file name `<providerId>.<serviceId>.json`) and ask GoDaddy to onboard it (their review time is not under our control; sandbox testing is documented in that repo).
4. **Configure the server**: `DOMAINCONNECT_ENABLED=true`, `DOMAINCONNECT_PROVIDER_ID=elmanassa.shop`, `DOMAINCONNECT_KEY_FILE=<path in the container>`,
   and make sure `PLATFORM_EDGE_IP` is set (a root domain needs an A record). Mount the key file read-only into the backend container.

Until a DNS host has onboarded the template, `auto-connect` returns `supported:false` and the page offers the manual records plus a link to that host's DNS screen.
