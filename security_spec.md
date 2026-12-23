# Transure Firestore Security Spec

## Data Invariants
1. Every document under `/merchants/{merchantId}/...` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == merchantId` and whose `ownerId == request.auth.uid`.
2. Unauthenticated users and other merchants can never read, list, create, update, or delete any document under another merchant's path.
3. All document IDs (`merchantId`, `txId`, `orderId`, `claimId`, `receiptId`, `refKey`, `docId`) match `^[a-zA-Z0-9_\-]+$` and are at most 128 characters long.
4. Every string field is bounded in length; every currency amount is a finite positive/non-negative number bounded at `100000000`.
5. `VerificationReceipt` and `UsedReferenceRecord` documents are immutable once created (except explicit reset/delete by the owning merchant).
6. A `QrOrder` reaching `PAID` cannot revert back to `PENDING`.

## Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read on `/merchants/userA/transactions/TX-1` -> DENIED
2. Cross-tenant list on `/merchants/userA/claims` by `userB` -> DENIED
3. Unverified email write (`email_verified: false`) on `/merchants/userA/transactions/TX-1` -> DENIED
4. Spoofed `ownerId: "userB"` while writing under `/merchants/userA/transactions/TX-1` -> DENIED
5. Shadow field injection `{ ...validTx, isAdmin: true }` -> DENIED (`hasOnly`)
6. Oversized document ID (`"a".repeat(200)`) -> DENIED (`isValidId`)
7. Negative or excessive amount (`amount: -50` or `amount: 9999999999`) -> DENIED
8. Invalid enum status (`status: "HACKED"`) -> DENIED
9. Oversized `note` string (`"x".repeat(1000)`) -> DENIED
10. Reverting a `PAID` QR order back to `PENDING` -> DENIED (terminal state lock)
11. Mutating an issued `VerificationReceipt` -> DENIED (immutable)
12. Mutating a locked `UsedReferenceRecord` -> DENIED (immutable)
