# Security Specification & Payload-First TDD

## 1. Data Invariants

1. **PII Isolation**: User emails and phone numbers reside exclusively in `/users/{userId}/private/{docId}` and are readable/writable only by the owning user (`request.auth.uid == userId`) or a verified administrator (`isAdmin()`).
2. **Privilege Escalation Prevention**: Users creating `/users/{userId}` can only self-assign `role == 'general'` (unless verified as a bootstrapped admin), and can never self-promote to `responder` or `admin` on update. Only `isAdmin()` can modify `role` or write to `/admins/{userId}`.
3. **Responder & Admin Authority**: Only verified responders (`isResponder()`) or admins (`isAdmin()`) can create/update `/hazardZones`, `/shelters`, and `/alerts`. Only `isAdmin()` can modify `/thresholds` or delete zones/shelters.
4. **Immutable Ownership & Server Timestamps**: Every document validates `createdAt == request.time` on creation, `createdAt == existing().createdAt` and `updatedAt == request.time` on update, and owner/creator UIDs remain immutable.
5. **Terminal State Locking**: Once an alert reaches `status == 'Resolved'`, non-admin updates are blocked.
6. **Strict Key & Size Enforcement**: Every collection enforces `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update, with string `.size()` bounds and `isValidId()` checks on single-document reads/writes.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Promotion on Sign-Up**: Creating `/users/u1` with `role: "admin"` as a non-admin user -> `PERMISSION_DENIED`.
2. **Role Escalation on Update**: Updating `/users/u1` with `affectedKeys: ['role']` from `"general"` to `"responder"` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Creating `/alertSubscriptions/sub1` with extra ghost field `isAdminBypass: true` -> `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Non-admin user reading `/users/otherUser/private/contact` -> `PERMISSION_DENIED`.
5. **Subscription Scraping (List Bypass)**: Non-admin running `list` on `/alertSubscriptions` without scoping to `userId == request.auth.uid` -> `PERMISSION_DENIED`.
6. **Unverified Email Spoofing**: Request claiming admin email with `email_verified: false` -> `PERMISSION_DENIED`.
7. **Forged Alert Issuance**: General user attempting to create `/alerts/a1` -> `PERMISSION_DENIED`.
8. **Resolved Alert Tampering**: Non-admin attempting to reopen an alert whose `existing().status == 'Resolved'` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Creating `/hazardZones/` with a 300-character invalid ID containing `$` or `/` -> `PERMISSION_DENIED`.
10. **Payload Exhaustion**: Creating `/alerts/a2` with a 50,000-character `message` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Creating `/alertSubscriptions/sub2` with a backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
12. **Unbounded Channels Array**: Creating `/alerts/a3` with `channels` containing 20 elements or non-string element -> `PERMISSION_DENIED`.
13. **Unauthorized Bulk SMS Log**: General user creating `/smsDispatches/sms1` with `dispatchType: 'Responder Broadcast'` or `recipientCount > 1` -> `PERMISSION_DENIED`.

