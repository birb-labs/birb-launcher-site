#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/build_docs.py
wrangler --profile "${BIRB_WRANGLER_PROFILE:-birblabs}" pages deploy public --project-name "${BIRB_PAGES_PROJECT:-birb-launcher}" --branch main --commit-dirty=true
