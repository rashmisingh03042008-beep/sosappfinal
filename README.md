# Kavach — Women Safety SOS PWA (SW-18)

**Help must be one tap away, and it must still work when the user can't act.**

Kavach is a calm, mobile-first Progressive Web App backed by an AWS Serverless architecture (SAM, API Gateway HTTP API, Lambda Node.js 20, DynamoDB Single-Table, Cognito, SNS, EventBridge Scheduler, S3 with SSE-KMS, and Amazon Location Service). It also includes a zero-credential local mock mode (`MOCK_MODE=true`) for offline/hackathon demos.

---

## Architecture

```mermaid
flowchart LR
    User["Kavach PWA (React + Vite + Leaflet + SW)"]
    Contact["Trusted Contact Browser (/track/:token)"]

    subgraph AWS["AWS Serverless Backend (SAM)"]
        APIGW["API Gateway HTTP API + Cognito JWT Authorizer"]
        Cognito["Amazon Cognito User Pool"]
        Lambdas["Node.js 20 Lambda Functions"]
        DDB["DynamoDB Single-Table (TTL 12h / 30d)"]
        Scheduler["EventBridge Scheduler (Safe Walk Timer)"]
        ExpiryLambda["SafeWalkExpiry Lambda"]
        SNS["Amazon SNS (Transactional SMS)"]
        S3["S3 Audio Evidence Bucket (SSE-KMS)"]
        Location["Amazon Location Service (Place Index)"]
    end

    User -->|"Cognito Auth"| Cognito
    User -->|"Authenticated HTTPS + JWT"| APIGW
    Contact -->|"Public GET /track/:token"| APIGW
    APIGW --> Lambdas
    Lambdas --> DDB
    Lambdas -->|"Create/Update/Delete at()"| Scheduler
    Scheduler -->|"Fires if user hasn't marked safe"| ExpiryLambda
    ExpiryLambda --> DDB
    ExpiryLambda --> SNS
    Lambdas --> SNS
    Lambdas -->|"Presigned PUT/GET (KMS)"| S3
    Lambdas --> Location
```

---

## DynamoDB Single-Table Design (`kavach-<env>`)

| Entity | PK | SK | GSI1 | GSI2 | TTL (`expiresAt`) |
| --- | --- | --- | --- | --- | --- |
| User Profile | `USER#<userId>` | `PROFILE` | — | — | None |
| Trusted Contact | `USER#<userId>` | `CONTACT#<contactId>` | — | — | None |
| Active/Past Session | `SESSION#<sessionId>` | `META` | `GSI1PK=TOKEN#<token>`, `GSI1SK=SESSION` | `GSI2PK=USER#<userId>`, `GSI2SK=SESSION#<createdAt>` | 12 hours |
| Live Location Trail | `SESSION#<sessionId>` | `LOC#<timestamp>` | — | — | 12 hours |
| Audio Evidence Meta | `SESSION#<sessionId>` | `EVIDENCE#<chunk>#<id>` | — | — | 12 hours |
| SMS Dispatch Log | `SESSION#<sessionId>` | `SMS#<timestamp>#<id>` | — | — | 12 hours |
| SOS Idempotency Key | `IDEMPOTENCY#<userId>#<clientRequestId>` | `META` | — | — | 12 hours |
| Rate Limit Counter | `RATELIMIT#<userId>#<action>` | `WINDOW#<bucket>` | — | — | Window + 60s |
| Community Report | `GEO#<geohash5>` | `REPORT#<createdAt>#<reportId>` | — | `GSI2PK=USER#<userId>`, `GSI2SK=REPORT#<createdAt>` | 30 days |

---

## Repository Layout

- `/web` — React 18 + Vite + TypeScript + Tailwind CSS PWA (Service Worker, `manifest.json` shortcuts, Leaflet + OpenStreetMap, IndexedDB offline SOS queue)
- `/api` — TypeScript AWS Lambda handlers + local HTTP server adapter (`localServer.ts`), unit/integration tests (`vitest`), and demo seed script
- `/infra` — AWS SAM `template.yaml` with least-privilege IAM per function, Cognito authorizer, KMS-encrypted S3, EventBridge Scheduler role, and Location Service Place Index

---

## Quick Start (Local Mock Mode — No AWS Credentials Needed)

### 1. Start the Backend API + Seed Demo Data
```bash
cd api
npm install
npm run seed
npm run dev
```
The local mock server runs at `http://localhost:4000` (with local EventBridge Safe Walk timer simulation, local SMS outbox at `GET /mock-sms-outbox`, and local audio upload storage).

### 2. Start the Frontend PWA
```bash
cd web
npm install
npm run dev
```
Open `http://localhost:5173`. Click **"Continue as Demo User (Ananya Sharma)"** on the sign-in screen.

### 3. Run Backend Tests
```bash
cd api
npm test
```

---

## Environment Variables

### Backend (`/api/.env`)
| Variable | Default (Mock) | Description |
| --- | --- | --- |
| `MOCK_MODE` | `true` | Set `false` in AWS Lambda to use DynamoDB, SNS, S3, Scheduler, Location |
| `PORT` | `4000` | Local mock HTTP server port |
| `PUBLIC_TRACKING_BASE_URL` | `http://localhost:5173` | Base URL embedded in SOS SMS links |
| `TABLE_NAME` | — | DynamoDB table name (set automatically by SAM) |
| `EVIDENCE_BUCKET` | — | S3 bucket for encrypted audio evidence |
| `EVIDENCE_KMS_KEY_ID` | — | KMS key ARN/ID for SSE-KMS |
| `PLACE_INDEX_NAME` | `kavach-places-index` | Amazon Location Service Place Index |

### Frontend (`/web/.env`)
| Variable | Default (Mock) | Description |
| --- | --- | --- |
| `VITE_MOCK_MODE` | `true` | Set `false` to authenticate with Amazon Cognito |
| `VITE_API_URL` | `http://localhost:4000` | API Gateway HTTP API endpoint or local server URL |
| `VITE_AWS_REGION` | `ap-south-1` | AWS region |
| `VITE_COGNITO_USER_POOL_ID` | — | Cognito User Pool ID (SAM output) |
| `VITE_COGNITO_CLIENT_ID` | — | Cognito App Client ID (SAM output) |

---

## Deploying to AWS (SAM)

```bash
cd api && npm install && npm run typecheck
cd ../infra
sam build
sam deploy --guided \
  --parameter-overrides Environment=dev CorsAllowOrigin=https://your-pwa-domain.com PublicTrackingBaseUrl=https://your-pwa-domain.com
```
Copy the SAM stack outputs (`ApiEndpoint`, `UserPoolId`, `UserPoolClientId`) into `web/.env` with `VITE_MOCK_MODE=false`, then build and host `/web/dist` (e.g., S3 + CloudFront or Amplify Hosting).

---

## Known Limitations (Honest Technical Boundaries)

1. **Foreground-only Shake Detection:** Web browsers only deliver `DeviceMotionEvent` while the PWA is open in the foreground (`visibilityState === 'visible'`). For locked-screen emergencies, Kavach provides a home-screen PWA shortcut (`/?action=sos`) and always-visible `112 / 1091 / 181` quick-dial links, plus server-side Safe Walk auto-triggering.
2. **Client-Side SMS / WhatsApp Fallbacks:** Web apps cannot silently send carrier SMS without user interaction; when offline or API-unreachable, Kavach queues the SOS in IndexedDB for Background Sync retry and immediately opens pre-filled `sms:` / `wa.me` links for one-tap send.
3. **Browser Battery API:** `navigator.getBattery()` is supported on Chromium browsers (Android/Desktop) and omitted on Safari/iOS; where unavailable, Kavach uses the standard 5-second live update interval.
4. **Amazon SNS Sandbox:** In new AWS accounts, SNS SMS requires exiting the SMS sandbox or verifying destination `+919905556703 numbers in the AWS console.


