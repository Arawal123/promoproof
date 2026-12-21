#!/usr/bin/env bash
set -euo pipefail
: "${GROUP:?Set GROUP to the dedicated deployment resource group}"
[[ "$GROUP" == promoproof-* && "${1:-}" == "$GROUP" ]] || { echo "Pass the exact promoproof-* group as argument"; exit 2; }
az group delete -n "$GROUP"
