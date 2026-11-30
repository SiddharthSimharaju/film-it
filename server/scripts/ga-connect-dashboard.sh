#!/usr/bin/env bash
# One command that connects the owner dashboard (filmroom.in/admin) to Google Analytics. Run it yourself, from a normal terminal:
#     bash server/scripts/ga-connect-dashboard.sh
# It uses the Filmroom Google login from ga-login.sh (personal account, ~/.config/gcloud-filmroom), and
#   1. creates a service account `filmroom-dashboard` in project filmroom-app-4919 (no project roles: it can do nothing but what step 3 grants),
#   2. gives it the Viewer role on the Analytics property (read-only),
#   3. stores its key as the Worker secret GA_SERVICE_ACCOUNT, piped straight in (the key is never written to a file or printed).
# Safe to run again: it makes a fresh key each time and the Worker uses the newest one. Delete old keys in the Cloud console (IAM > Service accounts) if you like.
set -euo pipefail
export CLOUDSDK_CONFIG="$HOME/.config/gcloud-filmroom"
PROJ=filmroom-app-4919; PROP=565936259; ACC=filmroom-dashboard
cd "$(dirname "$0")/.."
python3 - <<'PY' | (cd "$PWD" && npx wrangler secret put GA_SERVICE_ACCOUNT)
import base64, json, os, subprocess, sys, urllib.request, urllib.error
TOKEN = subprocess.run(['gcloud', 'auth', 'application-default', 'print-access-token'], capture_output=True, text=True).stdout.strip()
if not TOKEN: sys.exit('No Filmroom Google login: run  bash server/scripts/ga-login.sh  first.')
PROJ, PROP, ACC = 'filmroom-app-4919', '565936259', 'filmroom-dashboard'
def call(method, url, body=None):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': 'Bearer ' + TOKEN, 'x-goog-user-project': PROJ, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read())
        except Exception: return e.code, {}
def say(m): print(m, file=sys.stderr)
s, d = call('POST', f'https://serviceusage.googleapis.com/v1/projects/{PROJ}/services/iam.googleapis.com:enable', {}); say(f'enable IAM API: {s}')
s, d = call('POST', f'https://iam.googleapis.com/v1/projects/{PROJ}/serviceAccounts', {'accountId': ACC, 'serviceAccount': {'displayName': 'Filmroom dashboard (read-only analytics)'}})
say(f'service account: {s} ' + ('(already exists)' if s == 409 else (d.get('error') or {}).get('message', '')[:120]))
email = f'{ACC}@{PROJ}.iam.gserviceaccount.com'
s, d = call('POST', f'https://analyticsadmin.googleapis.com/v1alpha/properties/{PROP}/accessBindings', {'user': email, 'roles': ['predefinedRoles/viewer']})
say(f'Analytics Viewer access: {s} ' + ('(already granted)' if s == 409 else (d.get('error') or {}).get('message', '')[:160]))
s, d = call('POST', f'https://iam.googleapis.com/v1/projects/{PROJ}/serviceAccounts/{email}/keys', {'keyAlgorithm': 'KEY_ALG_RSA_2048', 'privateKeyType': 'TYPE_GOOGLE_CREDENTIALS_FILE'})
if s != 200: sys.exit(f'Could not create the key ({s}): ' + (d.get("error") or {}).get("message", ""))
sys.stdout.write(base64.b64decode(d['privateKeyData']).decode())      # straight into `wrangler secret put`
PY
echo "Done. Open https://filmroom.in/admin/ and press Refresh: the Google Analytics dot turns green."
