#!/bin/bash
# Puts a new Microsoft (Azure app) client secret into Therapy's settings on production and UAT,
# then checks Microsoft accepts it. The secret is typed in hidden and never printed.
# Usage: ./update-graph-secret.sh
set -e
AWS=/Users/peterchen/Library/Python/3.9/bin/aws
INSTANCE=i-07cb866fad56e0586
REGION=ap-southeast-2

read -r -s -p "Paste the new client secret VALUE (not the Secret ID), then press Enter: " SECRET; echo
[ ${#SECRET} -lt 20 ] && { echo "That looks too short to be a client secret value. Nothing changed."; exit 1; }
S64=$(printf '%s' "$SECRET" | base64 | tr -d '\n'); unset SECRET

REMOTE=$(cat <<EOF
set -e
SECRET=\$(echo '$S64' | base64 -d)
for D in /opt/therapy/server/pm.db /opt/therapy-uat/server/pm.db; do
  [ -f "\$D" ] || continue
  ESC=\$(printf '%s' "\$SECRET" | sed "s/'/''/g")
  sqlite3 "\$D" "UPDATE settings SET value='\$ESC' WHERE key='graph_client_secret'"
  echo "updated: \$D"
done
D=/opt/therapy/server/pm.db
T=\$(sqlite3 -readonly \$D "select value from settings where key='graph_tenant_id'")
C=\$(sqlite3 -readonly \$D "select value from settings where key='graph_client_id'")
R=\$(curl -s -X POST "https://login.microsoftonline.com/\$T/oauth2/v2.0/token" \
  --data-urlencode grant_type=client_credentials --data-urlencode "client_id=\$C" \
  --data-urlencode "client_secret=\$SECRET" --data-urlencode scope=https://graph.microsoft.com/.default)
if echo "\$R" | grep -q access_token; then
  echo "CHECK: Microsoft accepted the new secret"
  # Record the new expiry date now (Settings → Integrations and the reminders), not at the next daily check.
  TOK=\$(echo "\$R" | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
  EXP=\$(curl -s -H "Authorization: Bearer \$TOK" "https://graph.microsoft.com/v1.0/applications(appId='\$C')?\\\$select=passwordCredentials" \
    | python3 -c 'import sys,json;e=sorted(p["endDateTime"] for p in json.load(sys.stdin).get("passwordCredentials",[]));print(e[-1] if e else "")' 2>/dev/null)
  if [ -n "\$EXP" ]; then
    for D in /opt/therapy/server/pm.db /opt/therapy-uat/server/pm.db; do
      [ -f "\$D" ] && sqlite3 "\$D" "INSERT OR REPLACE INTO settings (key, value) VALUES ('graph_secret_expires', '\$EXP'); DELETE FROM settings WHERE key = 'graph_secret_reminders'"
    done
    echo "New expiry recorded: \$EXP (UTC)"
  fi
else echo "CHECK FAILED: \$(echo "\$R" | grep -o '"error_description":"[^"]*' | cut -c1-200)"; fi
EOF
)
B=$(printf '%s' "$REMOTE" | base64 | tr -d '\n')
CID=$($AWS ssm send-command --region $REGION --instance-ids $INSTANCE --document-name AWS-RunShellScript \
  --parameters "commands=[\"echo $B | base64 -d | bash\"]" --query Command.CommandId --output text)
echo "Updating the server…"
for i in $(seq 1 30); do
  ST=$($AWS ssm get-command-invocation --region $REGION --command-id $CID --instance-id $INSTANCE --query Status --output text 2>/dev/null || true)
  [ "$ST" = Success ] || [ "$ST" = Failed ] && break; sleep 2
done
$AWS ssm get-command-invocation --region $REGION --command-id $CID --instance-id $INSTANCE --query '[StandardOutputContent,StandardErrorContent]' --output text
