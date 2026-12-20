# Vari(AI)ntLens Security Specification (Firestore Rules TDD)

## 1. Data Invariants
1. Every saved case in `/cases/{caseId}` MUST belong to an authenticated, email-verified user whose `request.auth.uid` matches `ownerId`.
2. `caseId` path variable MUST match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters (ID poisoning guard).
3. `ownerId`, `caseId`, `sourceFile`, `assembly`, `model`, and `createdAt` are immutable after creation.
4. `createdAt` (on create) and `updatedAt` (on create and update) MUST strictly equal `request.time`.
5. No shadow/ghost keys are permitted on create (`hasAll` + `hasOnly`) or update (`affectedKeys().hasOnly(...)`).
6. Terminal state locking: once `reviewStatus == 'signed_off'`, subsequent client updates are strictly denied.
7. List queries MUST be owner-scoped (`resource.data.ownerId == request.auth.uid`)—no blanket authenticated reads.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read**: `get(/cases/case-1)` with `auth == null`.
2. **Unverified Email Write**: `create(/cases/case-1)` with `auth.token.email_verified == false`.
3. **Identity Spoofing on Create**: `create(/cases/case-1)` where `ownerId != auth.uid`.
4. **Cross-Tenant Read**: User B calls `get(/cases/case-1)` owned by User A.
5. **Cross-Tenant List Scraping**: User B queries `collection('cases')` without matching `ownerId == auth.uid`.
6. **ID Poisoning**: `create(/cases/../../bad$id)` or a 200-character document ID.
7. **Shadow Field Injection on Create**: Valid payload plus ghost key `isAdmin: true`.
8. **Client-Spoofed Timestamp**: `createdAt` set to a past client timestamp instead of `request.time`.
9. **Immutable Field Tampering on Update**: Updating `ownerId` or `createdAt` on an existing case.
10. **Value Poisoning on Update**: Updating `reviewerNotes` with a 10,000-char string (exceeds `maxLength: 4000`) or non-string type.
11. **Terminal State Bypass**: Updating a case whose existing `reviewStatus == 'signed_off'`.
12. **Invalid Enum Transition**: Updating `reviewStatus` to `"approved_by_hacker"` (not in `['pending_review', 'in_review', 'signed_off']`).
