# Security Specification — LedgerSheet Workbook

## 1. Data Invariants

1. **Workspace Ownership**: Every business profile (`/workspaces/{ownerId}`) and every sheet record (`sales`, `expenses`, `inventory`, `customers`, `staff`) strictly belongs to `ownerId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. **PII Isolation**: Customer emails/phones, staff emails/phones/pay rates, and business bank info are strictly readable and writable only by the workspace owner. No blanket signed-in reads exist anywhere.
3. **No Orphan Sheet Records**: Creating a document in any sheet subcollection requires the parent `/workspaces/{ownerId}` document to exist before or atomically after the batch (`existsAfter`).
4. **Strict Schema & Bounds**: Every string field has explicit `.size()` bounds; every numeric field is type-checked and bounded (`>= 0`, `<= 1000000000`); no shadow/unknown keys are allowed (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).
5. **Immutable Identity & Temporal Integrity**: `ownerId` and `createdAt` cannot be modified after creation. `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
6. **Path Variable Hardening**: Every document ID (`ownerId`, `saleId`, `expenseId`, `itemId`, `customerId`, `staffId`) passes `isValidId()` on single-document operations (`get`, `create`, `update`, `delete`).
7. **Secure List Queries**: Every `allow list` verifies `isOwner(ownerId) && resource.data.ownerId == request.auth.uid` so unauthenticated or cross-tenant list queries are unconditionally denied.

## 2. The "Dirty Dozen" Attack Payloads

1. **Cross-Tenant Profile Read**: User B calls `get('/workspaces/userA')` -> `PERMISSION_DENIED`.
2. **Spoofed ownerId on Create**: User A calls `create('/workspaces/userA/sales/s1', { ownerId: 'userB', ... })` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Create**: User A adds `{ isAdmin: true }` to `BusinessProfile` -> `PERMISSION_DENIED` (blocked by `hasOnly`).
4. **Shadow Field Injection on Update**: User A sends `{ status: 'Paid', hackedField: 'x' }` -> `PERMISSION_DENIED` (blocked by `affectedKeys().hasOnly`).
5. **Unverified Email Write**: Token with `email_verified: false` tries to create a sale -> `PERMISSION_DENIED`.
6. **Oversized String / DoW Attack**: User A injects a 50,000-character string into `notes` or `businessName` -> `PERMISSION_DENIED` (blocked by `.size()`).
7. **Poisoned Document ID**: User A attempts `create('/workspaces/userA/sales/bad$id!with*symbols', ...)` -> `PERMISSION_DENIED` (blocked by `isValidId`).
8. **Negative Financial Amount**: User A tries to log an expense with `amount: -500` or string `"100"` -> `PERMISSION_DENIED`.
9. **Client-Spoofed Timestamp**: User A sets `createdAt` or `updatedAt` to a past timestamp instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
10. **Immutable Owner Swap on Update**: User A tries to change `ownerId` during `updateDoc` -> `PERMISSION_DENIED`.
11. **Invalid Enum Status**: User A sets inventory `status: 'FreeForever'` -> `PERMISSION_DENIED`.
12. **Unauthenticated Collection List**: Unauthenticated client runs `getDocs(collection(db, 'workspaces/userA/customers'))` -> `PERMISSION_DENIED`.

## 3. POS System Extensions (`pos_receipts`, `pos_accounts`, `pos_users`, `customer_credits`)

- All POS collections sit strictly under `/workspaces/{ownerId}/...` with `isOwner(ownerId)` (`email_verified == true` and `request.auth.uid == ownerId`).
- `pos_receipts`: Enforces bounded strings (`efrisFdn`, `efrisVerificationCode`, `efrisQrData`, `itemsSummary`), non-negative numeric totals, strict enums for `vatMode`, `paymentMethod` (including `Credit`), `momoStatus`, `efrisStatus`, and `status`, plus `hasWorkspaceAfter(ownerId)` on create.
- `pos_accounts`: Enforces strict account/entryType (including `Credit Repayment`)/direction/status enums and non-negative numeric `amount <= 1000000000`.
- `pos_users`: Stores only hashed operator PINs (`pinHash`), never plaintext PINs; enforces role enum (`Owner`, `Manager`, `Cashier`, `Accountant`), boolean permission flags, and strict key allowlists.
- `customer_credits`: Enforces bounded strings, non-negative numeric `originalAmount`/`paidAmount`/`balance`, strict status enum (`Open`, `Partial`, `Paid`, `Overdue`), immutable `ownerId`/`createdAt`, and restricted update field allowlists.
- **External Integrations Boundary**: URA EFRIS, MTN MoMo, and Airtel Money credentials are reserved strictly for server-side environment variables (`.env.example`), never exposed in client `VITE_` variables or Firestore documents.
