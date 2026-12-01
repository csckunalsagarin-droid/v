# VARKYRO Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. `users_public/{uid}` never stores PII (`email`, `mobile`, `supportPhone`) and `sellerVerified` cannot be forged to `true` on client creation.
2. `users_private/{uid}` is strictly owner-only (`get` only, zero `list` queries) and enforces `request.auth.token.email_verified == true`.
3. `notifications/{notificationId}` enforces `recipientUid == request.auth.uid` on both `get` and `list`, and updates are restricted to toggling `read` and `updatedAt`.
4. `account_preferences/{uid}` strictly isolates preferences to the owner and caps `wishlistIds` to 50 items.
5. All writes enforce `createdAt == request.time`, `updatedAt == request.time`, immutable `uid` / `createdAt`, `isValidId()`, and strict key allowlists (`hasAll` + `hasOnly`).

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users_private/user1`.
2. Authenticated non-owner `get` on `/users_private/otherUser`.
3. `list` query on `/users_private`.
4. Unverified email user creating `/users_public/user1` (`email_verified: false`).
5. User creating `/users_public/user1` with `sellerVerified: true` (privilege spoofing).
6. User updating `/users_public/user1` with ghost field `{ isAdmin: true }`.
7. User updating `/users_public/user1` changing `uid` or `createdAt`.
8. User creating `/users_public/user1` with a 2KB oversized `bio` string.
9. User listing `/notifications` without matching `recipientUid == request.auth.uid`.
10. User updating `/notifications/notif1` to alter `message` or `recipientUid` instead of only `read`.
11. User writing `/account_preferences/user1` with `wishlistIds` array exceeding 50 items.
12. User writing `/users_public/bad..id` failing `isValidId()` regex guard.
