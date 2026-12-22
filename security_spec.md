# Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every `users/{userId}` document can only be read, created, or updated by the verified authenticated user whose `request.auth.uid == userId`.
2. Every `businesses/{businessId}` document is owned exclusively by its Primary Admin (`ownerId == request.auth.uid`), with immutable `ownerId` and `createdAt`, valid 2-digit Indian state code (`^[0-9]{2}$`), and optional valid 15-char GSTIN.
3. Every subcollection document (`parties`, `items`, `invoices`, `expenses`, `payments`) under `/businesses/{businessId}/...` passes the Master Gate (`isBusinessOwner(businessId)`), strict key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), strict string `.size()` limits, bounded `lineItems` (`1..50` items), and server-enforced `request.time` timestamps.
4. Multi-device staff/partner collaboration under `/businesses/{businessId}/invites/{inviteId}` and `/businesses/{businessId}/members/{memberId}` enforces:
   - Only the Primary Admin (`isBusinessOwner(businessId)`) can issue invites, list members/invites, or revoke access (`status = 'revoked'`).
   - Invited users can only claim a `pending` invite matching their verified `request.auth.token.email` and cannot self-assign `'owner'` or escalate their invited `role`.
   - Revoking a member or device immediately blocks all subsequent reads and writes on `workspaceState`, `devices`, and `activityLogs` at the Firestore Rules layer.
5. Role-based section writes on `/businesses/{businessId}/workspaceState/{sectionId}` enforce RBAC in Firestore Rules (`catalog`, `parties`, `invoices`, `purchases`, `ledger`, `settings`) and store native Firestore Maps (no JSON strings).
6. `/businesses/{businessId}/activityLogs/{logId}` is strictly append-only (`update` and `delete` always denied), binds `actorUid == request.auth.uid`, and can only be queried by the Primary Admin or active authorized roles (`secondary_admin`, `accountant`).
7. No unauthenticated or unverified-email user (`request.auth.token.email_verified != true`) may read or write any business accounting data.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated List**: `LIST /businesses/biz1/invoices` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `CREATE /businesses/biz1` with `auth.token.email_verified = false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: `GET /businesses/biz1/parties/p1` by `userB` when `biz1.ownerId == userA` -> `PERMISSION_DENIED`.
4. **Cross-Tenant List Scraping**: `LIST /businesses` without `where('ownerId', '==', uid)` or as `userB` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: `CREATE /businesses/biz1/invoices/inv1` where `ownerId = "victimUid"` by `attackerUid` -> `PERMISSION_DENIED`.
6. **Orphaned Subcollection Write**: `CREATE /businesses/nonExistentBiz/items/item1` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection**: `CREATE /users/userA` with extra ghost field `isAdmin: true` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: `CREATE /businesses/invalid$id!with*badchars` or >128 char doc ID -> `PERMISSION_DENIED`.
9. **Resource Exhaustion (Oversized String)**: `CREATE /businesses/biz1/items/i1` with `name` > 160 chars -> `PERMISSION_DENIED`.
10. **Unbounded Array Attack**: `CREATE /businesses/biz1/invoices/inv1` with `lineItems` containing > 50 items or empty array -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: `CREATE /businesses/biz1/expenses/e1` with backdated client `createdAt` != `request.time` -> `PERMISSION_DENIED`.
12. **Immutable Field Tampering**: `UPDATE /businesses/biz1/invoices/inv1` changing `ownerId`, `businessId`, or `createdAt` -> `PERMISSION_DENIED`.
13. **Role Escalation via Self-Membership**: `CREATE /businesses/biz1/members/attackerUid` with `role: "owner"` or without valid pending invite -> `PERMISSION_DENIED`.
14. **Revoked Staff Access Attempt**: `GET /businesses/biz1/workspaceState/invoices` when `members/staffUid.status == 'revoked'` -> `PERMISSION_DENIED`.
15. **RBAC Section Violation**: `UPDATE /businesses/biz1/workspaceState/settings` by a `cashier` or `stock_keeper` -> `PERMISSION_DENIED`.
16. **Audit Log Tampering**: `UPDATE` or `DELETE /businesses/biz1/activityLogs/log1` even by owner -> `PERMISSION_DENIED`.
