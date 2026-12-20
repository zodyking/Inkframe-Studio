#!/bin/sh
# Builds dist/InkframeStudio.exe (Windows x64) from Linux, macOS or Windows (Git Bash).
set -eu
cd "$(dirname "$0")"
NODE_VERSION=${NODE_VERSION:-24.14.0}
(cd .. && npm ci --no-audit --no-fund && npm run build)
rm -rf stage && mkdir -p stage runtime ../dist
cp ../package.json ../package-lock.json stage/
(cd stage && npm ci --omit=dev --no-audit --no-fund)
if [ ! -f runtime/node.exe ]; then
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/win-x64/node.exe" -o runtime/node.exe
fi
go run pack.go
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -H=windowsgui" -o ../dist/InkframeStudio.exe .
echo "Built dist/InkframeStudio.exe"
