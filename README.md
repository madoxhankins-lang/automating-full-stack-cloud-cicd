# Automating a Full-Stack Cloud Application with CI/CD and IaC

A React/TypeScript frontend, containerized Express API, and PostgreSQL database deployed to AWS with Pulumi and GitHub Actions. Created from the supplied `frontend.md` and `backend.md` examples; retains `/api/message`, `/api/data`, and `/api/health` and adds real database readiness, origin protection, telemetry, and automated delivery.

**Author:** Madox Hankins. **Region:** us-east-2. See [live deployment](docs/DEPLOYMENT-RESULTS.md) for URLs, verification results, and screenshots.

```mermaid
flowchart LR
    U[Browser] -->|HTTPS| CF[CloudFront]
    CF -->|Signed requests| S3[Private S3 React assets]
    CF -->|/api/* + origin token| EC2[EC2 / Docker / Express :8080]
    EC2 -->|Verified PostgreSQL TLS :5432| RDS[(RDS in isolated subnets)]
    EC2 --> SSM[SSM SecureString]
    EC2 --> CW[CloudWatch Logs + EMF + agent]
    CW --> SNS[SNS alarms]
    GH[GitHub Actions] -->|OIDC| IAM[Scoped deploy role]
    IAM --> ECR[ECR immutable releases]
    GH -->|Pinned host key / SSH| EC2
    GH --> S3
```

## Quick local demonstration

Requires Docker Desktop running with Linux containers.

```bash
docker compose up --build -d
node scripts/smoke.mjs http://localhost:3300
```

Open **http://localhost:3300**. The frontend container listens on port **3000**, mapped to 3300 on the host to avoid collisions with existing projects. Backend listens on **8080**, mapped to localhost:8082. PostgreSQL is reachable only inside the Compose network. The local default password is disposable development data; cloud secrets are generated separately and never committed.

```bash
npm ci
npm test
npm run build
```

For native frontend development, run `npm run dev --workspace frontend` at port 3002 with the backend running on 8080. Use `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_NAME`, and `DB_PASSWORD` for a local database. `npm run migrate --workspace backend` creates and seeds the table.

## Repository map

| Path | Purpose |
|---|---|
| `frontend/` | React dashboard, live API requests, browser error forwarding, multi-stage Dockerfile |
| `backend/` | Express endpoints, pg connection pool, least-privilege database migration, API tests, Dockerfile |
| `infra/` | Pulumi TypeScript resources for AWS networking, compute, RDS, S3, CloudFront, IAM, ECR, SSM, monitoring |
| `.github/workflows/ci-cd.yml` | Build/test, real PostgreSQL integration, container builds, OIDC deployment and failure notifications |
| `scripts/` | Smoke checks, SSH deployment, health-gated rollback and frontend release restoration |
| `docs/` | Deployment, security, monitoring, demo script and verification results |
| `evidence/` | Genuine browser screenshots and sanitized test evidence |

## Documentation

- [Deployment guide](docs/DEPLOYMENT.md)
- [Security details](docs/SECURITY.md)
- [Monitoring and alerts](docs/MONITORING.md)
- [Optional video walkthrough script](docs/VIDEO-WALKTHROUGH.md) — no video was produced or submitted, as requested.

This is an assessed demonstration, using a single EC2 instance and a single-AZ RDS instance to control cost. Read the security limitations before reusing it for production.
