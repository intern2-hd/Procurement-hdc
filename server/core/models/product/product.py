import enum
from core import db
from core.libs import helpers
from core.models.product.hsn import hsnCode
from core.models.user.user import User
from sqlalchemy.ext.associationproxy import association_proxy
from sqlalchemy import text, select, and_


class TypeEnum(enum.Enum):
    finished_goods = "Finished Goods"
    raw_material = "Raw Material"
    packaging = "Packaging"
    semi_finished = "Semi Finished"


from .category.category import productCategory, RawMaterialCategory
from .category.sub_category import productSubCategory
from .classification import Classification
from .size import Size


def _safe_image_url(url):
    from core.libs.azure_blob import get_sas_url

    return get_sas_url(url, is_image=True) if url else None


class ProductStatusEnum(enum.Enum):
    active = "Active"
    inactive = "Inactive"
    discontinued = "Discontinued"


class ProductValueEnum(str, enum.Enum):
    HIGH = "HIGH"
    LOW = "LOW"


class ProductUtilizationEnum(str, enum.Enum):
    HIGH = "HIGH"
    LOW = "LOW"


class ProcurementType(db.Model):
    __tablename__ = "procurement_types"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    name = db.Column(db.String(100), unique=True, nullable=False)

    @classmethod
    def get_by_name(cls, name):
        return cls.query.filter(cls.name == name).first()


class ProductProcurementType(db.Model):
    __tablename__ = "product_procurement_types"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    product_id = db.Column(
        db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), index=True
    )
    procurement_type_id = db.Column(
        db.Integer,
        db.ForeignKey("procurement_types.id", ondelete="CASCADE"),
        index=True,
    )
    added_on = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    product = db.relationship("Product", back_populates="procurement_type_links")
    procurement_type = db.relationship("ProcurementType", backref="product_links")

    __table_args__ = (
        db.UniqueConstraint(
            "product_id", "procurement_type_id", name="unique_product_procurement_type"
        ),
    )

    @classmethod
    def get_by_procurement_type(cls, procurement_type_id):
        """Retrives m2m relations with procurement_type_id"""
        return cls.query.filter(cls.procurement_type_id == procurement_type_id).all()


class ProductPackaging(db.Model):
    __tablename__ = "product_packaging"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # The main product being sold (Finished Good)
    parent_product_id = db.Column(
        db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), index=True
    )

    # The packaging item (the SKU with type='packaging')
    packaging_sku_id = db.Column(
        db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), index=True
    )

    # Channel can be a String (Amazon, Shopify) or a ForeignKey to a Channels table
    channel = db.Column(db.String(100), nullable=False, index=True)

    # How many units of this packaging SKU are needed
    quantity = db.Column(db.Float, nullable=False, default=1.0)

    added_on = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    # Relationships
    parent_product = db.relationship(
        "Product",
        foreign_keys=[parent_product_id],
        back_populates="packaging_materials",
    )
    packaging_item = db.relationship("Product", foreign_keys=[packaging_sku_id])

    __table_args__ = (
        db.UniqueConstraint(
            "parent_product_id",
            "packaging_sku_id",
            "channel",
            name="unique_parent_packaging_channel",
        ),
    )


class ProductFabric(db.Model):
    __tablename__ = "product_fabrics"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"))
    fabric_id = db.Column(db.Integer, db.ForeignKey("fabrics.id"))
    added_on = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    product = db.relationship("Product", back_populates="fabric_links")
    fabric = db.relationship("Fabric", back_populates="product_links")

    @classmethod
    def get_by_product(cls, product_id):
        """Retrieves the fabrics by its id."""
        return cls.query.filter(cls.product_id == product_id).all()

    @classmethod
    def get_by_fabric(cls, fabric_id):
        """Retrives m2m relations with fabricid"""
        return cls.query.filter(cls.fabric_id == fabric_id).all()


class ProductTag(db.Model):
    __tablename__ = "product_tags"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    product_id = db.Column(
        db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), index=True
    )
    tag_id = db.Column(
        db.Integer, db.ForeignKey("tags.id", ondelete="CASCADE"), index=True
    )
    added_on = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    product = db.relationship("Product", back_populates="tag_links")
    tag = db.relationship("Tag", back_populates="product_links")

    @classmethod
    def get_by_tags(cls, tag_id):
        """Retrives m2m relations with fabricid"""
        return cls.query.filter(cls.tag_id == tag_id).all()


class ProductPreferredVendor(db.Model):
    __tablename__ = "product_preferred_vendors"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"))
    vendor_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="CASCADE")
    )  # Assuming vendors are in the 'users' table
    added_on = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    product = db.relationship("Product", back_populates="preferred_vendor_links")
    vendor = db.relationship("User", back_populates="preferred_product_links")

    __table_args__ = (
        db.UniqueConstraint(
            "product_id", "vendor_id", name="unique_product_vendor_pair"
        ),
    )


class Product(db.Model):
    __tablename__ = "products"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    sku = db.Column(db.String(50), unique=True, nullable=False, index=True)
    name = db.Column(db.String(1000), nullable=True)
    image_url = db.Column(db.String(5000), nullable=True)  # not null

    # ---------------- TECHPACK PDF ----------------
    techpack_pdf_url = db.Column(db.String(500), nullable=True)
    techpack_pdf_filename = db.Column(db.String(300), nullable=True)
    techpack_pdf_onedrive_id = db.Column(db.String(200), nullable=True)

    description = db.Column(db.String(2000), nullable=True)
    remark = db.Column(db.String(2000), nullable=True)

    is_bundle = db.Column(db.Boolean, nullable=False, default=False, index=True)
    requires_barcode_sku = db.Column(
        db.Boolean, default=True, server_default=text("true")
    )
    requires_dimensions = db.Column(
        db.Boolean, default=True, server_default=text("true")
    )

    is_kid = db.Column(db.Boolean, nullable=False, default=False, index=True)
    classification = db.Column(
        db.Integer, db.ForeignKey(Classification.id), nullable=True
    )

    category = db.Column(
        db.Integer,
        db.ForeignKey(productCategory.id, ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    main_product_type_id = db.Column(
        db.Integer,
        db.ForeignKey("main_product_types.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    main_product_type = db.relationship(
        "MainProductType", foreign_keys=[main_product_type_id]
    )

    npd_project_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_projects.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    npd_ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tickets.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    sub_category = db.Column(
        db.Integer,
        db.ForeignKey(productSubCategory.id, ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    rm_category_id = db.Column(
        db.Integer,
        db.ForeignKey(RawMaterialCategory.id, ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    # Relationship for easy access
    rm_category = db.relationship("RawMaterialCategory", foreign_keys=[rm_category_id])

    barcode = db.Column(db.String(20), unique=True, nullable=True, index=True)
    fnsku = db.Column(db.String(50), unique=True, nullable=True)
    asin = db.Column(db.String(50), unique=True, nullable=True)
    blinkit_item_code = db.Column(
        db.String(100), nullable=True, unique=True, index=True
    )

    swiggy_item_code = db.Column(db.String(100), nullable=True, unique=True, index=True)

    myntra_sjit_style_id = db.Column(
        db.String(100), nullable=True, unique=True, index=True
    )

    myntra_style_id = db.Column(db.String(50), unique=True, nullable=True)
    nykaa_style_id = db.Column(db.String(50), unique=True, nullable=True)
    nykaa_fashion_style_id = db.Column(db.String(50), unique=True, nullable=True)
    bin = db.Column(db.String(100), nullable=True, index=True)
    sales_owner_id = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )
    sales_owner = db.relationship("User", foreign_keys=[sales_owner_id])

    # Many2many relationships remain unchanged
    fabric_links = db.relationship(
        "ProductFabric", back_populates="product", cascade="all, delete-orphan"
    )
    fabrics = association_proxy("fabric_links", "fabric")

    tag_links = db.relationship(
        "ProductTag", back_populates="product", cascade="all, delete-orphan"
    )
    tags = association_proxy("tag_links", "tag")
    preferred_vendor_links = db.relationship(
        "ProductPreferredVendor", back_populates="product", cascade="all, delete-orphan"
    )
    preferred_vendors = association_proxy("preferred_vendor_links", "vendor")

    procurement_type_links = db.relationship(
        "ProductProcurementType", back_populates="product", cascade="all, delete-orphan"
    )
    procurement_types = association_proxy("procurement_type_links", "procurement_type")

    packaging_materials = db.relationship(
        "ProductPackaging",
        foreign_keys=[ProductPackaging.parent_product_id],
        back_populates="parent_product",
        cascade="all, delete-orphan",
    )

    color = db.Column(db.String(100), nullable=True)
    size = db.Column(db.Integer, db.ForeignKey(Size.id), nullable=True)
    hsn = db.Column(db.Integer, db.ForeignKey(hsnCode.id), nullable=True, index=True)

    mrp = db.Column(db.Float, nullable=True)
    cop = db.Column(db.Float, nullable=True)
    calculated_mrp = db.Column(db.Float, nullable=True)
    landing_price = db.Column(db.Float, nullable=True)
    cogs = db.Column(db.Float, nullable=True)
    asp = db.Column(db.Float, nullable=True)

    # Cost Breakdown Fields (Raw Material & Packaging)
    purchase_unit_rate = db.Column(db.Float, nullable=True, default=0.0)
    purchase_gst_pct = db.Column(db.Float, nullable=True, default=18.0)
    shipping_unit_rate = db.Column(db.Float, nullable=True, default=0.0)
    shipping_gst_pct = db.Column(db.Float, nullable=True, default=18.0)
    labor_unit_rate = db.Column(db.Float, nullable=True, default=0.0)
    labor_gst_pct = db.Column(db.Float, nullable=True, default=18.0)

    unit_of_measure = db.Column(db.String(100), nullable=True)
    material = db.Column(db.String(255), nullable=True)
    weight = db.Column(db.Float, nullable=True)
    height_dimension = db.Column(db.Float, nullable=True)
    width_dimension = db.Column(db.Float, nullable=True)
    length_dimension = db.Column(db.Float, nullable=True)

    vendor_lead_time = db.Column(db.Float, nullable=True)
    moq = db.Column(db.Integer, nullable=True)
    min_batch_qty = db.Column(db.Integer, nullable=True, server_default=text("1"))

    competitor_price = db.Column(db.Float, nullable=True)
    min_launch_qty = db.Column(db.Integer, nullable=True)

    # Optional: If production must always be in multiples of the batch (e.g., 7, 14, 21)
    is_batch_multiple_only = db.Column(
        db.Boolean, default=False, server_default=text("false")
    )

    status = db.Column(db.Enum(ProductStatusEnum), nullable=True)
    type = db.Column(db.Enum(TypeEnum), nullable=True, index=True)
    value = db.Column(
        db.Enum(ProductValueEnum),
        nullable=True,
        server_default=ProductValueEnum.LOW.name,
        index=True,
    )
    utilization = db.Column(
        db.Enum(ProductUtilizationEnum),
        nullable=True,
        server_default=ProductUtilizationEnum.LOW.name,
        index=True,
    )
    min_stock = db.Column(db.Integer, nullable=True, server_default=text("5"))
    max_stock = db.Column(db.Integer, nullable=True, server_default=text("10"))
    available_stock = db.Column(db.Integer, nullable=True, server_default=text("0"))
    daily_run_rate = db.Column(db.Float, nullable=True, server_default=text("0.0"))
    stock_updated_at = db.Column(db.DateTime(timezone=True), nullable=True)

    rawmaterial_type = db.Column(db.String(100), nullable=True)
    rawmaterial_size = db.Column(db.String(100), nullable=True)

    shape_design = db.Column(db.String(100), nullable=True)
    rm_bin = db.Column(db.String(100), nullable=True)
    rm_delhi_bin = db.Column(db.String(101), nullable=True)

    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=True,
    )

    created_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    # NEW: Toggle for BOM requirement in procure
    has_bom = db.Column(
        db.Boolean, default=False, server_default=text("false"), index=True
    )

    is_bom_approved = db.Column(db.Boolean, default=False)
    bom_approved_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    bom_approved_at = db.Column(db.DateTime(timezone=True), nullable=True)

    is_product_approved = db.Column(
        db.Boolean, default=False, server_default=text("false")
    )
    approved_by_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approved_at = db.Column(db.DateTime(timezone=True), nullable=True)

    product_approved_by = db.relationship("User", foreign_keys=[approved_by_id])

    final_image_url = db.Column(db.Text, nullable=True)
    created_in_vinculum = db.Column(
        db.Boolean, default=False, server_default=text("false")
    )
    created_in_tally = db.Column(
        db.Boolean, default=False, server_default=text("false")
    )

    # tall Bom approval details for easy access in UI and reports
    is_bom_updated_tally = db.Column(db.Boolean, default=False)
    bom_updated_tally_by = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=True
    )
    bom_updated_tally_at = db.Column(db.DateTime(timezone=True), nullable=True)

    approved_by_user = db.relationship("User", foreign_keys=[bom_approved_by])
    tally_author = db.relationship("User", foreign_keys=[bom_updated_tally_by])

    is_barcode_downloaded = db.Column(
        db.Boolean, default=False, server_default=text("false"), index=True
    )

    @classmethod
    def get_by_id(cls, _id):
        """Retrieves the product by its id."""
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_by_sku(cls, sku):
        """Retrives the products based on sku."""
        return cls.query.filter(cls.sku == sku).first()

    @classmethod
    def get_by_barcode(cls, barcode):
        """Retrives the products based on barcode."""
        return cls.query.filter(cls.barcode == barcode).first()

    @classmethod
    def get_all(cls):
        """Retrives all the products."""
        return cls.query.all()

    @classmethod
    def filter(cls, *criterion):
        """Retrieves the product by the given query criterion."""
        db_query = db.session.query(cls)
        return db_query.filter(*criterion)

    @classmethod
    def get_all_sku_uom_fast(cls, assembling_only=False):
        """
        Fastest product fetch:
        - Column-only select
        - Core execution
        - Dict output (API ready)

        assembling_only=True restricts the result to SKUs eligible for the
        Assembling (WH-Packaging) ticket flow: finished goods, bundles, with
        an approved BOM, and currently active.
        """
        stmt = select(
            cls.id,
            cls.sku,
            cls.unit_of_measure,
            cls.image_url,
            cls.available_stock,
            cls.daily_run_rate,
            cls.max_stock,
            cls.vendor_lead_time,
            cls.value,
            cls.utilization,
            cls.blinkit_item_code,
            cls.myntra_sjit_style_id,
            cls.category,
            cls.barcode,
            cls.name,
            cls.mrp,
            cls.bin,
            cls.min_batch_qty,
            cls.type,
            cls.is_bundle,
            cls.has_bom,
            cls.is_bom_approved,
            cls.status,
            cls.cop,
            cls.color,
            cls.landing_price,
            cls.purchase_unit_rate,
            cls.purchase_gst_pct,
            cls.shipping_unit_rate,
            cls.shipping_gst_pct,
            cls.labor_unit_rate,
            cls.labor_gst_pct,
            cls.npd_ticket_id,
        ).where(
            ((cls.is_product_approved == True) | (cls.type != TypeEnum.finished_goods))
            & ((cls.status != ProductStatusEnum.discontinued) | (cls.status.is_(None)))
        )

        if assembling_only:
            stmt = stmt.where(
                cls.type == TypeEnum.finished_goods,
                cls.is_bundle == True,
                cls.has_bom == True,
                cls.status == ProductStatusEnum.active,
            )

        # Fixed typo: changed 'excute' to 'execute'
        rows = db.session.execute(stmt).all()

        return [
            {
                "id": r.id,
                "sku": r.sku,
                "unit_of_measure": r.unit_of_measure,
                "image_url": _safe_image_url(r.image_url),
                "available_stock": r.available_stock,
                "drr": float(r.daily_run_rate or 0),
                "max_stock": r.max_stock or 0,
                "lead_time": r.vendor_lead_time or 14,
                "value_tag": r.value,
                "utilization_tag": r.utilization,
                "blinkit_item_code": r.blinkit_item_code,
                "myntra_sjit_style_id": r.myntra_sjit_style_id,
                "category": r.category,
                "barcode": r.barcode,  # Fixed: changed comma to colon
                "bin": r.bin,
                "mrp": float(r.mrp or 0),
                "name": r.name,
                "min_batch_qty": r.min_batch_qty,
                "type": r.type.value if r.type else None,
                "is_bundle": r.is_bundle,
                "has_bom": r.has_bom,
                "is_bom_approved": (
                    bool(r.is_bom_approved) if r.is_bom_approved is not None else False
                ),
                "status": r.status.value if r.status else None,
                "cop": float(r.cop or 0),
                "color": r.color,
                "landing_price": float(r.landing_price or 0),
                "purchase_unit_rate": float(r.purchase_unit_rate or 0),
                "purchase_gst_pct": float(r.purchase_gst_pct) if r.purchase_gst_pct is not None else 0.0,
                "shipping_unit_rate": float(r.shipping_unit_rate or 0),
                "shipping_gst_pct": float(r.shipping_gst_pct) if r.shipping_gst_pct is not None else 0.0,
                "labor_unit_rate": float(r.labor_unit_rate or 0),
                "labor_gst_pct": float(r.labor_gst_pct) if r.labor_gst_pct is not None else 0.0,
                "npd_ticket_id": r.npd_ticket_id,
            }
            for r in rows
        ]

    @classmethod
    def get_raw_materials_fast(cls, category_id):
        import re

        """Fast fetch for RM list and sequence calculation."""
        # We only select the columns needed for the Raw Material list view
        stmt = select(
            cls.id,
            cls.sku,
            cls.name,
            cls.unit_of_measure,
            cls.image_url,
            cls.cop,
            cls.color,
            cls.available_stock,
            cls.rawmaterial_size,
            cls.rawmaterial_type,
            cls.shape_design,
            cls.rm_bin,
            cls.rm_delhi_bin,
            cls.purchase_unit_rate,
            cls.purchase_gst_pct,
            cls.shipping_unit_rate,
            cls.shipping_gst_pct,
            cls.labor_unit_rate,
            cls.labor_gst_pct,
            cls.npd_ticket_id,
        ).where(
            and_(cls.type == TypeEnum.raw_material, cls.rm_category_id == category_id)
        )

        rows = db.session.execute(stmt).all()

        products = []
        highest_num = 0

        for r in rows:
            products.append(
                {
                    "id": r.id,
                    "sku": r.sku,
                    "name": r.name,
                    "unit_of_measure": r.unit_of_measure,
                    "image_url": _safe_image_url(r.image_url),
                    "cop": r.cop or 0,
                    "color": r.color,
                    "available_stock": r.available_stock or 0,
                    "rawmaterial_size": r.rawmaterial_size,
                    "rawmaterial_type": r.rawmaterial_type,
                    "shape_design": r.shape_design,
                    "rm_bin": r.rm_bin,
                    "rm_delhi_bin": r.rm_delhi_bin,
                    "purchase_unit_rate": float(r.purchase_unit_rate or 0),
                    "purchase_gst_pct": float(r.purchase_gst_pct) if r.purchase_gst_pct is not None else 0.0,
                    "shipping_unit_rate": float(r.shipping_unit_rate or 0),
                    "shipping_gst_pct": float(r.shipping_gst_pct) if r.shipping_gst_pct is not None else 0.0,
                    "labor_unit_rate": float(r.labor_unit_rate or 0),
                    "labor_gst_pct": float(r.labor_gst_pct) if r.labor_gst_pct is not None else 0.0,
                    "npd_ticket_id": r.npd_ticket_id,
                }
            )

            # Calculate sequence while we are already looping through the data
            # Extracts digits from the end of the SKU (e.g., 'STONE016' -> 16)
            match = re.search(r"(\d+)$", r.sku)
            if match:
                val = int(match.group(1))
                if val > highest_num:
                    highest_num = val

        return {"products": products, "next_sequence": str(highest_num + 1).zfill(3)}

    @classmethod
    def get_existing_skus(cls, skus: list[str]) -> set[str]:
        """Returns a set of existing SKUs from the provided list."""
        results = db.session.query(cls.sku).filter(cls.sku.in_(skus)).all()
        return set(sku for (sku,) in results)

    @classmethod
    def get_bombing_skus(cls, is_bundle=False):
        """
        Retrieves id, sku, and unit_of_measure of all products.
        This method is specifically for the product bombing feature.
        """
        query = db.session.query(
            cls.id, cls.sku, cls.name, cls.unit_of_measure, cls.image_url, cls.type
        )
        if is_bundle:
            query = query.filter(cls.is_product_approved == True)

        return query.all()

    @classmethod
    def get_type_by_skus(cls, skus: list[str]) -> dict[str, TypeEnum]:
        """
        Retrieves the product type for a list of SKUs.

        Args:
            skus: A list of SKUs to look up.

        Returns:
            A dictionary mapping SKU to its TypeEnum (e.g., {'A123': TypeEnum.finished_goods}).
        """
        if not skus:
            return {}

        results = db.session.query(cls.sku, cls.type).filter(cls.sku.in_(skus)).all()

        # Convert the list of tuples [('sku1', TypeEnum.finished_goods), ...]
        # into a dictionary for easy lookup
        return {sku: product_type for sku, product_type in results}
