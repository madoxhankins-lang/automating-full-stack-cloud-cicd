# Required video walkthrough

Record a browser/desktop walkthrough with narration. Use the actual live URLs and successful Actions run from DEPLOYMENT-RESULTS.md. Do not label local data as hosted RDS, or describe screenshots as a recording of a running pipeline.

1. **Introduction (20 sec):** “This project deploys a React frontend, a Dockerized Express API on EC2, and PostgreSQL on private RDS. Pulumi provisions AWS, and GitHub Actions tests and deploys application releases.”
2. **Working application (45 sec):** Show the local browser URL and three records. Switch to the hosted HTTPS CloudFront URL; refresh, show live API/database status, release version and database rows. Open `/api/ready` and `/api/data`.
3. **IaC (45 sec):** Open `infra/index.ts`, the successful Pulumi output evidence, and the AWS VPC/RDS consoles. Show the two private DB subnets, non-public RDS instance and encrypted storage.
4. **Security (45 sec):** Show RDS security-group ingress from the backend SG only, API ingress from the CloudFront prefix list, the EC2 instance profile, and GitHub OIDC trust scoped to this repo/main. Never display decrypted SSM parameters or SSH secrets.
5. **CI/CD (60 sec):** Open the actual Actions run. Show tests and real PostgreSQL service integration, Docker image build/push, migration, SSH deployment, frontend sync/CDN invalidation and hosted smoke checks. Open the rollback scripts and explain candidate readiness and preservation of the previous release.
6. **Monitoring (45 sec):** Refresh the app to generate requests. Open the CloudWatch dashboard and application logs. Show response time/throughput and RDS metrics. Show alarms and the controlled alarm test history, explicitly identifying synthetic test data.
7. **Conclusion (15 sec):** Show the public GitHub URL and explain that code, IaC, workflow files, documentation and screenshots are available there.

Before submission, play the recording to verify readable browser URLs, clear narration, no secrets and that it covers every required rubric item. Upload it using the course's Video Submission Guidelines; set access so the instructor can view it. Paste the video link and a one-to-two-sentence description into Blackboard, and attach/link the public repository or project zip.

Suggested description: “This demonstration deploys a React/Express/PostgreSQL application to AWS using Pulumi and GitHub Actions, including a private RDS database, container health checks and rollback, scoped IAM roles, and CloudWatch monitoring. The public repository contains the application, IaC, workflows, documentation, and local/hosted browser screenshots.”
