#!/usr/bin/env bash
set -euo pipefail

root="repos/$GITHUB_REPOSITORY"
origin=https://instagram-clone-perrysmithmoss.vercel.app

active_release() {
  local deployment id revision status status_id url
  deployment=$(gh api "$root/deployments?environment=Production&per_page=1" --jq '.[0] // empty') || return $?
  [[ -n "$deployment" ]] || return 0
  id=$(jq -r 'select(.environment == "Production" and .creator.login == "vercel[bot]") | .id' <<< "$deployment")
  revision=$(jq -r '.sha' <<< "$deployment")
  [[ "$id" =~ ^[1-9][0-9]*$ && "$revision" =~ ^[a-f0-9]{40}$ ]] || return 0
  status=$(gh api "$root/deployments/$id/statuses?per_page=1" --jq '.[0] // empty') || return $?
  [[ -n "$status" ]] || return 0
  status_id=$(jq -r 'select(.environment == "Production" and .creator.login == "vercel[bot]" and .state == "success") | .id' <<< "$status")
  url=$(jq -r '.environment_url' <<< "$status")
  [[ "$status_id" =~ ^[1-9][0-9]*$ && "$url" =~ ^https://instagram-clone-ohdn-[a-z0-9]+-perrysmithmoss-projects\.vercel\.app$ ]] || return 0
  printf '%s %s %s %s\n' "$id" "$status_id" "$revision" "$url"
}

if [[ "$1" == select ]]; then
  active=$(active_release)
  if [[ -z "$active" ]]; then
    echo "Skipped. No current successful Vercel production deployment." >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi
  read -r id status_id revision url <<< "$active"
  if [[ "$GITHUB_EVENT_NAME" == deployment_status ]]; then
    main=$(gh api "$root/git/ref/heads/main" --jq '.object.sha')
    [[ "$EVENT_DEPLOYMENT" == "$id" && "$EVENT_STATUS" == "$status_id" &&
      "$EVENT_REVISION" == "$revision" && "$revision" == "$main" ]] || exit 0
  fi
  printf 'deployment=%s\nstatus=%s\nsha=%s\nurl=%s\n' "$id" "$status_id" "$revision" "$url" >> "$GITHUB_OUTPUT"
  exit 0
fi

[[ "$1" == report ]]
# GitHub retains outputs from skipped jobs in a partial rerun.
[[ "$PROBE_ATTEMPT" == "$GITHUB_RUN_ATTEMPT" ]] || exit 0
case "$JOB/$PROBE" in
  success/success|failure/failure) ;;
  *) exit 0 ;;
esac
: "${DEPLOYMENT_ID:?}" "${STATUS_ID:?}" "${REVISION:?}" "${DEPLOYMENT_URL:?}"
target="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT"
identity=$(jq -cn --argjson deployment "$DEPLOYMENT_ID" --argjson status "$STATUS_ID" \
  --arg origin "$origin" --arg url "$DEPLOYMENT_URL" \
  '{deployment: $deployment, status: $status, origin: $origin, url: $url}')
summary="$PROBE for $origin at $REVISION ($DEPLOYMENT_ID/$STATUS_ID, $DEPLOYMENT_URL)"
active=$(active_release)
if [[ "$active" != "$DEPLOYMENT_ID $STATUS_ID $REVISION $DEPLOYMENT_URL" ]]; then
  echo "Skipped. The production deployment changed during the probe." >> "$GITHUB_STEP_SUMMARY"
  exit 0
fi

# One completed check per observed attempt. GitHub rotates old checks of the same name.
gh api --method POST "$root/check-runs" \
  -f name="Photo Journal production probe" -f head_sha="$REVISION" -f status=completed \
  -f conclusion="$PROBE" -f details_url="$target" -f external_id="$identity" \
  -f started_at="$PROBE_STARTED" -f completed_at="$PROBE_COMPLETED" \
  -f 'output[title]=Photo Journal production probe' -f "output[summary]=$summary" >/dev/null
echo "$summary" >> "$GITHUB_STEP_SUMMARY"
