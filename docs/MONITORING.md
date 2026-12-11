# Monitoring and alerts

Backend JSON request logs use CloudWatch Embedded Metric Format. Every completed request emits `Requests`, `Errors` (HTTP 5xx), and `Latency` in milliseconds under `CloudStack/API`, dimension `Service=backend`. Request paths and status are logged; database credentials and raw SQL errors are not.

React forwards window errors to `/api/telemetry`; the API writes these as `event=frontend_error` into the same application log group. Thus browser error logging does not require AWS credentials in the frontend. CloudWatch agent collects host memory/disk metrics and cloud-init logs; Docker's `awslogs` driver forwards stdout/stderr.

| Alarm | Threshold | Evaluation |
|---|---|---|
| API latency | Mean > 1000 ms | Two one-minute periods |
| API error rate | 5xx / requests × 100 > 5% | Two one-minute periods |
| EC2 CPU | > 80% | Two one-minute periods |
| EC2 status checks | Failed > 0 | Two one-minute periods |
| Host memory | Used > 85% | Two one-minute periods |
| Root filesystem | Used > 80% | Two one-minute periods |
| RDS connections | > 70 (max_connections=100) | Two one-minute periods |
| RDS CPU | > 80% | Two one-minute periods |
| Deployment failure | Failures > 0 | One one-minute period |

All alarms publish state transitions to the app SNS topic. Missing data is treated as non-breaching for this intermittent lab; absence of application traffic is not an availability check. EC2 status checks and deployment readiness provide complementary health evidence; add a public synthetic availability canary for production.

An optional email subscription requires the recipient's AWS confirmation link. Verify its SubscriptionArn is not `PendingConfirmation` before claiming email delivery. Without a confirmed subscriber, alarm actions and SNS publishing still work but no email destination receives messages.

The Pulumi dashboard displays throughput/errors, latency, CPU/memory, database connections/CPU, and recent application/browser logs. RDS exports PostgreSQL and upgrade logs, logs slow queries and connections, and enables Performance Insights with seven-day retention.

## Controlled alarm demonstration

The completed deployment's confirmed SNS subscription delivered both the ALARM test and recovery emails. Failure notification steps run after AWS authentication succeeds; failures before AWS authentication are visible as failed GitHub Actions runs and must use GitHub's own notification settings.

For an isolated lab demonstration, write one `CloudStack/Deployments` metric with `MetricName=Failures,Value=1,Unit=Count`, wait for the deployment-failure alarm to enter ALARM, and verify SNS/CloudWatch history. This is a **synthetic alarm test**, not a claim that a real deployment failed. Do not change production CPU/error thresholds just to get a screenshot.

To test backend rollback, deploy the same image with a known-invalid database configuration only in a separate test environment; readiness must fail before replacing the active release. A candidate startup or readiness failure preserves the existing service. Verify the hosted version remains unchanged afterward.
