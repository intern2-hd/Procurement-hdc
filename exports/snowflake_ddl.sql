-- ============================================================================
-- Snowflake DDL for HDC Purchase-Goods Gate-Entry Data
-- Grain: One row per GRN line x QC batch
-- ============================================================================

CREATE OR REPLACE TABLE RAW_ERP_GATE_ENTRY_PURCHASE_CLOSED (
    -- Gate-entry
    gate_entry_no           VARCHAR(50)         NOT NULL,
    gate_entry_date         TIMESTAMP_TZ        NOT NULL,
    entry_type              VARCHAR(50)         NOT NULL,
    status                  VARCHAR(50)         NOT NULL,
    closed_at               TIMESTAMP_TZ,
    vehicle_no              VARCHAR(100),

    -- Invoice
    invoice_no              VARCHAR(100),
    invoice_date            DATE,
    invoice_amount_inr      NUMBER(18, 2),

    -- GRN
    grn_no                  VARCHAR(200),
    grn_date                DATE,

    -- Vendor
    vendor_code             VARCHAR(50),
    vendor_name             VARCHAR(255),
    vendor_gstin            VARCHAR(50),

    -- PO header
    po_no                   VARCHAR(100),
    po_date                 DATE,
    po_status               VARCHAR(50),

    -- PO line
    po_line_no              NUMBER(38, 0),
    po_qty                  NUMBER(18, 3),
    po_rate_inr             NUMBER(18, 2),
    po_line_amount_inr      NUMBER(18, 2),

    -- SKU
    sku_code                VARCHAR(100)        NOT NULL,
    sku_name                VARCHAR(255),
    uom                     VARCHAR(50),
    hsn_code                VARCHAR(50),

    -- Received
    received_qty            NUMBER(18, 3)       NOT NULL,
    invoice_qty             NUMBER(18, 3),
    invoice_rate_inr        NUMBER(18, 2),
    gst_pct                 NUMBER(5, 2),
    line_total_inr          NUMBER(18, 2),

    -- QC batch
    batch_no                VARCHAR(100),
    qc_status               VARCHAR(50)         DEFAULT 'NOT_INSPECTED',
    qc_date                 TIMESTAMP_TZ,
    qc_inspector            VARCHAR(255),
    sample_qty              NUMBER(18, 3),
    passed_qty              NUMBER(18, 3),
    failed_qty              NUMBER(18, 3),
    pending_qty             NUMBER(18, 3),
    rejection_reason        VARCHAR(1000),
    accepted_qty_to_stock   NUMBER(18, 3),

    -- Audit Metadata
    dw_loaded_at            TIMESTAMP_TZ        DEFAULT CURRENT_TIMESTAMP()
);

-- Comments for Data Governance
COMMENT ON TABLE RAW_ERP_GATE_ENTRY_PURCHASE_CLOSED IS 'Closed Purchase-Goods Gate-Entries extract with Invoices, GRNs, POs, SKUs and QC Batches';
COMMENT ON COLUMN RAW_ERP_GATE_ENTRY_PURCHASE_CLOSED.gate_entry_no IS 'ERP sequence number for gate entry';
COMMENT ON COLUMN RAW_ERP_GATE_ENTRY_PURCHASE_CLOSED.invoice_amount_inr IS 'Header invoice total in INR';
COMMENT ON COLUMN RAW_ERP_GATE_ENTRY_PURCHASE_CLOSED.line_total_inr IS 'Received SKU line total in INR (received_qty * invoice_rate_inr)';
COMMENT ON COLUMN RAW_ERP_GATE_ENTRY_PURCHASE_CLOSED.qc_status IS 'Quality inspection outcome status or NOT_INSPECTED';
