# VOICE AGENT Security Specification

## 1. Data Invariants
1. Every business record (`sales`, `customers`, `credit_transactions`, `products`, `inventory_transactions`, `reminders`, `conversation_logs`, `idempotency_keys`) MUST belong to an existing `businesses/{businessId}` document whose `ownerId == request.auth.uid`.
2. User profile documents (`users/{userId}`) contain PII (`email`) and MUST only be readable and writable by `request.auth.uid == userId`, with `list` disabled.
3. Customer records (`customers/{customerId}`) contain PII (`phone`) and MUST only be readable (`get` and `list`) when `resource.data.userId == request.auth.uid`.
4. All `amount` fields on `sales` and `credit_transactions` MUST be strictly positive (`> 0` and `<= 100000000`).
5. All `quantity` fields on `products` MUST be non-negative (`>= 0`).
6. All `createdAt` and `updatedAt` timestamps MUST match `request.time` on creation, and `createdAt` MUST remain immutable on updates while `updatedAt == request.time`.
7. All `idempotency_keys/{keyId}` documents are immutable once created (cannot be updated or deleted) to enforce duplicate transaction protection.
8. Every write MUST require an authenticated user with `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/sales/sale_1` or creating `/businesses/biz_1` with `request.auth == null`.
2. **Unverified Email Spoof**: Creating `/businesses/biz_1` when `request.auth.token.email_verified == false`.
3. **Cross-Tenant Ownership Spoof**: User B (`uid_b`) creating `/sales/sale_1` referencing `businessId: "biz_owned_by_a"` with `userId: "uid_b"`.
4. **Shadow Field Injection**: Creating `/sales/sale_1` with valid fields plus an undeclared `"isAdmin": true` or `"discountOverride": 999` ghost field.
5. **Negative Sale Amount**: Creating `/sales/sale_1` with `amount: -500` or `amount: 0`.
6. **Negative Product Stock**: Creating or updating `/products/prod_1` with `quantity: -5`.
7. **PII Cross-User Read**: User B (`uid_b`) attempting `get` on `/users/uid_a` or `get` on `/customers/cust_owned_by_a`.
8. **Blanket List Query**: Listing `/sales` without `where("userId", "==", request.auth.uid)` or querying records belonging to another user.
9. **Client Timestamp Forgery**: Creating `/sales/sale_1` with `createdAt` set to a past client timestamp instead of `request.time`.
10. **Immutable Field Mutation**: Updating `/sales/sale_1` to change `businessId`, `userId`, or `createdAt`.
11. **Path ID Poisoning**: Creating `/products/..%2Fadmin..` or an ID exceeding 128 characters or containing invalid characters.
12. **Idempotency Replay/Overwrite**: Updating or overwriting an existing `/idempotency_keys/key_1` document.
