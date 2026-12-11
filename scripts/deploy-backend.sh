#!/usr/bin/env bash
set -Eeuo pipefail
IMAGE=${1:?Supply an immutable image reference}
VERSION=${2:?Supply a release version}
cd /opt/cloud-stack
source settings.env
export AWS_DEFAULT_REGION="$AWS_REGION"
test -f bootstrap-complete
exec 9>/opt/cloud-stack/deploy.lock
flock -n 9 || { echo 'Another deployment is running'; exit 1; }
ORIGIN_TOKEN=$(aws ssm get-parameter --name "$ORIGIN_PARAMETER" --with-decryption --query Parameter.Value --output text)
FRONTEND_ORIGIN=${3:?Supply the frontend HTTPS origin}
umask 077
printf 'AWS_REGION=%s\nDB_PARAMETER=%s\nORIGIN_TOKEN=%s\nAPP_VERSION=%s\nFRONTEND_ORIGIN=%s\n' "$AWS_REGION" "$DB_PARAMETER" "$ORIGIN_TOKEN" "$VERSION" "$FRONTEND_ORIGIN" > runtime.env
REGISTRY=${IMAGE%%/*}
aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"
docker pull "$IMAGE"
run_container() {
 docker run -d --name "$1" --restart unless-stopped --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m --cap-drop ALL --security-opt no-new-privileges --memory 384m --cpus 0.8 --env-file runtime.env --log-driver awslogs --log-opt awslogs-region="$AWS_REGION" --log-opt awslogs-group="$LOG_GROUP" --log-opt awslogs-stream="$VERSION-$1" -p "$2:8080" "$IMAGE"
}
ready() {
 for attempt in $(seq 1 30); do
  if curl --fail --silent --max-time 5 -H "X-Origin-Token: $ORIGIN_TOKEN" "http://127.0.0.1:$1/api/ready" >/dev/null; then return 0; fi
  sleep 2
 done
 return 1
}
docker rm -f backend-candidate >/dev/null 2>&1 || true
run_container backend-candidate 127.0.0.1:8081
if ! ready 8081; then docker rm -f backend-candidate; echo 'Candidate failed database readiness; existing service preserved'; exit 1; fi
docker rm -f backend-candidate
docker rm -f backend-previous >/dev/null 2>&1 || true
HAD_PREVIOUS=false
if docker inspect backend >/dev/null 2>&1; then docker stop backend; docker rename backend backend-previous; HAD_PREVIOUS=true; fi
rollback() {
 docker rm -f backend >/dev/null 2>&1 || true
 if "$HAD_PREVIOUS"; then docker rename backend-previous backend; docker start backend; fi
 echo 'Deployment failed; previous backend restored where available'
}
trap rollback ERR
run_container backend 0.0.0.0:8080
ready 8080
trap - ERR
echo "Backend release $VERSION passed database readiness"
