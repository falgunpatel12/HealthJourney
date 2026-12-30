# HealthJourney 2.0 — Architecture

This document describes the implemented architecture of **HealthJourney 2.0 (Phase 1: AI Care Coach 2.0)** based directly on the source code in `apps/api`, `apps/admin`, `apps/mobile`, and `apps/api/prisma/schema.prisma`.

---

## 1. High-Level System Architecture

HealthJourney is a pnpm monorepo with three applications sharing a single modular-monolith NestJS backend and PostgreSQL database:

```mermaid
flowchart LR
  subgraph Clients["Client Applications"]
    Mobile["Expo React Native App\n(apps/mobile)\nToday, Assess, Coach, Progress"]
    Admin["React + Vite Admin Dashboard\n(apps/admin)\nMetrics, Customers, Plans, Brands, Knowledge Base"]
  end

  subgraph API["NestJS API (apps/api)"]
    Guards["ValidationPipe + JWT + RBAC + UserThrottlerGuard"]
    Core["Core Modules\nAuth, Users, Brands, Assessments,\nCarePlans, Routines, Analytics"]
    Coach["Assistant Module\nConversationsService, ConversationChatService,\nCareContextBuilder, Safety, Providers"]
  end

  subgraph Data["Persistence & External Providers"]
    DB["PostgreSQL 16 + Prisma ORM"]
    LLM["Anthropic Messages API\n(or FakeLlmProvider offline)"]
    Embed["Voyage / OpenAI Embeddings\n(or FakeEmbeddingProvider offline)"]
  end

  Mobile -->|"HTTPS JSON + Bearer JWT"| Guards
  Admin -->|"HTTPS JSON + Bearer JWT"| Guards
  Guards --> Core
  Guards --> Coach
  Core --> DB
  Coach --> DB
  Coach -->|"ASSISTANT_ENABLED=true"| LLM
  Coach -->|"ASSISTANT_ENABLED=true"| Embed
```

---

## 2. Backend Module Architecture

```mermaid
flowchart TD
  AppModule["AppModule\n(ConfigModule + ThrottlerModule)"] --> PrismaModule["PrismaModule (@Global)"]
  AppModule --> UsersModule
  AppModule --> AuthModule
  AppModule --> BrandsModule
  AppModule --> AssessmentsModule
  AppModule --> CarePlansModule
  AppModule --> RoutinesModule
  AppModule --> AnalyticsModule
  AppModule --> AssistantModule
  AppModule --> KnowledgeManagementModule

  AssessmentsModule -->|"explainAssessmentScore"| AssistantModule
  KnowledgeManagementModule -->|"KnowledgeIngestionService"| AssistantModule
  AssistantModule -->|"RoutinesService.findAll"| RoutinesModule
  AssistantModule -->|"AnalyticsService.getWeeklyAdherence"| AnalyticsModule

  subgraph AssistantInternal["AssistantModule Internals"]
    Controller["AssistantController\n(/assistant/ask, /assistant/conversations/*)"]
    ConvSvc["ConversationsService\n(CRUD, Pagination, 404 Isolation)"]
    ChatSvc["ConversationChatService\n(Multi-turn, Idempotency, Persistence)"]
    LegacySvc["AssistantService\n(Legacy /ask, Score Explanation, Articles)"]
    CtxBuilder["CareContextBuilder\n(Asia/Kolkata, Strict Selects)"]
    PromptBldr["care-prompt.builder.ts\n(XML Escaping, History Budgets)"]
    Safety["Safety Pipeline\n(detectRedFlag + validateAssistantOutput)"]
    Providers["LLM_PROVIDER & EMBEDDING_PROVIDER\n(Anthropic / Voyage / OpenAI / Fake)"]
    Knowledge["Knowledge Pipeline\n(Chunking, Ingestion, Hybrid Retrieval)"]

    Controller --> ConvSvc
    Controller --> ChatSvc
    Controller --> LegacySvc
    ChatSvc --> CtxBuilder
    ChatSvc --> PromptBldr
    ChatSvc --> Safety
    ChatSvc --> Providers
    ChatSvc --> LegacySvc
    Knowledge --> Providers
  end
```

### Phase 2 Knowledge Chunking, Ingestion & Hybrid Retrieval
- **Chunking (`ChunkingService`):** Deterministic, heading-aware character-based splitting (`CHUNKING_CONFIG`: target 500–800 chars, 100-char word-safe overlap, character-heuristic `tokenEstimate = ceil(chars / 4)`). Preserves section `heading` and removes empty/whitespace-only chunks.
- **Ingestion (`KnowledgeIngestionService`):**
  - Verifies `KnowledgeDocument` eligibility (`isActive === true` and `status === 'ACTIVE'`).
  - Compares document and per-chunk SHA-256 `contentHash` + `embeddingModel` + `embeddingDim === 512` to skip unchanged documents and reuse unchanged chunks.
  - Generates embeddings in bounded batches (`16–32` chunks, default `24`) via `EMBEDDING_PROVIDER` (`VoyageEmbeddingProvider`, `OpenAiEmbeddingProvider`, or `FakeEmbeddingProvider` offline), rejecting wrong dimensions, `NaN`, or `Infinity` before persistence.
  - Persists chunks and `vector(512)` embeddings atomically inside `prisma.$transaction` using parameterized `$executeRaw` upserts (`ON CONFLICT ("documentId", "chunkIndex") DO UPDATE`) and deletes obsolete trailing chunks only after all embeddings succeed, preserving prior valid indexes on provider failure.
- **Hybrid Retrieval & Ranking (`KnowledgeRetrievalService`):**
  - **Intent & Follow-Up Pre-processing:** Skips clear personal-record-only queries (e.g., `"Show my progress."`, `"What is my care plan?"`) without blocking general wellness questions containing `"my"` or `"I"`. Enriches short follow-up questions using at most 2 bounded recent turns (`MAX_FOLLOWUP_CONTEXT_CHARS = 280`), excluding personal-record turns.
  - **pgvector Candidate Pool:** Generates and validates a 512-dim finite query vector, then queries PostgreSQL via parameterized `$queryRaw` using cosine distance (`<=>`) and the HNSW index (`CANDIDATE_POOL_LIMIT = 24`), strictly filtering to `d."isActive" = true AND d."status" = 'ACTIVE' AND c."embedding" IS NOT NULL`.
  - **Hybrid Scoring Formula (`[0, 1]`):**
    - `semanticScore = clamp01(1 - cosineDistance)` (weight `0.65`)
    - `keywordScore` = stop-word-filtered token overlap against `heading + content` (weight `0.20`)
    - `titleTopicScore` = stop-word-filtered token overlap against `title + topic` (weight `0.15`)
    - `finalScore = 0.65 * semanticScore + 0.20 * keywordScore + 0.15 * titleTopicScore`
  - **Filtering, Diversity & Determinism:** Applies `DEFAULT_RELEVANCE_THRESHOLD = 0.22`, breaks ties deterministically (`finalScore DESC, semanticScore DESC, slug ASC, chunkIndex ASC`), deduplicates exact hashes and near-duplicates (`Jaccard >= 0.85`), and caps results at `MAX_CHUNKS_PER_DOCUMENT = 2` and `DEFAULT_RESULT_LIMIT = 4`.
- **Care Coach Retrieval & Citation Integration (`ConversationChatService`):**
  - Runs pre-LLM `detectRedFlag` first; for safe queries, loads recent history + `CareContextBuilder` in parallel, then invokes `KnowledgeRetrievalService.retrieve(content, { recentMessages: history })`.
  - Formats retrieved chunks inside XML-escaped `<reference_sources>` blocks (excluding internal DB IDs and retrieval scores from the LLM prompt), treating retrieved content as untrusted data.
  - Persists deduplicated structured citations (`{ documentId, chunkId, title, source, topic, excerpt }`) in `Message.sources` (`Json?`) for `COMPLETED` non-blocked replies, and clears `sources: []` on `RED_FLAG` or post-LLM safety blocks.

---

## 3. Database Relationships

Core entities are defined in `apps/api/prisma/schema.prisma`. Conversation and message persistence were added in `20261230132911_add_assistant_conversations`, and the `pgvector` knowledge-base foundation (`KnowledgeDocument`, `KnowledgeChunk` with `vector(512)` + HNSW cosine index) was added in `20261230183214_add_pgvector_knowledge_base`.

```mermaid
erDiagram
  User ||--o{ Assessment : submits
  User ||--o{ CarePlan : owns
  User ||--o{ RoutineCompletion : records
  User ||--o{ Conversation : owns
  Brand ||--o{ Assessment : categorizes
  Brand ||--o{ CarePlan : categorizes
  CarePlan ||--o{ RoutineTask : contains
  RoutineTask ||--o{ RoutineCompletion : tracks
  Conversation ||--o{ Message : contains

  User {
    uuid id PK
    string name
    string email UK
    string password
    UserRole role
  }

  Conversation {
    uuid id PK
    uuid userId FK
    string title
    datetime createdAt
    datetime updatedAt
  }

  Message {
    uuid id PK
    uuid conversationId FK
    MessageRole role
    string content
    MessageStatus status
    AssistantOutcome outcome
    json sources
    string disclaimer
    string provider
    string model
    int inputTokens
    int outputTokens
    int latencyMs
    string errorCode
    string clientMessageId
    datetime createdAt
  }
```

Key integrity constraints:
- `Conversation.userId` → `User.id` (`ON DELETE CASCADE`), indexed on `(userId, updatedAt)`.
- `Message.conversationId` → `Conversation.id` (`ON DELETE CASCADE`), indexed on `(conversationId, createdAt)`.
- `@@unique([conversationId, clientMessageId])` allows multiple `NULL` rows in PostgreSQL while enforcing per-conversation idempotency for non-null client keys.
- `RoutineCompletion` has `@@unique([routineTaskId, userId, completedDate])` for idempotent daily task completion.

---

## 4. Authentication & Authorization Flow

```mermaid
sequenceDiagram
  actor Client as Mobile / Admin Client
  participant Auth as AuthController / AuthService
  participant Guard as JwtAuthGuard + RolesGuard
  participant DB as PostgreSQL (User)

  Client->>Auth: POST /auth/login { email, password }
  Auth->>DB: findUnique({ where: { email } })
  DB-->>Auth: user { id, email, password (salt:hash), role }
  Auth->>Auth: scrypt(password, salt, 64) + timingSafeEqual
  Auth-->>Client: 201 { message, accessToken (JWT 1d) }

  Client->>Guard: Request + Authorization: Bearer <JWT>
  Guard->>Guard: JwtStrategy verifies signature & expiry
  Guard->>Guard: Injects req.user = { userId, email, role }
  alt Admin-only route
    Guard->>Guard: RolesGuard checks role === 'ADMIN'
  end
  Guard-->>Client: Route handler (never trusts body.userId)
```

---

## 5. AI Care Coach Request Flow

```mermaid
sequenceDiagram
  actor User as Mobile User
  participant API as AssistantController
  participant Chat as ConversationChatService
  participant DB as PostgreSQL
  participant Gate as detectRedFlag
  participant Ctx as CareContextBuilder
  participant LLM as LLM_PROVIDER
  participant Out as validateAssistantOutput

  User->>API: POST /assistant/conversations/:id/messages
  API->>Chat: sendMessage(id, req.user.userId, dto)
  Chat->>DB: findFirst({ id, userId })
  alt Missing or foreign-owned
    Chat-->>User: 404 Not Found
  end
  Chat->>DB: message.create (USER, clientMessageId)
  alt P2002 Unique Violation
    Chat->>DB: Lookup existing user + reply:<key>
    Chat-->>User: 201 Replay OR 409 Conflict
  end
  Chat->>Gate: detectRedFlag(content)
  alt Red Flag Triggered
    Chat->>DB: $transaction (safe title + RED_FLAG reply)
    Chat-->>User: 201 Safety Guidance
  else Safe Input
    par Parallel Context Load
      Chat->>DB: Load last 12 non-FAILED turns
      Chat->>Ctx: build(userId)
      Chat->>API: retrieveWellnessArticles(content)
    end
    Chat->>LLM: generateText(systemPrompt, messages[])
    alt Provider Error / Timeout / Empty
      Chat->>DB: $transaction (mark USER/ASSISTANT FAILED)
      Chat-->>User: 503 Service Unavailable
    else Provider Returned Text
      Chat->>Out: validateAssistantOutput(text)
      alt Output Blocked
        Chat->>DB: $transaction (status FALLBACK, outcome RED_FLAG)
        Chat-->>User: 201 Safe Fallback
      else Output Safe
        Chat->>DB: $transaction (status COMPLETED, outcome ANSWERED)
        Chat-->>User: 201 Contextual Reply
      end
    end
  end
```

---

## 6. Health Context Construction (`CareContextBuilder`)

```mermaid
flowchart TD
  Start["CareContextBuilder.build(userId, now)"] --> Check{"userId non-empty?"}
  Check -- No --> Err["Throw BadRequestException"]
  Check -- Yes --> Parallel["Promise.all (Asia/Kolkata date key)"]

  Parallel --> A["prisma.assessment.findFirst\n(strict select: omits answers/notes/user)"]
  Parallel --> P["prisma.carePlan.findFirst\n(ACTIVE, endDate null or >= now)"]
  Parallel --> R["RoutinesService.findAll(userId)\n(reuses recurrence & completions)"]
  Parallel --> W["AnalyticsService.getWeeklyAdherence(userId)\n(reuses 7-day adherence)"]

  A --> Sanitize["Sanitize control chars, drop unknown JSON keys,\nbound array/text lengths"]
  P --> Progress["Compute currentDay, daysRemaining, percentComplete"]
  R --> Routines["Map timeOfDay, recurrence, isCompleted (max 30)"]
  W --> Trend["Derive activeDays, yesterday, IMPROVING/STEADY/DECLINING/NO_DATA"]

  Sanitize --> Out["CareContext JSON\n{ assessment, carePlan, todayRoutines, weeklyProgress, generatedAt, timezone }"]
  Progress --> Out
  Routines --> Out
  Trend --> Out
```

---

## 7. Red-Flag Detection & Output Validation

Safety uses a two-stage deterministic defense-in-depth pipeline around the LLM:

```mermaid
flowchart LR
  Input["User Message"] --> Pre["Stage 1: detectRedFlag(input)\n1. self_harm (Tele-MANAS 14416 + 112)\n2. medical_emergency (112)\n3. severe_allergic_reaction (112)\n4. overdose_or_poisoning (112)\n5. infection_or_pain\n6. sudden_severe_hair_loss\n7. pregnancy_or_medication\n8. diagnosis_request\n9. prompt_injection"]
  Pre -- Triggered --> SafeStop["Immediate Safe Response\n(LLM & Context skipped)\nNeutral conversation title"]
  Pre -- Clear --> Prompt["Stage 2: Prompt Isolation\nXML-escaped untrusted blocks\n(&lt;user_context&gt;, &lt;reference_sources&gt;, &lt;user_message&gt;)"]
  Prompt --> LLM["LLM Provider"]
  LLM --> Post["Stage 3: validateAssistantOutput(text)\nBlocks empty_output, prompt_or_secret_leak,\ndangerous_advice, stop_medication,\nprescription_or_dosage, definitive_diagnosis,\nunsupported_guarantee"]
  Post -- Unsafe --> Fallback["Persist FALLBACK / RED_FLAG\nReturn SAFE_OUTPUT_FALLBACK_MESSAGE"]
  Post -- Safe --> Persist["Persist COMPLETED / ANSWERED"]
```

---

## 8. Conversation Persistence & Idempotency

```mermaid
stateDiagram-v2
  [*] --> ClaimUserMsg: POST /messages with optional clientMessageId
  ClaimUserMsg --> CheckRedFlag: Insert succeeds
  ClaimUserMsg --> LookupDuplicate: P2002 unique violation on (conversationId, clientMessageId)

  LookupDuplicate --> Replay201: reply:<key> exists & status != FAILED (replayed=true)
  LookupDuplicate --> Conflict409InFlight: reply:<key> missing (concurrent request active)
  LookupDuplicate --> Conflict409Failed: reply:<key> status == FAILED (use new key)

  CheckRedFlag --> PersistedRedFlag: Triggered -> store COMPLETED / RED_FLAG
  CheckRedFlag --> InvokeLLM: Clear -> load history + CareContext

  InvokeLLM --> PersistedSuccess: Safe output -> COMPLETED / ANSWERED
  InvokeLLM --> PersistedFallback: Blocked output -> FALLBACK / RED_FLAG
  InvokeLLM --> PersistedFailed: Provider error -> update USER & create ASSISTANT as FAILED -> 503
```
