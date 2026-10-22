# Purchase List & Shopping Module

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The Purchase List & Shopping Module handles a distinct type of procurement: **field buying**. Unlike the formal PR → MR → PO flow, field buying happens when someone needs to physically go to a market or vendor and purchase items on the spot. This module digitizes that process end-to-end — from creating the shopping list and approving it, to generating a shareable link the shopper opens on their phone, to reviewing what was actually purchased and reconciling it back into the main procurement system.

**URL prefix:** `/procurement/purchase-list`
**Access:** Roles 1, 2, 4, 7, 10 (internal); tokenized public access for the shop page

---

## 2. Full Shopping Workflow

```
[Create Purchase List with SKUs + quantities]
              │
              ▼
    Status: Pending
    (awaiting approval, can still be edited)
              │
              ▼
    [Approve List]
    Status: Approved / Ready
              │
              ▼
    [Generate Token]
    UUID token stored in purchase_list_access_tokens
    with expiry timestamp
              │
              ▼
    [Share Link]
    URL: https://procure.hairdrama.in/shop/{token}
    Shared via copy or WhatsApp
              │
              ▼
    Shopper opens link on phone (no login required)
    Sees all SKUs with input fields
              │
              ▼
    Shopper fills: Qty bought, Rate, Vendor UOM,
    Conversion factor, Vendor name
              │
              ▼
    [Submit]
    PurchaseListTransaction created
    Status: PENDING_REVIEW
              │
              ▼
    Office team reviews Transactions tab
              │
         ┌────┴─────────────────────────────────┐
         │                                       │
    Registered Vendor                  Provisional (Unregistered)
         │                                       │
    Select transactions                Gate Entry inward flow
    → Raise PR                         → Gate Entry linked to
    Transaction: PR_RAISED              purchase_list_id
                                       Transaction: INWARDED
              │
              ▼
    [Complete List]
    Status: Completed
    All tokens expired, no further shopping allowed
```

---

## 3. Purchase List Index Page

**URL:** `/procurement/purchase-list`
**Access:** Roles 1, 2, 4, 7, 10

### What It Shows

All purchase lists organized in two tabs — **Active** and **Completed** — with status badges:

| Status | Meaning |
|---|---|
| `Pending` | Created, not yet approved. Still editable. |
| `Approved` | Approved, ready for shopping. Token can be generated. |
| `Shopping` | Shopping in progress — transactions being submitted. |
| `Completed` | Fully processed. Tokens expired. No further changes. |

### Actions Available

- **Create new purchase list** — fill in title (optional), type, department, reason, location, and add SKUs with quantities.

---

## 4. Purchase List Detail Page

**URL:** `/procurement/purchase-list/[id]`
**Access:** Roles 1, 2, 4, 7, 10

### What It Shows

**Header cards:** Title, Type, Department, Location, Reason, Created On, Status.

**Items Tab:** All SKUs in the list with:
- Product image and name
- Requested quantity
- Total purchased quantity (summed across all transactions)
- UOM

**Transactions Review Tab:** All vendor transactions submitted via the shopping link, with filters and review controls.

### Actions Available

| Action | Who Can | Status Required | Description |
|---|---|---|---|
| Edit List | Roles 1, 2, 4, 7, 10 | Pending only | Change metadata and add/remove SKU items |
| Approve List | Dev / special user IDs | Pending | Changes status to Approved |
| Go Shopping | Roles 1, 2, 4, 7, 10 | Approved | Generates token and opens `/shop/{token}` directly |
| Share Link | Roles 1, 2, 4, 7, 10 | Approved | Generates token and copies URL to clipboard |
| Print List | All with access | Any | Opens browser print dialog |
| Complete List | Roles 1, 2, 7 | Active | Marks list as Completed, expires all tokens |

### Transactions Review Tab

**Filter options:** All / Pending / Ready for PR / Ready for Inward / Processed

**Stats bar:** Count of pending, ready, and processed transactions at a glance.

**Per-transaction actions:**

| Action | Description |
|---|---|
| Edit transaction | Set vendor details, UOM, rate, conversion factor; mark status as `REVIEWED` |
| Raise PR | For reviewed transactions from registered vendors — creates PRs automatically |
| Mark for Inward | For provisional vendor transactions — links to Gate Entry inward flow |

### Transaction Statuses

| Status | Meaning |
|---|---|
| `PENDING_REVIEW` | Submitted by shopper, not yet reviewed by office |
| `REVIEWED` | Reviewed by office team, vendor and rates confirmed |
| `PR_RAISED` | PR has been automatically generated from this transaction |
| `INWARDED` | Goods received through Gate Entry inward flow |

---

## 5. Shop Page (Public Vendor / Field Shopper Interface)

**URL:** `/shop/[token]`
**Access:** Anyone with a valid, non-expired token — **no login required**

### What It Is

The shop page is a simplified, mobile-optimized interface designed to be used in the field — on a phone, at a market, or at a vendor's premises. The person doing the shopping opens the link, sees the items they need to buy, and records what they purchased.

### What It Shows

For each SKU in the purchase list:
- Product image
- Product name and internal UOM
- Input fields: **Quantity bought**, **Rate paid**, **Vendor UOM**, **Conversion factor**
- Vendor selection: pick from registered vendors in a dropdown, or type a provisional (unregistered) vendor name

### How It Works

1. An approved purchase list has a token generated by the office team.
2. The token URL is shared with the shopper via copy or WhatsApp.
3. The shopper opens the URL — no account or login needed.
4. They fill in the purchase details for each item they bought.
5. On submit, a `PurchaseListTransaction` record is created.
6. The shopper can submit multiple transactions (multiple vendor trips) against the same list.
7. Back at the office, the team reviews each transaction in the Transactions Review tab.

### Token Rules

- Tokens are UUIDs stored in `purchase_list_access_tokens` with an expiry timestamp.
- Multiple active tokens can exist for the same list.
- All tokens are invalidated when the list is marked **Completed**.
- Expired tokens return a clear error message on the shop page.

---

## 6. Provisional Vendors

When a shopper purchases from a vendor who is not registered in the system, they enter the vendor name as free text. This creates a `provisional_vendor` record linked to the transaction.

Provisional vendor transactions cannot be converted to PRs (since PRs require a registered vendor). Instead, they follow the Gate Entry inward path, where the goods are physically received and logged.

---

## 7. Key Database Tables

| Table | Purpose |
|---|---|
| `purchase_lists` | Master record for each list (status, type, department, reason, location) |
| `purchase_list_items` | Each SKU + quantity in a list |
| `purchase_list_access_tokens` | UUID tokens with expiry; one or more per list |
| `purchase_list_transactions` | One transaction per shopping trip per vendor |
| `purchase_list_transaction_items` | Each item purchased in a transaction (qty, rate, UOM, conversion) |
| `provisional_vendors` | Unregistered vendor names entered during shopping |

---

## 8. Workflow Diagram

```mermaid
graph TD
    A[Create Purchase List] --> B{Approved?}
    B -->|No| C[Edit List / Add Items]
    C --> B
    B -->|Yes| D[Generate Token]
    D --> E[Share Link via WhatsApp / Copy]
    E --> F[Shopper opens /shop/token on phone]
    F --> G[Shopper fills qty, rate, vendor]
    G --> H[Submit → Transaction: PENDING_REVIEW]
    H --> I[Office Reviews Transaction]
    I --> J{Vendor Type?}
    J -->|Registered| K[Mark REVIEWED → Raise PR]
    J -->|Provisional| L[Mark for Inward → Gate Entry]
    K --> M[Complete List]
    L --> M
```

---

## 9. Sequence Diagram — Shopping Submission

```mermaid
sequenceDiagram
    actor Shopper
    participant Shop as /shop/token Page
    participant API as Flask API
    participant DB as PostgreSQL

    Shopper->>Shop: Opens link (no login)
    Shop->>API: GET /purchase-list/shop/{token}
    API->>DB: Validate token expiry
    API->>DB: Fetch list items + product images
    DB-->>API: List data
    API-->>Shop: 200 OK (items array)
    Shop-->>Shopper: Shows SKUs with input fields

    Shopper->>Shop: Fills qty, rate, vendor for each item
    Shopper->>Shop: Clicks Submit
    Shop->>API: POST /purchase-list/shop/{token}/submit
    API->>DB: Validate token still valid
    API->>DB: CREATE purchase_list_transaction
    API->>DB: CREATE purchase_list_transaction_items (per SKU)
    DB-->>API: Success
    API-->>Shop: 200 OK
    Shop-->>Shopper: "Submission received" confirmation
```

---

## 10. API Reference — Purchase List

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/purchase-list/` | Roles 1,2,4,7,10 | All purchase lists |
| `POST` | `/purchase-list/` | Roles 1,2,4,7,10 | Create new purchase list |
| `GET` | `/purchase-list/{id}` | Roles 1,2,4,7,10 | List detail with items |
| `PATCH` | `/purchase-list/{id}` | Roles 1,2,4,7,10 | Update metadata and items (Pending status only) |
| `POST` | `/purchase-list/{id}/approve` | Dev / special IDs | Approve the list |
| `POST` | `/purchase-list/{id}/token` | Roles 1,2,4,7,10 | Generate shopping access token |
| `POST` | `/purchase-list/{id}/complete` | Roles 1,2,7 | Mark list as Completed, expire tokens |
| `GET` | `/purchase-list/{id}/transactions` | Roles 1,2,4,7,10 | All transactions for this list |
| `PATCH` | `/purchase-list/transaction/{id}` | Roles 1,2,4,7,10 | Edit transaction (vendor, UOM, rate) |
| `POST` | `/purchase-list/raise-prs` | Roles 1,2,7 | Raise PRs from reviewed transactions |
| `GET` | `/purchase-list/shop/{token}` | **Public** | Fetch list details by token (no auth) |
| `POST` | `/purchase-list/shop/{token}/submit` | **Public** | Submit shopping transaction (no auth) |
