# Security Specification — TipStream Cloud Sync

## Data Invariants
1. Every document under `/users/{userId}/*` belongs strictly to the verified creator account (`assidiqueathallah@gmail.com` with `email_verified == true` and `request.auth.uid == userId`).
2. Every document enforces `ownerUid == request.auth.uid` on create and keeps `ownerUid` immutable on update.
3. No document may carry unexpected shadow fields (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).
4. Document IDs match `^[a-zA-Z0-9_\-]+$` and stay `<= 128` characters.
5. All string fields enforce explicit `.size()` bounds; all numbers enforce type & sensible min/max ranges; `updatedAt` must equal `request.time`.
6. PII (`email`, `contact`, `qris_payload`, `overlay_key`, `automation`) is never readable by unauthenticated users or other Google accounts.

## Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/{uid}/settings/current`.
2. Unverified email (`email_verified: false`) matching creator email reading `/users/{uid}/tips/{id}`.
3. Different authenticated Google account (`other@gmail.com`) writing `/users/{uid}/meta/summary`.
4. Spoofed `ownerUid` (mismatched with `request.auth.uid`) creating `/users/{uid}/tips/t1`.
5. Shadow field (`isAdmin: true`) injected on create to `/users/{uid}/settings/current`.
6. Shadow field (`extra: 'x'`) injected on update to `/users/{uid}/tips/t1`.
7. Oversized ID (`'a'.repeat(200)`) on `/users/{uid}/tips/{id}`.
8. Invalid enum status (`status: 'hacked'`) on `/users/{uid}/tips/t1`.
9. Client-forged timestamp (`updatedAt: new Date(0)`) instead of `request.time`.
10. Oversized string (`theme: 'x'.repeat(5000)`) on `/users/{uid}/audioOrders/o1`.
11. Mutating immutable `ownerUid` on update to `/users/{uid}/contents/c1`.
12. Accessing arbitrary path `/test/connection` or `/users/{uid}/secrets/x` (default-deny catch-all).
