#!/usr/bin/env bash
set -euo pipefail

REPO="${1:-dduartess/greengate}"

apply() {
  local branch="$1"
  shift

  local contexts
  contexts=$(printf '%s\n' "$@" | jq -R . | jq -s .)

  jq -n --argjson checks "$contexts" '{
    required_status_checks: {
      strict: true,
      contexts: $checks
    },
    enforce_admins: true,
    required_pull_request_reviews: {
      dismiss_stale_reviews: true,
      require_code_owner_reviews: false,
      required_approving_review_count: 0
    },
    restrictions: null,
    required_linear_history: true,
    allow_force_pushes: false,
    allow_deletions: false,
    required_conversation_resolution: true
  }' | gh api -X PUT "repos/${REPO}/branches/${branch}/protection" \
    -H "Accept: application/vnd.github+json" \
    --input -

  echo "protection applied to ${REPO}:${branch}"
}

apply develop quality docs commits architecture gitleaks secrets audit
apply main quality docs commits architecture gitleaks secrets audit release-source
