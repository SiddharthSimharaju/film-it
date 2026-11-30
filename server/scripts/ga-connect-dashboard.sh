#!/usr/bin/env bash
# One command that connects the owner dashboard (filmroom.in/admin) to Google Analytics. Run it yourself, from a normal terminal:
#     bash server/scripts/ga-connect-dashboard.sh
# It uses the Filmroom Google login from ga-login.sh (personal account, ~/.config/gcloud-filmroom), and
#   1. creates a service account `filmroom-dashboard` in project filmroom-app-4919 (no project roles),
#   2. tries to give it the Viewer role on the Analytics property (read-only). If your login lacks the scope for that, it tells you the one
#      thing to do by hand: Analytics > Admin > Property access management > + > add the service account's email as Viewer,
#   3. stores its key as the Worker secret GA_SERVICE_ACCOUNT, piped straight in (never written to a file or printed). Nothing is stored unless a real key was made.
# Safe to run again: it makes a fresh key each time and the Worker uses the newest one.
set -uo pipefail
export CLOUDSDK_CONFIG="$HOME/.config/gcloud-filmroom"
cd "$(dirname "$0")/.."
SA_EMAIL="filmroom-dashboard@filmroom-app-4919.iam.gserviceaccount.com"

KEY="$(python3 - <<'PY'
import base64, json, subprocess, sys, time, urllib.request, urllib.error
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
msg = lambda d: (d.get('error') or {}).get('message', '')[:140]
s, d = call('POST', f'https://serviceusage.googleapis.com/v1/projects/{PROJ}/services/iam.googleapis.com:enable', {}); say(f'enable IAM API: {s}')
s, d = call('POST', f'https://iam.googleapis.com/v1/projects/{PROJ}/serviceAccounts', {'accountId': ACC, 'serviceAccount': {'displayName': 'Filmroom dashboard (read-only analytics)'}})
say('service account: ' + ('already exists' if s == 409 else 'created' if s == 200 else f'{s} {msg(d)}'))
email = f'{ACC}@{PROJ}.iam.gserviceaccount.com'
s, d = call('POST', f'https://analyticsadmin.googleapis.com/v1alpha/properties/{PROP}/accessBindings', {'user': email, 'roles': ['predefinedRoles/viewer']})
say('Analytics Viewer access: ' + ('already granted' if s == 409 else 'granted' if s == 200 else 'NOT done automatically (needs a scope your login lacks): add it by hand, see the note below'))
for attempt in range(8):                                    # a new service account takes a few seconds to be usable
    s, d = call('POST', f'https://iam.googleapis.com/v1/projects/{PROJ}/serviceAccounts/{email}/keys', {'keyAlgorithm': 'KEY_ALG_RSA_2048', 'privateKeyType': 'TYPE_GOOGLE_CREDENTIALS_FILE'})
    if s == 200: break
    say(f'creating the key (try {attempt + 1}/8): {s} {msg(d)}'); time.sleep(5)
if s != 200: sys.exit('Could not create the key. Nothing was stored.')
sys.stdout.write(base64.b64decode(d['privateKeyData']).decode())      # captured by the shell, never printed
PY
)"
if [ -z "$KEY" ]; then echo "No key was made, so nothing was stored. Run the script again."; exit 1; fi
printf '%s' "$KEY" | npx wrangler secret put GA_SERVICE_ACCOUNT || { echo "Could not store the secret."; exit 1; }
unset KEY
cat <<MSG

Key stored. One manual step if the line above said "NOT done automatically" (skip it if it said granted):
  Google Analytics > Admin > Property access management > + > Add users
  Email:  $SA_EMAIL
  Role:   Viewer          (untick "notify by email")
Then open https://filmroom.in/admin/ and press Refresh: the Google Analytics dot turns green.
MSG
