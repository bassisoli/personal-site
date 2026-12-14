#!/bin/bash
set -e

# Load env
source /Users/christian/Claude_code/Other/personal-site/.env

# Push to git
git add -A
git commit -m "${1:-Deploy}"
# Use the bassisoli login saved in the macOS keychain, not the gh CLI
# (gh may be signed in to a different GitHub account).
git -c 'credential.https://github.com.helper=' -c 'credential.https://github.com.helper=osxkeychain' push

# Purge Cloudflare cache
echo "Purging Cloudflare cache..."
curl -s -X POST "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/purge_cache" \
  -H "Authorization: Bearer $CLOUDFLARE_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"purge_everything":true}' | python3 -c "import sys,json; r=json.load(sys.stdin); print('Cache purged.' if r['success'] else f'Error: {r[\"errors\"]}')"
