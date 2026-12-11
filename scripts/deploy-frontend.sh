#!/usr/bin/env bash
set -Eeuo pipefail
BUCKET=${1:?bucket}
DISTRIBUTION=${2:?distribution}
RELEASE=${3:?release}
PREVIOUS=$(aws s3 cp "s3://$BUCKET/_current.txt" - 2>/dev/null || true)
invalidate(){ aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION" --paths '/*' --query Invalidation.Id --output text; }
rollback(){
 if [[ -n "$PREVIOUS" ]]; then
  aws s3 sync "s3://$BUCKET/_releases/$PREVIOUS/" "s3://$BUCKET/" --delete --exclude '_releases/*' --exclude '_current.txt'
  invalidate
 fi
 echo 'Frontend upload failed; restored prior release where available'
}
trap rollback ERR
aws s3 sync frontend/dist/ "s3://$BUCKET/_releases/$RELEASE/" --cache-control 'public,max-age=31536000,immutable'
aws s3 sync frontend/dist/ "s3://$BUCKET/" --delete --exclude '_releases/*' --exclude '_current.txt' --exclude 'index.html' --cache-control 'public,max-age=31536000,immutable'
aws s3 cp frontend/dist/index.html "s3://$BUCKET/index.html" --cache-control 'no-cache,no-store,must-revalidate' --content-type text/html
INVALIDATION=$(invalidate)
aws cloudfront wait invalidation-completed --distribution-id "$DISTRIBUTION" --id "$INVALIDATION"
if [[ -n "${WEBSITE_URL:-}" ]]; then curl --fail --silent --retry 5 "$WEBSITE_URL/" >/dev/null; fi
printf '%s' "$RELEASE" | aws s3 cp - "s3://$BUCKET/_current.txt" --cache-control no-store
trap - ERR
echo "Frontend release $RELEASE published and CDN invalidated"
