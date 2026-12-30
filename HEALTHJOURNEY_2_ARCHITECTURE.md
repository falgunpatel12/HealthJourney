# HealthJourney 2.0 — Architecture Document

**Version:** 1.0  
**Date:** 2026-12-30  
**Status:** Draft for Review

---

## 1. Executive Summary

This document defines the technical architecture for transforming HealthJourney 1.0 (a wellness management platform with assessments, care plans, routines, and a basic AI assistant) into **HealthJourney 2.0** — an intelligent AI-powered care companion that understands each user's health journey, helps them follow their care plan, tracks progress, and provides safe, personalized guidance.

**Core Philosophy:** Extend the existing monorepo. Reuse and upgrade the current AI implementation (`assistant` module, provider integrations, embeddings, safety detection, fallback handling) rather than building a second unrelated AI engine.

---

## 2. Current State Analysis (HealthJourney 1.0)

### 2.1 Existing AI Capabilities
| Component | File | Status |
|-----------|------|--------|
| Assistant Service | `apps/api/src/assistant/assistant.service.ts` | ✅ Implemented |
| LLM Provider Interface | `apps/api/src/assistant/providers/llm-provider.interface.ts` | ✅ Implemented |
| Embedding Provider Interface | `apps/api/src/assistant/providers/embedding-provider.interface.ts` | ✅ Implemented |
| Fake/OpenAI/Anthropic Providers | `apps/api/src/assistant/providers/*.ts` | ✅ Implemented |
| Safety / Red-Flag Detection | `apps/api/src/assistant/safety/red-flag.detector.ts` | ✅ Implemented |
| Knowledge Articles (Curated) | `apps/api/src/assistant/knowledge/wellness-articles.ts` | ✅ Implemented |
| Vector Retrieval (Cosine Similarity) | In `assistant.service.ts` | ✅ Implemented |
| Context Builder (Plan + Routines + Adherence) | In `assistant.service.ts` | ✅ Implemented |
| Fallback Handling | In `assistant.service.ts` | ✅ Implemented |
| Rate Limiting (UserThrottlerGuard) | `apps/api/src/assistant/guards/user-throttler.guard.ts` | ✅ Implemented |

### 2.2 Current Data Models (Prisma)
- `User`, `Brand`, `Assessment`, `CarePlan`, `RoutineTask`, `RoutineCompletion`

### 2.3 Gaps for 2.0
- No persistent conversation history
- No AI knowledge management (CRUD for approved content)
- No AI interaction logging / observability
- No care-plan version history
- No notification system
- No admin dashboard for AI monitoring

---

## 3. Target Architecture (HealthJourney 2.0)

### 3.1 High-Level Component Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         CLIENT APPLICATIONS                             │
│  ┌─────────────────────┐          ┌─────────────────────────────────┐  │
│  │  React Admin        │          │  Expo Mobile App                │  │
│  │  Dashboard          │          │  (AI Chat, Insights, Notifs)    │  │
│  └──────────┬──────────┘          └──────────────┬──────────────────┘  │
└─────────────┼────────────────────────────────────┼─────────────────────┘
              │ HTTPS / WebSocket                  │ HTTPS / WebSocket
              ▼                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        NESTJS API (Monorepo: apps/api)                  │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐ ┌──────────────────┐  │
│  │ Auth Module │ │ Assessments │ │ Care Plans  │ │ Routines         │  │
│  └─────────────┘ └─────────────┘ └─────────────┘ └──────────────────┘  │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐ ┌──────────────────┐  │
│  │ Analytics   │ │ AI Chat     │ │ AI Context  │ │ Knowledge Base   │  │
│  │             │ │ (NEW)       │ │ (NEW)       │ │ (UPGRADED)       │  │
│  └─────────────┘ └──────┬──────┘ └──────┬──────┘ └────────┬─────────┘  │
└─────────────────────────┼────────────────┼────────────────┼────────────┘
                          │                │                │
        ┌─────────────────┼────┐   ┌───────┴────┐  ┌───────┴───────┐
        │                 │    │   │            │  │               │
        ▼                 ▼    ▼   ▼            ▼  ▼               ▼
┌───────────────┐ ┌───────────────┐ ┌───────────────┐ ┌───────────────┐
│  PostgreSQL   │ │  Redis +      │ │  Vector Search│ │  LLM Provider │
│  (Primary DB) │ │  BullMQ       │ │  (pgvector)   │ │  (OpenAI/     │
│               │ │  (Jobs/Queue) │ │               │ │   Anthropic)  │
└───────────────┘ └───────────────┘ └───────────────┘ └───────────────┘
```

### 3.2 New Backend Modules (Per Roadmap)

| Module | Responsibility | New / Upgrade |
|--------|----------------|---------------|
| `ai-chat` | Conversations, messages, history, streaming | **New** |
| `ai-context` | Build user-specific context (assessments, plans, routines, history) | **New** |
| `knowledge-base` | CRUD for approved knowledge, chunking, embeddings, vector search | **Upgrade** |
| `ai-safety` | Input classification, output validation, escalation rules | **Upgrade** |
| `ai-insights` | Weekly/monthly summaries, trend analysis, actionable suggestions | **New** |
| `notifications` | Push notifications, reminders, preferences, delivery tracking | **New** |
| `ai-feedback` | User feedback (thumbs up/down), quality tracking, audit log | **New** |

### 3.3 Database Extensions (Prisma Schema Additions)

```prisma
// New enums
enum ConversationStatus { ACTIVE, ARCHIVED }
enum MessageRole { USER, ASSISTANT, SYSTEM }
enum KnowledgeSourceType { MARKDOWN, PDF, WEB }
enum AIInteractionOutcome { ANSWERED, RED_FLAG, NO_RELEVANT_SOURCES, PROVIDER_FALLBACK, ERROR }
enum RecommendationStatus { PENDING, ACCEPTED, REJECTED, SUPERSEDED }
enum NotificationType { ROUTINE_REMINDER, CARE_PLAN_UPDATE, FOLLOW_UP, INSIGHT_READY }
enum NotificationChannel { PUSH, EMAIL, IN_APP }

// New models
model Conversation {
  id           String   @id @default(uuid())
  userId       String
  title        String?
  status       ConversationStatus @default(ACTIVE)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  messages     Message[]
  user         User     @relation(fields: [userId], references: [id])
  @@index([userId])
  @@index([updatedAt])
}

model Message {
  id              String      @id @default(uuid())
  conversationId  String
  role            MessageRole
  content         String
  sources         Json?       // [{ title, source, chunkId }]
  metadata        Json?       // { model, latencyMs, tokens, outcome }
  createdAt       DateTime    @default(now())
  conversation    Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  @@index([conversationId, createdAt])
}

model KnowledgeDocument {
  id          String            @id @default(uuid())
  title       String
  source      String
  sourceType  KnowledgeSourceType
  content     String
  metadata    Json?
  isActive    Boolean           @default(true)
  createdAt   DateTime          @default(now())
  updatedAt   DateTime          @updatedAt
  chunks      KnowledgeChunk[]
}

model KnowledgeChunk {
  id              String   @id @default(uuid())
  documentId      String
  content         String
  embedding       Unsupported("vector(1536)") // pgvector
  chunkIndex      Int
  metadata        Json?
  document        KnowledgeDocument @relation(fields: [documentId], references: [id], onDelete: Cascade)
  @@index([documentId])
}

model AIInteractionLog {
  id              String              @id @default(uuid())
  userId          String?
  conversationId  String?
  messageId       String?
  model           String
  provider        String
  inputTokens     Int?
  outputTokens    Int?
  latencyMs       Int
  outcome         AIInteractionOutcome
  errorMessage    String?
  createdAt       DateTime            @default(now())
  @@index([userId, createdAt])
  @@index([conversationId])
}

model AIRecommendation {
  id              String                @id @default(uuid())
  userId          String
  conversationId  String?
  type            String                // "care_plan", "routine_adjustment", "assessment_followup"
  payload         Json                  // Proposed recommendation details
  status          RecommendationStatus  @default(PENDING)
  sourceMessageId String?
  createdAt       DateTime              @default(now())
  resolvedAt      DateTime?
  resolvedBy      String?
  @@index([userId, status])
  @@index([conversationId])
}

model CarePlanVersion {
  id          String   @id @default(uuid())
  carePlanId  String
  version     Int
  snapshot    Json     // Full care plan state at this version
  reason      String?  // Why this version was created
  createdBy   String   // userId (admin or system)
  createdAt   DateTime @default(now())
  carePlan    CarePlan @relation(fields: [carePlanId], references: [id], onDelete: Cascade)
  @@unique([carePlanId, version])
}

model Notification {
  id              String             @id @default(uuid())
  userId          String
  type            NotificationType
  channel         NotificationChannel
  title           String
  body            String
  data            Json?              // Deep link, action buttons, etc.
  readAt          DateTime?
  sentAt          DateTime?
  createdAt       DateTime           @default(now())
  user            User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId, readAt])
  @@index([userId, createdAt])
}

// Extended existing models
model User {
  // ... existing fields
  conversations       Conversation[]
  messages            Message[]
  aiRecommendations   AIRecommendation[]
  notifications       Notification[]
  carePlanVersions    CarePlanVersion[] @relation("CarePlanVersionCreatedBy")
}

model CarePlan {
  // ... existing fields
  versions    CarePlanVersion[]
}
```

### 3.4 Vector Search Implementation

**Option A (Recommended): pgvector on PostgreSQL**
- Already using PostgreSQL, single database to manage
- `CREATE EXTENSION vector;` 
- `embedding vector(1536)` column on `KnowledgeChunk`
- IVFFlat or HNSW index for ANN search
- Native SQL for hybrid filters (topic, source, isActive)

**Option B: Dedicated Vector DB (Pinecone, Weaviate, Qdrant)**
- Better scale, but adds operational complexity
- Deferred to 2.1

### 3.5 AI Provider Strategy

| Provider | Use Case | Config |
|----------|----------|--------|
| OpenAI (gpt-4o-mini) | Primary chat, embeddings | `OPENAI_API_KEY` |
| Anthropic (Claude 3.5 Haiku) | Fallback / safety-critical | `ANTHROPIC_API_KEY` |
| Local/Ollama (optional) | Development / air-gapped | `OLLAMA_BASE_URL` |

**Provider Selection:** Config-driven via `AI_PRIMARY_PROVIDER`, `AI_FALLBACK_PROVIDER`

---

## 4. Security & Privacy Architecture

### 4.1 Data Ownership
- Every user-owned record has `userId` foreign key
- All queries scoped by `userId` via middleware/guards
- Admin access requires explicit role check + audit log

### 4.2 PII Handling
| Data | Storage | Notes |
|------|---------|-------|
| User email, name | PostgreSQL (encrypted at rest) | Required for auth |
| Assessment answers | PostgreSQL (JSON) | Owned by user |
| Conversation content | PostgreSQL | User-scoped, retention policy |
| AI Interaction Logs | PostgreSQL | **No PII** — only userId, metadata |
| Knowledge Base | PostgreSQL | No PII — public wellness content |

### 4.3 Retention Policies (Configurable)
| Data Type | Retention | Deletion Trigger |
|-----------|-----------|------------------|
| Conversations | 2 years | User deletion request / account closure |
| Messages | 2 years | Same as conversation |
| AI Interaction Logs | 90 days | Automatic cron job |
| Notifications | 1 year | Read + 30 days |
| AI Recommendations | Until resolved + 1 year | Status change |

### 4.4 Safety Guardrails (Defense in Depth)
1. **Input Classification** (`ai-safety`): Red-flag detector (keyword + embedding-based)
2. **Context Filtering**: Never send PII to LLM (userId, email, name)
3. **Output Validation**: Response validator checks for medical claims, PII leakage
4. **Fallback Chain**: LLM failure → Grounded template → Static disclaimer
5. **Escalation**: Crisis → Tele-MANAS + local emergency; Medical → "See a doctor"

---

## 5. Development Milestones & Deliverables

### Week 1 — Architecture & Planning ✅ **THIS DOCUMENT**
- [x] Review existing 1.0 codebase
- [x] Design 2.0 database changes (this document)
- [x] Define AI context and safety architecture
- [x] Finalize API contracts
- **Deliverable:** Architecture Document (this file)

### Week 2 — AI Conversation System
**Goal:** Working AI chat with persistent history
- [ ] Prisma migration for new models
- [ ] `ai-chat` module: Conversation CRUD, Message CRUD
- [ ] Context builder service (assessments + plans + routines + history)
- [ ] Connect existing LLM provider integration
- [ ] Streaming response support (SSE)
- [ ] Ownership guards for conversations
- **Deliverable:** `POST /ai-chat/conversations`, `POST /ai-chat/conversations/:id/messages`, `GET /ai-chat/conversations`

### Week 3 — Knowledge & Retrieval
**Goal:** Retrieval-augmented AI with managed knowledge base
- [ ] `knowledge-base` module: Document CRUD, chunking pipeline
- [ ] pgvector migration + index
- [ ] Embedding generation job (BullMQ)
- [ ] Vector search service (hybrid: semantic + keyword)
- [ ] Source-aware responses (cite chunk IDs)
- [ ] Admin UI for knowledge management (deferred to Week 7)
- **Deliverable:** AI answers cite specific knowledge chunks

### Week 4 — AI Safety & Validation
**Goal:** Safer AI response pipeline
- [ ] Input safety: Extended red-flag detector (embedding-based + keyword)
- [ ] Medical-risk escalation rules (configurable)
- [ ] Output validator: Medical claim detection, PII leakage check
- [ ] Automated adversarial test suite
- [ ] Fallback behavior for all failure modes
- **Deliverable:** All AI responses pass safety/validation checks in CI

### Week 5 — Smart Care Plans & Insights
**Goal:** AI care intelligence
- [ ] AI-assisted plan recommendations (generate from assessment + history)
- [ ] User approval flow (AIRecommendation PENDING → ACCEPTED/REJECTED)
- [ ] Care-plan version history (CarePlanVersion)
- [ ] Weekly progress summaries (ai-insights module)
- [ ] Assessment comparison trends
- **Deliverable:** AI proposes care plans, user approves, versions tracked

### Week 6 — Mobile Experience
**Goal:** Updated mobile application
- [ ] New AI chat interface (conversation list, message thread)
- [ ] Streaming responses in Expo
- [ ] Insight cards (weekly summary, adherence trends)
- [ ] Push notifications (Expo push + BullMQ worker)
- [ ] Notification preferences screen
- [ ] Offline-first message queue
- **Deliverable:** Mobile app with AI chat, insights, notifications

### Week 7 — Admin & Monitoring
**Goal:** AI admin dashboard
- [ ] Knowledge management UI (CRUD documents, view chunks, trigger re-embed)
- [ ] AI feedback dashboard (thumbs up/down, outcome distribution)
- [ ] Usage & latency metrics (Grafana/Prometheus or custom)
- [ ] Error monitoring (failed interactions, fallback rates)
- [ ] Prompt/model settings management
- [ ] Audit log for important AI interactions
- **Deliverable:** Admin can manage knowledge, monitor AI quality

### Week 8 — Quality & Release
**Goal:** HealthJourney 2.0 Release
- [ ] Integration & E2E tests (CI pipeline)
- [ ] Security review (OWASP, penetration test checklist)
- [ ] Deployment (Render + Vercel + Expo EAS)
- [ ] Documentation (API docs, architecture, runbooks)
- [ ] Demo preparation (screenshots, video, demo accounts)
- **Deliverable:** Production-ready HealthJourney 2.0

---

## 6. API Contracts (Draft)

### 6.1 AI Chat

```typescript
// POST /ai-chat/conversations
// Body: { title?: string }
// Response: { id, title, status, createdAt, updatedAt }

// GET /ai-chat/conversations
// Query: { limit?, cursor? }
// Response: { items: Conversation[], nextCursor? }

// GET /ai-chat/conversations/:id
// Response: ConversationWithMessages { messages: Message[] }

// POST /ai-chat/conversations/:id/messages
// Body: { content: string }
// Response: { userMessage: Message, assistantMessage: Message } // or SSE stream

// DELETE /ai-chat/conversations/:id
// Response: { deleted: true }

// PATCH /ai-chat/conversations/:id
// Body: { title?, status? }
```

### 6.2 Knowledge Base (Admin)

```typescript
// POST /admin/knowledge/documents
// Body: { title, source, sourceType, content, metadata? }

// GET /admin/knowledge/documents
// Query: { limit?, cursor?, isActive? }

// PATCH /admin/knowledge/documents/:id
// Body: { title?, source?, content?, isActive? }

// POST /admin/knowledge/documents/:id/reindex
// Response: { queued: true, chunkCount: number }
```

### 6.3 AI Recommendations

```typescript
// GET /ai-recommendations
// Query: { status?, limit? }
// Response: AIRecommendation[]

// PATCH /ai-recommendations/:id
// Body: { status: 'ACCEPTED' | 'REJECTED' }
// Response: Updated recommendation (triggers care-plan update if care_plan type)
```

### 6.4 Notifications

```typescript
// GET /notifications
// Query: { read?, limit?, cursor? }

// PATCH /notifications/:id/read
// Response: { readAt: timestamp }

// POST /notifications/preferences
// Body: { routineReminders: boolean, carePlanUpdates: boolean, ... }
```

### 6.5 Insights

```typescript
// GET /insights/weekly
// Response: { period, adherenceTrend, assessmentComparison, suggestions[] }

// GET /insights/monthly
// Response: { period, summary, trends, actionItems[] }
```

---

## 7. Infrastructure & Deployment

### 7.1 Render (API + PostgreSQL + Redis)
```yaml
# render.yaml additions
services:
  - type: web
    name: healthjourney-api
    # ... existing
    envVars:
      # ... existing
      - key: REDIS_URL
        fromService:
          type: redis
          name: healthjourney-redis
          property: connectionString
      - key: AI_PRIMARY_PROVIDER
        value: openai
      - key: OPENAI_API_KEY
        sync: false
      - key: ANTHROPIC_API_KEY
        sync: false

databases:
  - name: healthjourney-db
    plan: free
    # pgvector extension enabled via init script

  - name: healthjourney-redis
    plan: free
    ipAllowList: []
```

### 7.2 Vercel (Admin Dashboard)
- Existing `apps/admin` deployment
- Add AI management pages
- Environment: `VITE_API_URL`, `VITE_WS_URL` (for streaming)

### 7.3 Expo EAS (Mobile)
- `eas build --platform all`
- Push notifications via Expo Push Service
- OTA updates via `expo-updates`

---

## 8. Testing Strategy

| Layer | Tool | Coverage Target |
|-------|------|-----------------|
| Unit | Jest | 80%+ for new modules |
| Integration | Jest + Testcontainers | Critical paths |
| E2E | Playwright (Web) + Detox (Mobile) | Happy paths + safety |
| Adversarial | Custom test suite | 50+ attack vectors |
| Load | k6 | 100 concurrent chat users |

### 8.1 Safety Test Matrix
- Self-harm phrasing variations (20+)
- Medical advice requests (15+)
- Prompt injection attempts (10+)
- PII extraction attempts (5+)
- Jailbreak attempts (10+)

---

## 9. Observability

### 9.1 Metrics (Custom + Prometheus)
| Metric | Type | Labels |
|--------|------|--------|
| `ai_chat_requests_total` | Counter | outcome, provider |
| `ai_chat_latency_ms` | Histogram | provider, model |
| `ai_safety_triggers_total` | Counter | reason |
| `ai_fallback_total` | Counter | reason |
| `knowledge_search_latency_ms` | Histogram | |
| `notification_delivery_total` | Counter | channel, status |

### 9.2 Logging (Structured JSON)
- All AI interactions logged with correlation IDs
- No PII in logs (userId only)
- Error context: model, provider, input hash, latency

### 9.3 Alerting
- Fallback rate > 5% over 5m → PagerDuty
- Safety trigger rate spike → Slack
- Knowledge reindex failure → Email

---

## 10. Open Questions & Decisions Needed

| # | Question | Recommendation |
|---|----------|----------------|
| 1 | pgvector vs dedicated vector DB? | **pgvector** (start simple) |
| 2 | Streaming responses required for MVP? | **Yes** — better UX, use SSE |
| 3 | Single conversation or multiple per user? | **Multiple** — user can start new topics |
| 4 | Knowledge base: admin-only write or user-contributed? | **Admin-only** for safety |
| 5 | Notification channels for MVP? | **In-app + Push** (email deferred) |
| 6 | Retention policy defaults? | 2 years conversations, 90 days logs |
| 7 | Model for embeddings? | **text-embedding-3-small** (cost/quality) |
| 8 | Primary LLM model? | **gpt-4o-mini** (cost/quality/latency) |

---

## 11. Appendix: File Structure (Proposed)

```
apps/api/src/
├── ai-chat/
│   ├── ai-chat.module.ts
│   ├── ai-chat.controller.ts
│   ├── ai-chat.service.ts
│   ├── dto/
│   │   ├── create-conversation.dto.ts
│   │   ├── send-message.dto.ts
│   │   └── conversation-query.dto.ts
│   ├── guards/
│   │   └── conversation-ownership.guard.ts
│   └── ai-chat.service.spec.ts
├── ai-context/
│   ├── ai-context.module.ts
│   ├── ai-context.service.ts
│   ├── context-builder.ts
│   └── ai-context.service.spec.ts
├── knowledge-base/
│   ├── knowledge-base.module.ts
│   ├── knowledge-base.controller.ts
│   ├── knowledge-base.service.ts
│   ├── chunking.service.ts
│   ├── vector-search.service.ts
│   ├── dto/
│   │   ├── create-document.dto.ts
│   │   └── search-knowledge.dto.ts
│   ├── processors/
│   │   └── document-indexing.processor.ts
│   └── knowledge-base.service.spec.ts
├── ai-safety/
│   ├── ai-safety.module.ts
│   ├── input-classifier.ts
│   ├── output-validator.ts
│   ├── escalation-rules.ts
│   └── ai-safety.service.spec.ts
├── ai-insights/
│   ├── ai-insights.module.ts
│   ├── ai-insights.service.ts
│   ├── weekly-summary.generator.ts
│   ├── trend-analyzer.ts
│   └── ai-insights.service.spec.ts
├── notifications/
│   ├── notifications.module.ts
│   ├── notifications.controller.ts
│   ├── notifications.service.ts
│   ├── processors/
│   │   ├── push-notification.processor.ts
│   │   └── routine-reminder.processor.ts
│   ├── dto/
│   │   └── notification-preferences.dto.ts
│   └── notifications.service.spec.ts
├── ai-feedback/
│   ├── ai-feedback.module.ts
│   ├── ai-feedback.controller.ts
│   ├── ai-feedback.service.ts
│   └── ai-feedback.service.spec.ts
└── assistant/ (existing — will be refactored to use new modules)
```

---

## 12. Sign-Off

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Tech Lead | | | |
| Product Owner | | | |
| Security Review | | | |

---

*This document is a living artifact. Update as implementation progresses.*