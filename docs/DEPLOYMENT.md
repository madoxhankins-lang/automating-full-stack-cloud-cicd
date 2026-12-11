# Deployment guide

## Prerequisites

An AWS deployment identity with permission to create VPC/EC2, IAM roles and OIDC providers, RDS, ECR, S3, CloudFront, SSM, CloudWatch and SNS resources; Pulumi CLI; Node.js 24; Docker; GitHub CLI; and OpenSSH. Provisioning credentials stay on the operator workstation. GitHub receives an OIDC deployment role and an SSH private key through GitHub Secrets.

The browser project login can differ from a legacy AWS access-key user in the same account. Use the intended AWS profile consistently, including when running Pulumi.

## Provision AWS

```bash
export AWS_PROFILE=cloud-project
export AWS_REGION=us-east-2
export PULUMI_CONFIG_PASSPHRASE='<private passphrase>'
npm ci
ssh-keygen -t ed25519 -f /private/path/cloud-project
cd infra
pulumi login file:///private/path/pulumi-state
pulumi stack init dev
pulumi config set aws:region us-east-2
pulumi config set githubRepository OWNER/REPOSITORY
# Inspect this repository's real subject prefix; newer repositories include immutable IDs.
gh api repos/OWNER/REPOSITORY/actions/oidc/customization/sub
pulumi config set githubOidcSubject 'ACTUAL_SUB_CLAIM_PREFIX:ref:refs/heads/main'
pulumi config set adminCidr YOUR_PUBLIC_IPV4/32
pulumi config set sshPublicKey "$(cat /private/path/cloud-project.pub)"
# Optional: creates an email subscription; recipient must confirm the AWS message.
pulumi config set alertEmail your-address@example.com
pulumi preview --diff
pulumi up
pulumi stack output --json
```

If the account already has a GitHub OIDC provider, set `oidcProviderArn` to its ARN before `pulumi up`. Do not create a duplicate provider. The private Pulumi state and its passphrase must be backed up together, separately from the public repository. Generated database passwords and the origin token are Pulumi secrets.

AWS provisioning runs through Pulumi; application releases run through Actions. Keep infrastructure administration out of the runtime and app deployment roles. A separate operator runs `pulumi preview` and `pulumi up` when IaC changes.

## Configure GitHub

Set these **Secrets**:

| Secret | Value |
|---|---|
| `AWS_DEPLOY_ROLE_ARN` | Pulumi `deployRoleArn` |
| `SSH_PRIVATE_KEY` | Dedicated deployment key matching `sshPublicKey` |
| `SSH_KNOWN_HOSTS` | EC2 SSH host key verified using the authenticated EC2 console output or a trusted operator connection |

Set these repository **Variables** from Pulumi outputs:

| Variable | Output/value |
|---|---|
| `AWS_REGION` | `us-east-2` |
| `WEBSITE_URL` | `websiteUrl` |
| `BACKEND_IP` | `backendIp` |
| `BACKEND_SG` | `backendSecurityGroup` |
| `ECR_REPOSITORY` | `backendRepository` |
| `FRONTEND_BUCKET` | `frontendBucket` |
| `DISTRIBUTION_ID` | `distributionId` |
| `ADMIN_PARAMETER` | `adminParameterName` |
| `APP_PARAMETER` | `appParameterName` |
| `ALERT_TOPIC_ARN` | `alertTopicArn` |

No long-lived AWS access keys are needed in GitHub. GitHub's OIDC audience is `sts.amazonaws.com`; the subject is restricted to this repository's `main` branch. For this deployment the actual immutable subject is `repo:madoxhankins-lang@230790004/automating-full-stack-cloud-cicd@1492923936:ref:refs/heads/main`. Pull request builds do not deploy or receive SSH/AWS secrets.

## Delivery sequence

1. Push to `main` or run the workflow manually.
2. Build TypeScript and React, run tests, migrate a disposable service-container PostgreSQL database, smoke-test the real API, and build both production Dockerfiles.
3. Assume the scoped deployment role and push an immutable commit-SHA backend image to ECR.
4. Open SSH only for the current Actions runner IPv4 `/32`; use the pinned EC2 host key.
5. Fetch the admin and app parameters into mode-600 temporary files, run an idempotent migration, grant the app database user only `SELECT`, and remove the temporary migration environment file.
6. Start a candidate backend on loopback 8081. Require `/api/ready` to query PostgreSQL successfully before replacing the current container. Preserve the previous container for automatic rollback.
7. Upload a frontend release snapshot, deploy hashed assets and non-cached `index.html`, invalidate CloudFront, and verify the public website. Restore the previous frontend release if upload/invalidation verification fails.
8. Run hosted API/database smoke tests and revoke runner SSH ingress even when deployment fails. Send a failure metric and SNS notification on failure.

The initial release has no earlier version to restore. Database migrations must remain backward compatible; automatic rollback restores application releases, not destructive schema changes. Backend and frontend deployments are gated separately, not one distributed transaction.

## Cost and cleanup

Running EC2, EBS, RDS, public IPv4, CloudFront, logging, metrics and alerts can incur AWS charges. This demo uses one t3.micro instance, one db.t3.micro PostgreSQL instance and no NAT Gateway. Stop the lab when it is no longer needed. The S3 bucket has `forceDestroy:false`; archive desired screenshots/code and empty all object versions before an intentional `pulumi destroy`. RDS `skipFinalSnapshot:true` and deletion protection disabled make teardown possible; take a manual snapshot before deleting any valuable database.
