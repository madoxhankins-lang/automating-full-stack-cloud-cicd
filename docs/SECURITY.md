# Security implementation

## IAM and credentials

- The operator's provisioning identity creates resources. It is separate from CI/CD and EC2 runtime identities.
- GitHub OIDC trust matches `aud=sts.amazonaws.com` and the exact repository subject plus `:ref:refs/heads/main`. This repository uses GitHub's immutable account/repository IDs in the subject; the configured value was verified against CloudTrail and GitHub's OIDC customization API.
- CI can write only the app S3 bucket, push only the app ECR repository, invalidate only the app distribution, manage ingress only on the app API security group, read only the two migration parameters, publish only to the app SNS topic, and emit only `CloudStack/Deployments` metrics.
- EC2 instance profile can pull only the app ECR images, read only the application database parameter and origin-token parameter, write only the two application log groups, and publish only `CWAgent` metrics. It cannot read the admin database parameter.
- ECR authorization and CloudWatch PutMetricData require wildcard resource scope; the latter is namespace-constrained. These are intentional API-level exceptions.
- SSM SecureString uses AWS-managed KMS encryption. Pulumi tracks sensitive values as encrypted secrets in the private state. No credentials belong in source control, screenshots, or public stack exports.
- The migration uses an admin database account only transiently. The running application uses `cloudapp`, with CONNECT, schema USAGE and table SELECT privileges. Password changes are idempotent and passwords contain only generated alphanumeric characters.

For deterministic AWS SDK policy analysis of the application source, the IAM policy skill recommends:

```bash
uvx iam-policy-autopilot@latest generate-policies /absolute/path/to/backend/src/config.ts --account 214389102286 --region us-east-2
```

This is a review aid for the single SSM SDK call, not a substitute for infrastructure and deployment-role review. Runtime resource ARNs are set explicitly by Pulumi.

## Network isolation

The VPC is `10.42.0.0/16`. The EC2 instance occupies one public subnet. RDS occupies two private subnets in separate availability zones; their route table has no Internet Gateway or NAT default route. RDS is explicitly non-public, encrypted at rest, and accepts TCP 5432 only from the backend security group. RDS forces TLS and the Node client verifies the RDS CA and server hostname.

EC2 TCP 8080 accepts only the AWS-managed CloudFront origin-facing prefix list. A high-entropy custom origin header further restricts access to this distribution. SSH is limited to the operator `/32` plus a temporary Actions-runner `/32` removed after the job. No arbitrary Internet ingress is enabled on 8080 or 5432.

The frontend bucket blocks all public access. Its policy grants CloudFront signed origin access only for the specific distribution ARN and denies insecure transport. Static website configuration exists to satisfy the S3 hosting requirement, but the publicly used website is the HTTPS CloudFront URL; CloudFront reads the private S3 REST origin. AWS OAC does not support S3 website endpoints.

## Host and application

- IMDSv2 is required; hop limit 2 permits the container to obtain its instance role credentials.
- EBS encryption, non-root container users, capability dropping, no-new-privileges, read-only backend filesystem, temporary filesystem and container resource limits are enabled.
- Helmet response headers, bounded JSON requests, rate limiting, strict frontend CORS, fixed SQL statements and generic database error responses reduce exposure.
- GitHub pins the SSH host key. `StrictHostKeyChecking=no` is never used.
- The API has public read-only sample data; it has no end-user authentication. Do not store personal or confidential records in this demo.

## Practical limitations

Viewer traffic is HTTPS, and database traffic uses verified TLS. CloudFront-to-EC2 traffic uses HTTP on 8080, constrained by the CloudFront source prefix list and secret origin token. For sensitive production traffic, use a named TLS origin with an ACM-backed load balancer or another authenticated encrypted origin. A header token does not encrypt that hop.

Amazon Linux 2 is used to match the assignment's requested OS. Upgrade the host to a supported operating system before production reuse. The single EC2/single-AZ RDS design lacks high availability. Default CloudFront certificates have AWS-managed TLS policy limitations; a custom domain/certificate permits stricter viewer policies. Database backup retention is one day and final snapshots are disabled for lab teardown.

The CI role can administer ingress on the one backend security group; possession of the deployment role therefore permits changing those rules. Restrict repository write access, protect `main`, and add protected deployment environments for production use.

Primary references: [CloudFront OAC and S3 website limitation](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html), [RDS PostgreSQL TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html), [GitHub OIDC for AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws).
