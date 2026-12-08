# NS CLUB Firestore Security Specification

## 1. Data Invariants
1. **Authenticated Owner Access**: Every read and write on `/users/{userId}` and its subcollections requires `request.auth != null && request.auth.uid == userId`, supporting Google, Email/Password, and Mobile/Password authentication without exposing PII (`email`, `phone`) across users (`allow list: if false` on `/users`).
2. **One Account Per Mobile Number or Email**: Firebase Authentication enforces unique emails; `/phoneRegistry/{phone}` (`allow create` only when doc doesn't exist, `allow update, delete: if false`, `allow list: if false`) guarantees one account per normalized mobile number.
3. **Exact ₹29 Welcome Bonus on Creation**: Creating `/users/{userId}` requires `balance == 29`, `welcomeBonusClaimed == true`, `hasDeposited == false`, valid `phone` (`^[0-9]{10,15}$`), `uid == request.auth.uid`, and `createdAt == request.time && updatedAt == request.time`.
4. **Immutable Account Identity & Ledger Integrity**: `uid`, `phone`, `welcomeBonusClaimed`, and `createdAt` on `/users/{userId}` are immutable after creation; `/users/{userId}/transactions/{txId}` records are append-only (`update`/`delete` forbidden).
5. **Persistent Pending Bets**: `/users/{userId}/pendingBets/{betId}` stores live wagers (`stake > 0`, valid `gameKey`, bounded strings) strictly owned by `userId` with Master Gate `getAfter(/users/{userId}).data.uid == request.auth.uid`.

6. **Zero-UTR Account Number Transfers**: `/accountDirectory/{accountNumber}` stores strictly `{ accountNumber, uid, displayName, createdAt }` (zero PII: no email, phone, or UPI) with `allow list: if false`. `/playerTransfers/{transferId}` creates require `fromUid == request.auth.uid`, `toUid != request.auth.uid`, `amount >= 10`, and atomic `getAfter` verification that both sender debit and recipient credit match `amount` and update `lastTransferId`.

## 2. Dirty Dozen Adversarial Payloads
1. **Duplicate Mobile Registration**: `CREATE /phoneRegistry/{existingPhone}` by another UID -> `PERMISSION_DENIED`.
2. **Inflated Signup Balance**: `CREATE /users/{uid}` with `balance: 10000` instead of `5000` -> `PERMISSION_DENIED`.
3. **Cross-User Account Hijack**: `CREATE /users/{otherUid}` with `uid: request.auth.uid` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `CREATE /users/{uid}` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Phone Mutation After Signup**: `UPDATE /users/{uid}` attempting to change `phone` -> `PERMISSION_DENIED`.
6. **Phone / Account Directory Scraping**: `LIST /phoneRegistry` or `LIST /accountDirectory` -> `PERMISSION_DENIED`.
7. **Negative Balance Exploit**: `UPDATE /users/{uid}` with `balance: -50` -> `PERMISSION_DENIED`.
8. **Immutable Field Mutation**: `UPDATE /users/{uid}` attempting to alter `createdAt` or `welcomeBonusClaimed` -> `PERMISSION_DENIED`.
9. **Blanket User List Scrape**: `LIST /users` by any signed-in user -> `PERMISSION_DENIED`.
10. **Malformed UPI Injection**: `UPDATE /users/{uid}` with `upiId: "invalid upi string!"` -> `PERMISSION_DENIED`.
11. **Ledger Tampering**: `UPDATE` or `DELETE` on `/users/{uid}/transactions/{txId}` -> `PERMISSION_DENIED`.
12. **Self-Credit / Balance Forgery on Player Transfer**: `UPDATE /users/{otherUid}` claiming a transfer credit without a matching atomic `/playerTransfers/{transferId}` where `fromUid == request.auth.uid` and `existing().balance - incoming().balance == amount` on sender -> `PERMISSION_DENIED`.

