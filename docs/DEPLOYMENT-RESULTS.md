# Deployment results

Verified on **December 11, 2026**, in AWS **us-east-2**.

| Deliverable | Verified location |
|---|---|
| Hosted application | https://d2qp354jhyzefw.cloudfront.net |
| Local Docker application | http://localhost:3300 |
| Public repository | https://github.com/madoxhankins-lang/automating-full-stack-cloud-cicd |
| Successful full deployment | https://github.com/madoxhankins-lang/automating-full-stack-cloud-cicd/actions/runs/48831020045 |
| Subsequent successful push deployment | https://github.com/madoxhankins-lang/automating-full-stack-cloud-cicd/actions/runs/48832249203 |
| Final verified pipeline (current pinned Actions) | https://github.com/madoxhankins-lang/automating-full-stack-cloud-cicd/actions/runs/48835008068 |
| CloudWatch dashboard (requires AWS sign-in) | https://us-east-2.console.aws.amazon.com/cloudwatch/home?region=us-east-2#dashboards:name=cloud-stack-dev |
| Source archive | See the repository's [Releases](https://github.com/madoxhankins-lang/automating-full-stack-cloud-cicd/releases) |

The backend instance is `i-06f567eda0ea1e01a`, with application ingress restricted to CloudFront. The frontend bucket is `frontend-911caba`, and the RDS identifier is `cloud-stack-dev`. Use the HTTPS CloudFront URL for both the app and `/api/*`; direct Internet requests to EC2 port 8080 are intentionally blocked.

## Completed checks

- Eight frontend/backend tests passed; frontend, backend and Pulumi TypeScript compiled.
- Both multi-stage production Dockerfiles built locally and in Actions; the complete local Compose stack passed health checks and queried PostgreSQL.
- `npm audit` reported zero vulnerabilities after the test dependency update.
- Hosted `/api/health`, `/api/message`, `/api/ready` and `/api/data` returned HTTP 200; three actual RDS records were returned.
- Database proof returned `database_user=cloudapp`, `tls=true`, `can_select=true`, `can_insert=false`, and `can_delete=false`.
- AWS verification passed: private encrypted RDS; backend-only PostgreSQL ingress; isolated database route table; S3 public-access blocking; IMDSv2; EC2 instance profile; runtime denied access to the admin credential parameter; and nine alarm configurations.
- Live negative checks confirmed HTTP 403 for direct S3 object access, a timeout for a direct Internet request to EC2 port 8080, and HTTP 403 for a loopback API data request without the origin token. The allowed CloudFront path passed the full hosted smoke test.
- A deliberately broken candidate image failed readiness. The previous healthy release remained available with the exact same version before and after. See `evidence/rollback-test.json` and its log.
- CloudWatch API latency/throughput, host memory/disk and database metrics were observed. Application request logs reached CloudWatch.
- A **synthetic** deployment-failure metric caused an ALARM transition at 17:00:30 UTC. SNS successfully delivered the email. The alarm recovered to OK at 17:06:30 UTC and sent a recovery notification. This synthetic metric is separate from the OIDC configuration failure encountered during setup.
- GitHub's immutable OIDC subject was verified from the repository API and CloudTrail; Pulumi updated the exact repository/main trust condition. No long-lived AWS access keys are used by Actions.

Pulumi created 56 base resources and one confirmed SNS email subscription. Initial creation and the IAM trust update are preserved in `evidence/pulumi-apply.txt` and `evidence/pulumi-oidc-update.txt`.

## Browser screenshots

These are genuine captures of the local application, hosted application and AWS/GitHub pages. The long dashboard captures include all database rows.

| Evidence | Capture |
|---|---|
| Local Docker app | [Full local dashboard](../evidence/local-dashboard-full.jpg) |
| Hosted app | [Full hosted dashboard](../evidence/hosted-dashboard-full.jpg) |
| Hosted database records | [RDS records displayed by React](../evidence/hosted-database-records.jpg) |
| EC2 backend | [Instance console](../evidence/ec2-backend.jpg) |
| S3 frontend | [Frontend bucket](../evidence/s3-frontend-assets.jpg) |
| RDS isolation | [Public access disabled](../evidence/rds-private.jpg) |
| CI/CD | [Successful workflow](../evidence/pipeline-success.jpg) |
| API metrics | [CloudWatch throughput and latency](../evidence/cloudwatch-api-metrics.jpg) |
| Host, database and logs | [CloudWatch dashboard](../evidence/cloudwatch-dashboard.jpg) |
| Alerts | [Alarm history](../evidence/alarm-history.jpg) |
| IAM | [Repository-scoped OIDC trust](../evidence/github-oidc-trust.jpg) |

Public evidence redacts the operator SSH IPv4 address and omits credentials. The public sample dataset contains architecture descriptions only.
