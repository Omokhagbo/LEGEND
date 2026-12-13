# Security Specification & Payload-First TDD (`LEGEND HOTEL | P Rooms`)

## 1. Data Invariants

1. **Zero Direct Client Writes**: Every Firestore collection (`rooms`, `rooms/{roomId}/history`, `roomHistory`, `staff`, `adminAuditLog`, `roomMutations`) denies all direct client `create`, `update`, and `delete` operations (`allow write: if false`). All mutations happen strictly inside server-side transactions via Firebase Admin SDK after ID token verification, active-account lookup, and role authorization.
2. **Active Provisioned Account Gate**: Only authenticated users who have an existing `/staff/{uid}` document with `active == true` may read operational room data or per-room history. Revoking a staff member (`active = false`) immediately blocks all client Firestore reads (`isActiveStaff()` fails) and all server API calls.
3. **PII Isolation**: Staff members may only `get` their own `/staff/{uid}` document (`request.auth.uid == uid`). Listing `/staff`, reading another user's email/profile, reading `/roomHistory`, and reading `/adminAuditLog` are restricted strictly to the sole owner (`isOwner()`).
4. **Path Variable Hardening**: All single-document `get` paths validate document IDs (`isValidId` or `isValidRoomId`) to block oversized or malformed document IDs.
5. **Immutable History & Audit Logs**: Neither staff nor the owner can edit or delete history or audit log records from client SDKs or server endpoints.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Room List**: Anonymous client calls `getDocs(collection(db, 'rooms'))` -> `PERMISSION_DENIED`.
2. **Disabled Staff Room Read**: Authenticated user with `/staff/{uid}.active == false` calls `getDoc(doc(db, 'rooms', 'P037'))` -> `PERMISSION_DENIED`.
3. **Unprovisioned Auth User Read**: Authenticated user with NO `/staff/{uid}` document calls `getDocs(collection(db, 'rooms'))` -> `PERMISSION_DENIED`.
4. **Direct Client Room Mutation**: Authenticated active Housekeeping staff calls `updateDoc(doc(db, 'rooms', 'P037'), { housekeeping: 'Clean' })` -> `PERMISSION_DENIED`.
5. **Direct Client Room Creation**: Authenticated owner calls `setDoc(doc(db, 'rooms', 'P999'), { ... })` -> `PERMISSION_DENIED`.
6. **Direct Client History Tampering**: Authenticated user calls `deleteDoc(doc(db, 'rooms/P037/history/abc'))` or `setDoc(...)` -> `PERMISSION_DENIED`.
7. **PII Scraping on Staff List**: Authenticated active Housekeeping staff calls `getDocs(collection(db, 'staff'))` -> `PERMISSION_DENIED`.
8. **Cross-User Staff Profile Read**: Authenticated active Front Office staff calls `getDoc(doc(db, 'staff', 'otherUid'))` -> `PERMISSION_DENIED`.
9. **Self-Privilege Escalation**: Authenticated staff calls `setDoc(doc(db, 'staff', myUid), { department: 'owner', active: true })` -> `PERMISSION_DENIED`.
10. **Audit Log Exposure**: Authenticated active staff calls `getDocs(collection(db, 'adminAuditLog'))` -> `PERMISSION_DENIED`.
11. **Idempotency Ledger Exposure**: Authenticated active staff or owner calls `getDoc(doc(db, 'roomMutations', 'm1'))` -> `PERMISSION_DENIED`.
12. **Oversized Path ID Poisoning**: Authenticated user requests `getDoc(doc(db, 'rooms', 'A'.repeat(200)))` -> `PERMISSION_DENIED`.
