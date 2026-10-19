-- ============================================================================
-- Snowflake DDL for HDC Purchase-Goods Gate-Entry Data (Enhanced)
-- Grain: One row per GRN line x QC batch
-- ============================================================================

CREATE OR REPLACE TABLE RAW_ERP_GATE_ENTRY_PURCHASE_CLOSED (
    -- 1. Gate Entry
    gate_entry_no               VARCHAR(50)         NOT NULL,
    gate_entry_date             TIMESTAMP_TZ        NOT NULL,
    entry_type                  VARCHAR(50)         NOT NULL,
    status                      VARCHAR(50)         NOT NULL,
    closed_at                   TIMESTAMP_TZ,
    vehicle_no                  VARCHAR(100),

    -- 2. Vendor
    vendor_code                 VARCHAR(50),
    vendor_name                 VARCHAR(255),
    vendor_gstin                VARCHAR(50),

    -- 3. PO Details
    po_no                       VARCHAR(100),
    po_date                     DATE,
    po_status                   VARCHAR(50),
    po_payment_terms            VARCHAR(200),
    po_line_no                  NUMBER(38, 0),
    po_sku_code                 VARCHAR(100),
    po_sku_name                 VARCHAR(255),
    po_qty                      NUMBER(18, 3),
    po_rate_inr                 NUMBER(18, 2),
    po_line_taxable_amt_inr     NUMBER(18, 2),
    po_tax_pct                  NUMBER(5, 2),
    po_line_tax_amt_inr         NUMBER(18, 2),
    po_line_total_amt_inr       NUMBER(18, 2),
    po_header_total_amt_inr     NUMBER(18, 2),

    -- 4. GRN Details
    grn_no                      VARCHAR(200),
    grn_date                    DATE,
    grn_sku_code                VARCHAR(100),
    grn_sku_name                VARCHAR(255),
    uom                         VARCHAR(50),
    hsn_code                    VARCHAR(50),
    grn_received_qty            NUMBER(18, 3),
    grn_rate_inr                NUMBER(18, 2),
    grn_line_taxable_amt_inr    NUMBER(18, 2),
    grn_tax_pct                 NUMBER(5, 2),
    grn_tax_amt_inr             NUMBER(18, 2),
    grn_line_total_amt_inr      NUMBER(18, 2),
    grn_header_total_amt_inr    NUMBER(18, 2),

    -- 5. Additional Charges
    additional_charges_inr      NUMBER(18, 2),
    additional_charges_remarks  VARCHAR(500),

    -- 6. Invoice Details
    invoice_no                  VARCHAR(100),
    invoice_date                DATE,
    invoice_amount_inr          NUMBER(18, 2),
    invoice_qty                 NUMBER(18, 3),
    invoice_rate_inr            NUMBER(18, 2),
    invoice_file_name           VARCHAR(1000),
    invoice_file_url            VARCHAR(4000),
    invoice_download_url        VARCHAR(4000),

    -- 7. QC Batch Inspection
    batch_no                    VARCHAR(100),
    qc_status                   VARCHAR(50)         DEFAULT 'NOT_INSPECTED',
    qc_date                     TIMESTAMP_TZ,
    qc_inspector                VARCHAR(255),
    sample_qty                  NUMBER(18, 3),
    passed_qty                  NUMBER(18, 3),
    failed_qty                  NUMBER(18, 3),
    pending_qty                 NUMBER(18, 3),
    rejection_reason            VARCHAR(1000),
    accepted_qty_to_stock       NUMBER(18, 3),

    -- Metadata
    _loaded_at                  TIMESTAMP_NTZ       DEFAULT CURRENT_TIMESTAMP()
);

-- Copy command for Snowflake staging
-- COPY INTO RAW_ERP_GATE_ENTRY_PURCHASE_CLOSED
-- FROM @YOUR_S3_OR_AZURE_STAGE/gate_entry_purchase_closed_20261012.csv
-- FILE_FORMAT = (TYPE = CSV FIELD_OPTIONALLY_ENCLOSED_BY = '"' SKIP_HEADER = 1);
