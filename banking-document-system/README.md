# Banking Document Verification System
### Enterprise-grade microservices architecture

A realistic banking document verification platform built to demonstrate modern cloud-native architecture using Node.js microservices, RabbitMQ, PostgreSQL, Docker, Kubernetes, and GitLab CI/CD.

---

## Architecture Overview

```
Angular Frontend (port 4200)
         |
         | HTTP
         v
   API Gateway (port 3000)
         |
    ┌────┴────┐
    |         |
    v         v
Upload       QR Service
Service      (port 6000)
(port 8080)
    |
    | RabbitMQ: document_upload_queue
    v
OCR Service (port 5000)
    |
    | RabbitMQ: document_ocr_queue
    v
Verification Service (port 7000)
    |              |
    |              |
    v              v
verified_queue  notification_queue
    |              |
    v              v
QR Service    Notification Service
(port 6000)   (port 7500)
    |
    v
PostgreSQL DB
```

---

## Services

| Service              | Port  | Role                                      |
|----------------------|-------|-------------------------------------------|
| API Gateway          | 3000  | Entry point, routes to microservices      |
| Upload Service       | 8080  | Accepts files, publishes to RabbitMQ      |
| OCR Service          | 5000  | Extracts text using Tesseract.js          |
| Verification Service | 7000  | Validates documents, detects fraud        |
| QR Code Service      | 6000  | Generates QR verification certificates   |
| Notification Service | 7500  | Notifies users of failures                |
| Angular Frontend     | 4200  | User interface                            |
| RabbitMQ             | 5672  | Message broker (UI: 15672)                |
| PostgreSQL           | 5432  | Persistent database                       |

---

## RabbitMQ Queue Flow

```
document_upload_queue  →  OCR Service
document_ocr_queue     →  Verification Service
verified_document_queue→  QR Service
notification_queue     →  Notification Service
```

---

## Database Schema

```sql
CREATE TABLE documents (
  id             VARCHAR(36)  PRIMARY KEY,  -- UUID
  user_id        VARCHAR(255) NOT NULL,
  document_type  VARCHAR(100) NOT NULL,     -- passport, id_card, utility_bill...
  document_path  TEXT         NOT NULL,
  original_name  TEXT,
  status         VARCHAR(50)  NOT NULL DEFAULT 'pending',  -- pending|verified|rejected
  verified_at    TIMESTAMP,
  qr_code_path   TEXT,
  failure_reason TEXT,
  created_at     TIMESTAMP    NOT NULL DEFAULT NOW()
);
```

---

## Quick Start — Docker Compose (Recommended)

```bash
# 1. Clone the repo
git clone https://gitlab.com/your-username/banking-document-system.git
cd banking-document-system

# 2. Start everything
docker-compose -f infrastructure/docker/docker-compose.yml up --build

# 3. Open in browser
#    Angular Frontend:      http://localhost:4200
#    API Gateway:           http://localhost:3000
#    RabbitMQ Dashboard:    http://localhost:15672  (guest / guest)
```

---

## Quick Start — Manual (without Docker)

### Prerequisites
- Node.js 18+
- PostgreSQL running locally
- RabbitMQ running locally (or via Docker)

### Start RabbitMQ via Docker
```bash
docker run -d --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:3-management
```

### Start each service (separate terminals)
```bash
# Terminal 1 — API Gateway
cd backend/api-gateway && npm install && node server.js

# Terminal 2 — Upload Service
cd backend/upload-service && npm install && node server.js

# Terminal 3 — OCR Service
cd backend/ocr-service && npm install && node server.js

# Terminal 4 — Verification Service
cd backend/verification-service && npm install && node server.js

# Terminal 5 — QR Service
cd backend/qr-service && npm install && node server.js

# Terminal 6 — Notification Service
cd backend/notification-service && npm install && node server.js

# Terminal 7 — Angular Frontend
cd frontend/angular-app
npm install
npm install -g @angular/cli
ng serve
```

---

## Kubernetes Deployment

```bash
# 1. Apply namespace first
kubectl apply -f infrastructure/kubernetes/namespace.yaml

# 2. Apply infrastructure (RabbitMQ + PostgreSQL)
kubectl apply -f infrastructure/kubernetes/rabbitmq.yaml
kubectl apply -f infrastructure/kubernetes/postgresql.yaml

# 3. Wait for infra to be ready
kubectl wait --for=condition=ready pod -l app=rabbitmq -n banking-docs --timeout=120s
kubectl wait --for=condition=ready pod -l app=postgres  -n banking-docs --timeout=120s

# 4. Apply API Gateway
kubectl apply -f infrastructure/kubernetes/api-gateway.yaml

# 5. Apply all microservices
kubectl apply -f infrastructure/kubernetes/microservices.yaml

# 6. Check status
kubectl get pods -n banking-docs
kubectl get services -n banking-docs
```

---

## GitLab CI/CD Setup

1. Push code to your GitLab repository
2. Set these CI/CD variables in **GitLab → Settings → CI/CD → Variables**:

| Variable           | Value                         |
|--------------------|-------------------------------|
| DOCKER_REGISTRY    | registry.gitlab.com           |
| REGISTRY_USER      | your GitLab username          |
| REGISTRY_PASSWORD  | your GitLab access token      |
| ARGOCD_SERVER      | argocd.yourdomain.com         |
| ARGOCD_TOKEN       | ArgoCD API token              |

3. The pipeline runs automatically on every push to `main`

### Pipeline Stages
```
build → test → docker-build → docker-push → deploy
```

---

## ArgoCD Setup

```bash
# 1. Install ArgoCD
kubectl create namespace argocd
kubectl apply -n argocd -f \
  https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml

# 2. Get initial admin password
kubectl -n argocd get secret argocd-initial-admin-secret \
  -o jsonpath="{.data.password}" | base64 -d

# 3. Access UI
kubectl port-forward svc/argocd-server -n argocd 8080:443

# 4. Apply ArgoCD application (edit repoURL first)
kubectl apply -f infrastructure/argocd/application.yaml
```

---

## Environment Variables

| Variable         | Default                                        | Used By              |
|------------------|------------------------------------------------|----------------------|
| PORT             | (per service)                                  | All services         |
| RABBITMQ_URL     | amqp://guest:guest@localhost:5672              | All services         |
| DATABASE_URL     | postgresql://bankuser:bankpass@localhost:5432/bankdocs | Upload, Verification, QR |
| UPLOAD_SERVICE_URL| http://localhost:8080                         | API Gateway          |
| QR_SERVICE_URL   | http://localhost:6000                          | API Gateway          |
| EMAIL_HOST       | (unset)                                        | Notification Service |
| EMAIL_USER       | (unset)                                        | Notification Service |
| EMAIL_PASS       | (unset)                                        | Notification Service |

---

## Folder Structure

```
banking-document-system/
├── backend/
│   ├── api-gateway/          # Port 3000 — entry point
│   ├── upload-service/       # Port 8080 — file upload + RabbitMQ producer
│   ├── ocr-service/          # Port 5000 — Tesseract OCR consumer
│   ├── verification-service/ # Port 7000 — fraud detection + routing
│   ├── qr-service/           # Port 6000 — QR code generation
│   └── notification-service/ # Port 7500 — failure notifications
├── frontend/
│   └── angular-app/          # Angular 17 standalone application
│       └── src/app/
│           ├── models/        # TypeScript interfaces
│           ├── services/      # HTTP services
│           └── upload/        # Upload component
├── infrastructure/
│   ├── docker/
│   │   └── docker-compose.yml
│   ├── kubernetes/
│   │   ├── namespace.yaml
│   │   ├── rabbitmq.yaml
│   │   ├── postgresql.yaml
│   │   ├── api-gateway.yaml
│   │   └── microservices.yaml
│   └── argocd/
│       └── application.yaml
└── ci-cd/
    └── .gitlab-ci.yml
```
