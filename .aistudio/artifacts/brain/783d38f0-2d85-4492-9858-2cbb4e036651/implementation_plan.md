# VARKYRO — Complete Four-Service Marketplace & Upload Experience

VARKYRO will expand from a combined portal into a complete four-service digital commerce workspace—delivering dedicated Buyer and Seller workflows for the **Software Marketplace**, **AI Model Marketplace**, **Data Marketplace**, and **Verification, Security & Certificate Services**—while keeping the approved external Landing Page, Homepage, Login Page, rotating corner Earth background, and official VARKYRO logo untouched.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All four product architecture decisions have been confirmed and locked in as the foundation for implementation.

- **Confirmed Decision 1 — Navigation & Role Structure**: **Service Hub plus dedicated service workspaces**. After login, users land on a unified Service Hub presenting all four core service areas with direct **Buy** and **Sell** entry points under one verified account.
- **Confirmed Decision 2 — AI Model Delivery**: **Model file upload or secure endpoint access**. AI Model sellers can either upload supported model packages/weights or configure a private gated endpoint/repository instruction set revealed strictly after verified Razorpay payment.
- **Confirmed Decision 3 — Data Marketplace Preview & Privacy**: **Safe sample file plus strict PII rejection**. Data sellers upload a separate safe sample (`CSV`/`JSON`/`JSONL`/`TSV`) alongside the full dataset; automated content inspection strictly rejects unredacted personal or sensitive identifiers on both full datasets and samples.
- **Confirmed Decision 4 — Animated GIF Previews**: **Original animated GIF up to 15 MB**. Preview uploaders validate `GIF87a`/`GIF89a` magic headers alongside PNG, JPG, and WebP images, store raw GIF frames untouched without flattening animation, and play live previews inside both upload galleries and marketplace cards.

---

## 1. Overview & Core Concept

- **What It Does**: Transforms VARKYRO's authenticated workspace into four specialized, deeply connected services backed by live PostgreSQL transactions, MongoDB technical metadata & verification reports, Firebase user/notification profiles, Razorpay payment verification, and multi-role Gemini verification intelligence.
- **Target Audience / Persona**:
  - **Software Engineers & Teams** buying or selling packaged tools, SaaS kits, utilities, and source archives.
  - **AI Researchers & Product Builders** licensing weights, inference packages, or gated model endpoints with verifiable documentation.
  - **Data Engineers & Analysts** discovering clean, source-declared datasets with safe sample previews and strict PII safeguards.
  - **Compliance & Security Reviewers** inspecting verification outcomes, transaction certificates, and AI-assisted audit findings.
- **Key Value**: Every marketplace speaks its own domain language (versions & ZIP bundles for Software, model types & capabilities for AI Models, schemas, row counts & safe sample previews for Data), unifies buyer/seller trust inside Verification & Certificates, and never fakes verification reports, certificates, or AI analysis when credentials are unconfigured.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **External Arrival (Preserved)**: Visitors interact with the approved Landing Page, Homepage, rotating corner Earth backdrop, marketplace identity cards, and Login Screen without visual changes.
  2. **Post-Login Service Hub**: Authenticated users arrive at the Service Hub showcasing all four services—**Software Marketplace**, **AI Model Marketplace**, **Data Marketplace**, and **Verification, Security & Certificates**—each featuring immediate **Buy** and **Sell** entry actions plus live system readiness indicators (or isolated Demo Workspace mode notice when exploring via demo login).
  3. **Software Marketplace Flow (Blue Identity)**:
     - *Buyer*: Search and filter by software category and price range; inspect animated GIF & screenshot galleries, version, license, features, seller profile, and verification status; pay via Razorpay; download verified ZIP packages and open Buyer Certificates.
     - *Seller*: Launch the Upload Workbench to drag-and-drop ZIP/source archives with live percentage progress, upload animated GIF/image previews up to 15 MB, save drafts, submit for security scanning, review inspection findings, and track sales & Seller Certificates.
  4. **AI Model Marketplace Flow (Purple Identity)**:
     - *Buyer*: Filter models by model type, artifact format, and capabilities; read model cards, architecture notes, delivery mode badges (Direct Package vs. Secure Endpoint), and verification status; complete Razorpay checkout; unlock either model weight downloads or gated endpoint/repository credentials post-verification.
     - *Seller*: Choose between uploading model binaries or configuring private gated delivery details; attest ownership and distribution rights; upload GIF/image previews; inspect verification reports and manage published models & sales.
  5. **Data Marketplace Flow (Green Identity)**:
     - *Buyer*: Search and filter datasets by format (`CSV`, `JSON`, `Parquet`), category, and price; inspect file size, source declaration, distribution license, data quality/privacy verification status, and a scrollable Safe Sample Preview viewer; purchase via Razorpay to download the full verified dataset and certificate.
     - *Seller*: Upload full datasets (`CSV`/`JSON`/`Parquet`) and a dedicated Safe Sample file; declare origin/source and distribution rights; pass strict automated PII rejection scanning before verification submission; review quality/privacy findings and manage sales.
  6. **Verification, Security & Certificate Services Flow**:
     - Inspect unified listing verification queues and detailed scan reports across Software, AI Models, and Data.
     - Browse issued Buyer Purchase Certificates and Seller Transaction Certificates with verified Certificate Numbers and instant public lookup.
     - Trigger specialized AI verification/remediation analyses when Gemini credentials are active, or clearly display `Setup Required` badges without simulated outputs when unconfigured.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Crisp, high-clarity technical marketplace pairing light structural surfaces (`--background` slate-tinted canvas, pure white single-elevation cards with hairline borders) inside the authenticated app with VARKYRO's signature deep navy header and dark hero accents preserved on external screens.
  - *Color Palette & Mood*: Strict domain color coding across cards, primary CTAs, active tabs, and highlights—**Software Marketplace** in Electric Blue (`#2563EB`), **AI Model Marketplace** in Vivid Purple (`#7C3AED`), **Data Marketplace** in Emerald Green (`#059669`), and **Verification & Certificates** in Slate Navy (`#0F172A`) paired with Emerald verification pass indicators.
  - *Typography & Hierarchy*: Clean geometric sans-serif headings with crisp tight tracking paired with `tabular-nums` monospace alignment for prices, file sizes, upload percentages, checksums, and certificate IDs; metadata rows use refined `·` middot separators instead of cluttered badge walls.
  - *Component Styling & Layout*: Single-line top navigation bar (`whitespace-nowrap`, balanced 3-zone spacing with all 4 services directly accessible); structured asymmetric upload studio separating drag-and-drop asset dropzones & live preview galleries from technical metadata forms; dense filter rails paired with crisp 16:10 media cards supporting animated GIF playback.

- **Interactive Feedback & Motion**:
  - Real `XMLHttpRequest` progress bars showing uploaded bytes, transfer percentage, validation success/error banners, and instant **Remove / Replace** actions for artifacts, dataset samples, and preview GIFs/images.
  - Clear inline rejection alerts when magic-byte checks fail or PII scanning detects unredacted sensitive data.
  - Graceful `Setup Required` capability banners when optional third-party credentials (Supabase, MongoDB, Razorpay, or Gemini) are absent, plus unambiguous Demo Sandbox banners when signed into an isolated demo session.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Domain-Separated Service Workspaces vs. One Generic Listing Form**
  - *Chosen Approach*: Four dedicated internal workspaces sharing an underlying catalog/transaction core, paired with a reusable domain-aware Upload Workbench.
  - *Why*: Software licenses, AI model endpoint delivery, and dataset PII/sample inspection require fundamentally different fields, filters, and buyer delivery mechanics. Separating them avoids cramped forms and unfinished Data workflows.
  - *Alternatives Considered*: Keeping a single combined Buyer Portal and Seller Studio with a category dropdown—rejected because dataset sample viewers, AI endpoint delivery gating, and domain filtering become cluttered and incomplete.

- **Decision 2 — Raw Animated GIF Storage vs. Image Re-Encoding**
  - *Chosen Approach*: Validate `GIF87a`/`GIF89a` file headers and embedded script/secret patterns server-side, then store and serve original GIF bytes up to 15 MB untouched.
  - *Why*: Server-side resizing or thumbnail flattening strips multi-frame animation. Preserving original bytes guarantees smooth animation in upload previews and marketplace cards.
  - *Alternatives Considered*: Server-side WebM/MP4 video transcoding—rejected to avoid heavy binary dependencies (`ffmpeg`) and maintain instant zero-latency `<img>` playback.

- **Decision 3 — Strict Pre-Verification PII Rejection for Data Marketplace**
  - *Chosen Approach*: Scan both full datasets and safe sample uploads synchronously on upload and verification submission, blocking listings containing unredacted SSN/Aadhaar/PAN/card patterns, private keys, or sensitive personal columns.
  - *Why*: Prevents unauthorized personal data exposure before a sample ever reaches public marketplace browsing.
  - *Alternatives Considered*: Post-listing moderation warnings—rejected as insufficient for sensitive personal data compliance.

- **Decision 4 — Post-Payment Gated AI Endpoint Access**
  - *Chosen Approach*: Strip private endpoint URLs, repository links, and usage keys from public catalog queries and reveal them exclusively from an authenticated purchase-access endpoint after verified Razorpay completion.
  - *Why*: Enables sellers offering hosted inference APIs or private weights without leaking access credentials prior to checkout.
  - *Alternatives Considered*: Delivering only downloadable weight archives—rejected because large foundation or proprietary models frequently ship as hosted endpoints.

---

## 4. Technical Architecture & Data Strategy

- **Architecture & Component Diagram**:

```
┌────────────────────────────────────────────────────────────────────────────┐
│                   Approved External Layer (Preserved Intact)               │
│   Landing Page  ·  Homepage  ·  Auth Screen  ·  Rotating Corner Earth     │
└───────────────────────────────────┬────────────────────────────────────────┘
                                    │ Authenticated Session (In-Memory Token)
                                    ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                        Internal Service Hub & Top Bar                      │
│   Software (Blue)  │  AI Models (Purple)  │  Data (Green)  │  Verify Hub   │
└─────────┬────────────────────┬───────────────────┬────────────────┬────────┘
          │                    │                   │                │
          ▼                    ▼                   ▼                ▼
┌───────────────────┐┌───────────────────┐┌─────────────────┐┌───────────────┐
│ Software Workspace││ AI Model Workspace││ Data Workspace  ││ Verification  │
│ · Buyer Catalog   ││ · Type/Format/Cap ││ · Format/Size   ││   & Certs Hub │
│ · ZIP Uploader    ││ · File OR Endpoint││ · Safe Sample   ││ · Reports     │
│ · GIF Previews    ││ · Gated Delivery  ││ · Strict PII    ││ · Lookup      │
└─────────┬─────────┘└─────────┬─────────┘└────────┬────────┘│ · 8 AI Roles  │
          └────────────────────┴───────────────────┴─────────┴───────┬───────┘
                                                                     │
          ┌──────────────────────────────────────────────────────────┘
          ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                   Express Security & Marketplace API Layer                 │
│  · XHR Multipart Uploaders (Artifacts, Safe Samples, 15 MB Raw GIFs)       │
│  · Magic-Byte Validator + ZIP Inspector + Strict Dataset PII Rejection     │
│  · Razorpay Order/Signature Verification + Gated Download/Endpoint Unlock  │
└──────┬──────────────────────┬───────────────────────┬──────────────────────┘
       │                      │                       │
       ▼                      ▼                       ▼
┌──────────────┐      ┌───────────────┐      ┌───────────────────────────────┐
│  PostgreSQL  │      │ MongoDB Atlas │      │ Firebase Firestore & Auth     │
│  (Supabase)  │      │ (Metadata &   │      │ · User Profiles & Roles       │
│ · Listings   │      │  Reports)     │      │ · Notifications & Preferences │
│ · Orders     │      │ · AI Models   │      │ Razorpay + Gemini 8 AI Roles  │
│ · Access     │      │ · Datasets +  │      │ (Strict Setup-Required Guard) │
│ · Certs      │      │   Safe Samples│      └───────────────────────────────┘
└──────────────┘      └───────────────┘
```

- **Data Model & Ownership Boundaries**:
  - **PostgreSQL (Transactional Truth)**: Products/listings, status transitions (`draft`, `pending_verification`, `verified`, `rejected`, `published`), Razorpay orders (`paid_verified`), seller payouts/fees, product access entitlements, and buyer/seller certificate records.
  - **MongoDB Atlas (Rich Domain Documents)**: Software manifests, AI model specs (type, format, capabilities, private endpoint/repository delivery specs), dataset metadata (row/column profiles, source declaration, safe truncated sample rows), and detailed verification inspection reports.
  - **Firebase Firestore (Account & Experience State)**: Verified user profile roles, in-app notifications, and workspace preferences (never stores raw binaries, secrets, or large preview media).
  - **Isolated Local/Object Media Storage**: Confined disk directories for package archives, safe samples, and original animated GIF/image previews served strictly through validated, path-confined endpoints.

- **Interactive Component & State Mapping**:
  - **Marketplace Upload Workbench**: Maintains independent state machines for the primary asset (or AI endpoint config), dataset safe sample file, and up to multi-slot preview media (`PNG`/`JPG`/`WebP`/`GIF` <= 15 MB). Uses `XMLHttpRequest` progress listeners for real byte transfer percentages, clears/replaces stored filenames via delete endpoints, and surfaces exact server error/PII codes before enabling **Submit for Verification**.
  - **Marketplace Buyer Portals**: Maintain reactive filter state (query, category, price ceiling, plus domain filters such as model type/format/capabilities or dataset format), fetch public listing details with safe previews only, open Razorpay Checkout with server-verified signature completion, and unlock downloads, gated endpoint access panels, and verifiable certificates immediately upon confirmed payment.
  - **Verification & Certificate Hub**: Aggregates buyer certificates, seller certificates, cross-marketplace verification statuses, public certificate ID verification lookups, and per-role Gemini analysis triggers that reflect live configuration state honestly.

- **Security & Trust Safeguards**:
  - **Authentication & Isolation**: Bearer tokens live strictly in memory (never browser storage); external demo sessions (`vkdemo.*`) remain sandboxed in memory and blocked (`403`) on protected write, upload, payment, and verification endpoints.
  - **Upload & Path Confinement**: Strict allowlists, magic-byte inspection (`GIF87a`/`GIF89a`, `PK` archives, image headers), 15 MB preview cap, dataset PII blocking on both full files and safe samples, and canonical `path.resolve` boundary checks on every preview/download route.
  - **Credential & Entitlement Safety**: Database URLs, Razorpay secrets, and Gemini API keys reside strictly in server environment variables; private AI model endpoint credentials remain stripped from public responses until backend verification confirms a `paid_verified` order.
