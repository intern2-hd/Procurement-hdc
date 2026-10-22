# Product Master Module

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The Product Master (also called PIM — Product Information Management) is the central catalog of everything Hair Drama buys, sells, or manufactures. Every other module in the system depends on this catalog: procurement raises PRs against SKUs defined here, production uses BOMs (Bill of Materials) defined here, and dashboards compute profitability from prices set here.

**URL prefix:** `/product-master`
**Access:** Roles 1, 2, 3, 4, 5, 7, 10 (full access to products); some sub-pages restricted to Roles 1, 2, 4, 7

---

## 2. Products Page

**URL:** `/product-master/products`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

### What It Shows

The full SKU catalog in a searchable, filterable grid or list view. Each product card/row shows:
- Product image
- SKU code and product name
- Brand and category
- Available stock
- ASP (Average Selling Price) and COP (Cost of Production/Purchase)
- Product type (Finished Goods, Raw Material, Packaging)

### Actions Available

| Action | Who Can | Description |
|---|---|---|
| Create Product | Roles 1, 2, 4, 7 | Add a new SKU with all attributes |
| Edit Product | Roles 1, 2, 4, 7 | Modify any product field |
| Upload Product Image | Roles 1, 2, 4, 7 | Attach product image (stored in Azure Blob Storage) |
| Print Label (Single) | Roles 1, 2, 4, 7 | Generate and print a single barcode label |
| Bulk Print Labels | Roles 1, 2, 4, 7 | Generate a PDF of multiple barcode labels in one go |
| Manage BOM | Roles 1, 2, 7 | Define Bill of Materials — link raw materials to a finished good |
| Set Preferred Vendors | Roles 1, 2, 7 | Assign preferred vendors for each product |
| Export to Excel | All with access | Download full SKU catalog as an Excel file |
| Bulk Upload | Roles 1, 7 | Import multiple products via Excel template |

### Product Form Fields

| Field | Description |
|---|---|
| Name | Full product name |
| SKU | Unique stock-keeping unit code |
| Category | Product category (from Categories lookup) |
| Sub-Category | Sub-category under the main category |
| Brand | Brand name (from Brands lookup) |
| Fabric | Fabric type (from Fabrics lookup) — if applicable |
| Size | Size label (from Sizes lookup) |
| HSN Code | Harmonized System of Nomenclature tax code |
| Product Type | `finished_goods`, `raw_material`, or `packaging` |
| Main Type | Classification tag for reporting purposes |
| ASP | Average Selling Price (₹) |
| COP | Cost of Production or Purchase (₹) |
| Max Stock | Target maximum inventory level |
| Available Stock | Current stock level (updated via Vinculum sync) |
| Value | Derived: `Available Stock × COP` |
| Utilization | Derived usage metric |

### Bill of Materials (BOM)

For manufactured/assembled products (finished goods), a BOM defines which raw materials are needed and in what quantity to produce one unit.

- **Create BOM:** Link raw materials to a finished good with a quantity per unit.
- **Use in Production:** Manufacturing plans pull BOM definitions to calculate total raw material requirements.
- **Use in Warehouse:** When a production task is completed, raw materials are deducted from inventory according to the BOM.

### Preferred Vendors

Each product can have one or more preferred vendors assigned. This data is used in the Combined Dashboard's "No. of Vendors" column and informs procurement decisions.

### Barcode Label Printing

The system generates PDF barcode labels via ReportLab on the backend.

- **Single label:** Opens a print dialog for one product.
- **Bulk print:** `POST /product/barcode/bulk-print` — accepts a list of product IDs and returns a multi-page PDF. Designed for printing shelf labels or product tags in bulk.

### Product Tagging

Products can be tagged with **collections** and **owners** using the `product_tags` and `tags` tables. These tags are used for filtering in the Dashboard and for assigning ownership for reporting purposes.

### Vinculum Stock Sync

The **Sync Live Stock** button on the Home Page triggers `OrderSkuService.syncVinculumStock()`, which updates `products.available_stock` from the Vinculum ERP. There is a 15-minute cooldown between syncs, and the last sync time is displayed as "Updated X minutes ago".

---

## 3. Product Master Sub-pages

All sub-pages follow a consistent pattern: a searchable table of lookup values with create and edit actions.

| Page | URL | What It Manages | Access |
|---|---|---|---|
| Categories | `/product-master/categories` | Top-level product categories | 1, 2, 4, 7 |
| Sub-categories | `/product-master/subcategories` | Sub-categories under categories | 1, 2, 4, 7 |
| Product Types | `/product-master/product-type` | Product type labels (Finished Goods, Raw Material, Packaging) | 1, 2, 4, 7 |
| Brands | `/product-master/brands` | Brand names | 1, 2, 4, 7 |
| Fabrics | `/product-master/fabrics` | Fabric type options | 1, 2, 4, 7 |
| Sizes | `/product-master/sizes` | Size options | 1, 2, 4, 7 |
| HSN Codes | `/product-master/hsn` | HSN tax classification codes | 1, 2, 4, 7 |
| RM Categories | `/product-master/rm-categories` | Raw material categories | 1, 2, 4, 7 |
| Raw Materials | `/product-master/raw-materials` | Raw material catalog entries | 1, 2, 4, 7 |

---

## 4. Key Database Tables

| Table | Purpose |
|---|---|
| `products` | Core SKU catalog — all product attributes |
| `product_daily_metrics` | Daily sales figures per product (drives DRR calculations in dashboards) |
| `product_preferred_vendors` | Preferred vendor assignments per product |
| `product_procurement_types` | Procurement type tags per product (Import, Local, etc.) |
| `product_tags` / `tags` | Collection and owner tagging |
| `ProductCategory` / `ProductSubCategory` | Category hierarchy |
| `ProductBrand` | Brand lookup |
| `ProductFabric` | Fabric type lookup |
| `ProductSize` | Size lookup |
| `HSN` | HSN code lookup |
| `ProductBOM` | Bill of Materials — raw material ↔ finished good mappings |

---

## 5. Workflow Diagram

```mermaid
graph TD
    A[Catalog Manager] --> B{New Item?}
    B -->|Yes| C[Define Taxonomies: HSN, Fabric, Size, Category]
    C --> D[Create Product / SKU]
    D --> E[Upload Product Image]
    D --> F[Set ASP, COP, Max Stock]
    D --> G{Manufactured?}
    G -->|Yes| H[Define BOM: Link Raw Materials + Quantities]
    G -->|No| I[Mark as Procured Item]
    H --> J[Assign Preferred Vendors]
    I --> J
    J --> K[Product ready for use in Procurement, Production, Dashboards]
    D --> L[Generate Barcode Label for Shelf / Tag]
```

---

## 6. API Reference — Product Master

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/product/` | All authenticated | Full product list |
| `POST` | `/product/` | 1,2,4,7 | Create new product |
| `PATCH` | `/product/` | 1,2,4,7 | Edit existing product |
| `POST` | `/product/image/` | 1,2,4,7 | Upload product image |
| `POST` | `/product/barcode/bulk-print` | 1,2,4,7 | Generate bulk barcode label PDF |
| `GET` | `/product/brand/` | All authenticated | All brands |
| `POST` | `/product/brand/` | 1,2,4,7 | Create brand |
| `GET` | `/product/category/` | All authenticated | All categories |
| `POST` | `/product/category/` | 1,2,4,7 | Create category |
| `GET` | `/product/category_sub/` | All authenticated | Sub-categories |
| `GET` | `/product/size/` | All authenticated | All sizes |
| `GET` | `/product/fabric/` | All authenticated | All fabrics |
| `GET` | `/product/hsn/` | All authenticated | All HSN codes |
| `GET` | `/product/procurement-type/` | All authenticated | Procurement type tags |
| `POST` | `/product/bombing` | 1,2,7 | Create or update BOM |
| `GET` | `/product/tag/` | All authenticated | Product tags |
| `GET` | `/product/classification/` | All authenticated | Product classifications |
| `POST` | `/project/orders/sync-vinculum-stock` | 1,7 | Trigger Vinculum stock sync |
| `GET` | `/project/orders/last-stock-upload-time` | All authenticated | Last stock sync timestamp |
