#!/usr/bin/env bash
# One-time: create GapWatch's Android upload keystore, store it in 1Password, and give
# GitHub Actions the four signing secrets. Run in YOUR terminal on the Mac (needs keytool,
# op signed in, gh logged in). Prints no secret. The key is permanent: every later update
# of tech.reddi.afterhours (GitHub release or dApp Store) must be signed with it.
set -euo pipefail

# A service-account token makes op ignore --account and see only its granted vaults.
unset OP_SERVICE_ACCOUNT_TOKEN

REPO=nissan/reddi-afterhours
export OP_ACCOUNT=${KEYSTORE_OP_ACCOUNT:-7TCUNGE7TZC3TNK3ANZEBKHASU}
OP_VAULT=${KEYSTORE_OP_VAULT:-OpenClaw-Agents}
ALIAS=gapwatch
TITLE="GapWatch Android upload keystore"

if ! op vault get "$OP_VAULT" --account "$OP_ACCOUNT" >/dev/null; then
  echo "Can't open vault \"$OP_VAULT\" in 1Password account $OP_ACCOUNT. Nothing was created." >&2
  echo "Find the right pair with: op account list   then   op vault list --account <account>" >&2
  echo "Then rerun as: KEYSTORE_OP_ACCOUNT=<account> KEYSTORE_OP_VAULT=<vault> $0" >&2
  exit 1
fi

if op item get "$TITLE" --account "$OP_ACCOUNT" --vault "$OP_VAULT" >/dev/null 2>&1; then
  echo "1Password already has \"$TITLE\". Not creating a second key." >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pass=$(openssl rand -base64 33 | tr -d '/+=\n' | cut -c1-32)

keytool -genkeypair -v -storetype PKCS12 -keystore "$work/gapwatch.p12" -alias "$ALIAS" \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$pass" -keypass "$pass" \
  -dname "CN=GapWatch, O=Redditech Pty Ltd, C=AU" >/dev/null 2>&1

# 1Password: the keystore file as a document, the password as a password item.
op document create "$work/gapwatch.p12" --title "$TITLE" --file-name gapwatch.p12 \
  --account "$OP_ACCOUNT" --vault "$OP_VAULT" >/dev/null
op item create --category password --title "$TITLE password" \
  --account "$OP_ACCOUNT" --vault "$OP_VAULT" "password=$pass" "alias[text]=$ALIAS" >/dev/null

# GitHub Actions secrets (values piped through stdin, not printed).
base64 < "$work/gapwatch.p12" | tr -d '\n' | gh secret set ANDROID_KEYSTORE_BASE64 --repo "$REPO"
printf '%s' "$pass" | gh secret set ANDROID_KEYSTORE_PASSWORD --repo "$REPO"
printf '%s' "$ALIAS" | gh secret set ANDROID_KEY_ALIAS --repo "$REPO"
printf '%s' "$pass" | gh secret set ANDROID_KEY_PASSWORD --repo "$REPO"

fp=$(keytool -list -v -keystore "$work/gapwatch.p12" -storetype PKCS12 -storepass "$pass" 2>/dev/null \
  | awk '/SHA256:/ {print $2; exit}')
echo "Done: keystore in 1Password (\"$TITLE\" + \"$TITLE password\"), 4 secrets set on $REPO."
echo "Certificate SHA-256 (public, safe to share): $fp"
