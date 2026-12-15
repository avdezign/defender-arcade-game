#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_DIR="$ROOT_DIR/Defender.app"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
ICONSET_DIR="$ROOT_DIR/macos/AppIcon.iconset"
TMP_BIN_ARM="$ROOT_DIR/macos/Defender-arm64"
TMP_BIN_X86="$ROOT_DIR/macos/Defender-x86_64"

echo "1/6 Building standalone HTML bundle..."
node "$ROOT_DIR/scripts/build-standalone.js"

echo "2/6 Preparing Defender.app bundle structure..."
rm -rf "$APP_DIR" "$ICONSET_DIR" "$TMP_BIN_ARM" "$TMP_BIN_X86"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"

echo "3/6 Generating macOS AppIcon.icns..."
node "$ROOT_DIR/macos/make-icon.js" "$RESOURCES_DIR/AppIcon.icns"

echo "4/6 Embedding game resources and Info.plist..."
cp "$ROOT_DIR/defender-standalone.html" "$RESOURCES_DIR/game.html"

cat > "$CONTENTS_DIR/Info.plist" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Defender</string>
  <key>CFBundleDisplayName</key>
  <string>DEFENDER</string>
  <key>CFBundleIdentifier</key>
  <string>com.arcade.defender</string>
  <key>CFBundleExecutable</key>
  <string>Defender</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>LSApplicationCategoryType</key>
  <string>public.app-category.arcade-games</string>
</dict>
</plist>
EOF

echo "5/6 Compiling native macOS binary (Swift + AppKit + WebKit)..."
SDK_PATH="$(xcrun --show-sdk-path)"
export TMPDIR="/tmp"
export CLANG_MODULE_CACHE_PATH="/tmp/defender_clang_cache"
SWIFT_CACHE="/tmp/defender_swift_cache"
mkdir -p "$CLANG_MODULE_CACHE_PATH" "$SWIFT_CACHE"

swiftc -O -parse-as-library -module-cache-path "$SWIFT_CACHE" -sdk "$SDK_PATH" -target arm64-apple-macosx13.0 \
  -framework Cocoa -framework WebKit \
  "$ROOT_DIR/macos/DefenderApp.swift" -o "$TMP_BIN_ARM"

if swiftc -O -parse-as-library -module-cache-path "$SWIFT_CACHE" -sdk "$SDK_PATH" -target x86_64-apple-macosx13.0 \
  -framework Cocoa -framework WebKit \
  "$ROOT_DIR/macos/DefenderApp.swift" -o "$TMP_BIN_X86" 2>/dev/null; then
  lipo -create "$TMP_BIN_ARM" "$TMP_BIN_X86" -output "$MACOS_DIR/Defender"
  rm -f "$TMP_BIN_ARM" "$TMP_BIN_X86"
  echo "    Built Universal binary (arm64 + x86_64)."
else
  mv "$TMP_BIN_ARM" "$MACOS_DIR/Defender"
  rm -f "$TMP_BIN_X86"
  echo "    Built native arm64 binary."
fi
rm -rf "$CLANG_MODULE_CACHE_PATH" "$SWIFT_CACHE"

chmod +x "$MACOS_DIR/Defender"

echo "6/6 Ad-hoc code signing Defender.app..."
STAGE_APP="/tmp/Defender-stage-$$.app"
rm -rf "$STAGE_APP"
ditto --norsrc "$APP_DIR" "$STAGE_APP"
xattr -cr "$STAGE_APP"
codesign --force --deep --sign - "$STAGE_APP"
rm -rf "$APP_DIR"
ditto "$STAGE_APP" "$APP_DIR"
rm -rf "$STAGE_APP"
codesign --verify --deep --strict "$APP_DIR"

echo "Done! Created standalone macOS application at: $APP_DIR"
