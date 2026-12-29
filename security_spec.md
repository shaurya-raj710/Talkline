# Talkline Security Specification

## Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`sessions`, `briefs`, `phrases`) belongs strictly to the authenticated, email-verified user matching `{userId}`.
2. No PII (email, phone, address) is stored in Firestore documents; only learner display name and practice metrics are persisted.
3. All `userId` fields are immutable on update and must match `request.auth.uid` on create.
4. All creation timestamps (`createdAt`) and modification timestamps (`updatedAt`) must equal `request.time`.
5. All string fields enforce explicit `.size()` bounds and all arrays enforce explicit `.size()` bounds with first-element type validation where non-empty.
6. All single-document operations (`get`, `create`, `update`, `delete`) validate document IDs with `isValidId()`.
7. All `allow list` queries strictly evaluate `resource.data.userId == request.auth.uid` and parent path ownership `userId == request.auth.uid`.
8. Completed `sessions` and `briefs` are immutable historical logs (cannot be updated to rewrite scores or XP); only delete is allowed by the owner.

## Dirty Dozen Adversarial Payloads
1. **Cross-user profile read**: User B calls `get /users/userA` -> `PERMISSION_DENIED`.
2. **Unverified email write**: Token with `email_verified: false` calls `set /users/userA` -> `PERMISSION_DENIED`.
3. **Owner UID spoofing on create**: User A creates `/users/userA/sessions/s1` with `userId: "userB"` -> `PERMISSION_DENIED`.
4. **Ghost field injection (Shadow Update)**: User A updates `/users/userA` adding `isAdmin: true` -> `PERMISSION_DENIED` (blocked by `affectedKeys().hasOnly()` and `hasOnly()`).
5. **Client timestamp forgery**: User A creates a session with `createdAt: Timestamp(2099-01-01)` -> `PERMISSION_DENIED`.
6. **Out-of-range score poisoning**: User A creates a session with `overallScore: 999` or `xpEarned: 50000` -> `PERMISSION_DENIED`.
7. **Oversized ID poisoning**: User A creates `/users/userA/phrases/<150-char-id>` -> `PERMISSION_DENIED`.
8. **Invalid ID characters**: User A writes `/users/userA/phrases/bad$id!` -> `PERMISSION_DENIED`.
9. **Oversized string DoW attack**: User A writes a `phrase` of 10,000 characters -> `PERMISSION_DENIED`.
10. **Immutable field tampering**: User A updates `/users/userA` changing `createdAt` or `userId` -> `PERMISSION_DENIED`.
11. **Session score tampering after completion**: User A calls `update /users/userA/sessions/s1` to raise `overallScore` -> `PERMISSION_DENIED`.
12. **Blanket list scraping**: User B calls `list /users/userA/sessions` -> `PERMISSION_DENIED`.
