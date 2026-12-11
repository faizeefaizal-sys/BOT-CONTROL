#!/usr/bin/env bash
# Creates the Expo project and drops the AI TRADE Control Center source into it. Needs Node 20+.
# Optional environment variables (used by the GitHub build, handy locally too):
#   PACKAGE_ID         Android package id      (default com.yourname.botcontrol)
#   APP_NAME           App name on the phone   (default AI TRADE Control Center)
#   SUPABASE_URL       written into src/config.ts if set
#   SUPABASE_ANON_KEY  written into src/config.ts if set
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"
PACKAGE_ID="${PACKAGE_ID:-com.yourname.botcontrol}"
APP_NAME="${APP_NAME:-AI TRADE Control Center}"

if [ -d botcontrol ]; then
  echo "botcontrol/ already exists - delete it first if you want a fresh project."; exit 1
fi

npx --yes create-expo-app@latest botcontrol --template blank-typescript --yes
cd botcontrol
npx expo install @supabase/supabase-js @react-native-async-storage/async-storage \
  react-native-url-polyfill react-native-safe-area-context \
  expo-linear-gradient react-native-svg expo-haptics @expo/vector-icons
cp "$HERE/app/App.tsx" ./App.tsx
cp -r "$HERE/app/src" ./src
cp "$HERE/app/eas.json" ./eas.json

if [ -n "$SUPABASE_URL" ] && [ -n "$SUPABASE_ANON_KEY" ]; then
  cat > src/config.ts <<EOF
// Written by setup.sh from environment variables.
export const SUPABASE_URL = '${SUPABASE_URL}';
export const SUPABASE_ANON_KEY = '${SUPABASE_ANON_KEY}';
EOF
  echo "Wrote src/config.ts from SUPABASE_URL / SUPABASE_ANON_KEY."
fi

# app name, slug, package id, dark background
APP_NAME="$APP_NAME" PACKAGE_ID="$PACKAGE_ID" node -e '
const fs=require("fs");const p="app.json";const j=JSON.parse(fs.readFileSync(p));
j.expo.name=process.env.APP_NAME;
j.expo.userInterfaceStyle="automatic";
j.expo.backgroundColor="#0a0b0d";
j.expo.android={...(j.expo.android||{}),package:process.env.PACKAGE_ID};
fs.writeFileSync(p,JSON.stringify(j,null,2));'

echo
echo "Done. Package id: $PACKAGE_ID"
echo "Next: check botcontrol/src/config.ts, then run:  npx eas-cli build -p android --profile preview"
