from core import db
from core.libs import helpers
from core.models.user.user import User
from sqlalchemy import func, extract
import calendar


class MRDepartment(db.Model):
    __tablename__ = "mr_departments"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    name = db.Column(db.String(100), nullable=False, unique=True, index=True)
    created_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the MR Department from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_name(cls, name):
        """Retrieves the MR Department from its name."""
        return cls.query.filter(cls.name == name).first()

    @classmethod
    def get_all(cls):
        return cls.query.all()

    @classmethod
    def get_department_spending_report(cls, year: int):
        from core.models.procurement.mr import MR
        from core.models.procurement.amount_bifurcation import AmountBifurcation

        """
        Generates a department-wise monthly spending report for the given year.
        Joins Department -> MR -> AmountBifurcation
        """

        # 1. The main query
        # This joins the three tables, filters by year, and groups by department & month
        query = (
            db.session.query(
                cls.name,  # MRDepartment.name
                extract("month", AmountBifurcation.month).label("month_number"),
                func.sum(AmountBifurcation.amount).label("total_amount"),
            )
            .join(MR, MR.department == cls.id)  # Join MRDepartment -> MR
            .join(
                AmountBifurcation, AmountBifurcation.mrid == MR.id
            )  # Join MR -> AmountBifurcation
            .filter(extract("year", AmountBifurcation.month) == year)
            .group_by(cls.name, extract("month", AmountBifurcation.month))
            .order_by(cls.name, extract("month", AmountBifurcation.month))
        )

        results = query.all()

        # 2. Pivot the data (transform rows into columns)
        # We use calendar.month_abbr[i] to get short names like 'Jan', 'Feb'
        month_names = [calendar.month_abbr[i].lower() for i in range(1, 13)]
        departments_report = {}

        for department_name, month_number, total_amount in results:
            # If this is the first time we see this department, initialize its entry
            if department_name not in departments_report:
                departments_report[department_name] = {
                    "department": department_name,
                    "monthly_totals": {month: 0 for month in month_names},
                    "year_total": 0,
                }

            # Get the month name (e.g., 'jan', 'feb')
            # Ensure month_number is an int for the calendar.month_abbr index
            month_name = calendar.month_abbr[int(month_number)].lower()

            # Assign the amount to the correct month
            departments_report[department_name]["monthly_totals"][month_name] = float(
                total_amount
            )

            # Add to the department's total for the year
            departments_report[department_name]["year_total"] += float(total_amount)

        # 3. Convert the dictionary to a list, which is what the frontend table expects
        return list(departments_report.values())

    @classmethod
    def get_department_spending_details(
        cls, year: int, month_number: int, department_name: str
    ):
        """
        Gets the individual MR/AmountBifurcation records that make up
        a single cell in the spending report.
        """
        # --- Imports needed for this function ---
        from core.models.procurement.mr import MR
        from core.models.procurement.amount_bifurcation import AmountBifurcation
        from core.models.procurement.mr_type import MRType
        from core.models.user.user import User
        from sqlalchemy.orm import aliased

        # We already have `extract` and `func` from the top-level imports

        try:
            # We need to join User twice (for owner and vendor),
            # so we create aliases.
            Owner = aliased(User)
            Vendor = aliased(User)

            query = (
                db.session.query(
                    MR.id.label("mr_id"),
                    MR.po_number,
                    Owner.email.label("owner_name"),
                    MR.date,
                    MRType.name.label("type_name"),
                    MR.details,
                    Vendor.name.label("vendor_name"),
                    AmountBifurcation.month.label("bifurcation_month"),
                    AmountBifurcation.amount.label("bifurcation_amount"),
                    MR.total_amount,
                )
                .select_from(AmountBifurcation)
                .join(MR, AmountBifurcation.mrid == MR.id)
                .join(cls, MR.department == cls.id)
                .join(Owner, MR.owner == Owner.id)
                .join(Vendor, MR.vendor_code == Vendor.id)
                .join(MRType, MR.type == MRType.id)
                .filter(
                    extract("year", AmountBifurcation.month) == year,
                    extract("month", AmountBifurcation.month) == month_number,
                    cls.name == department_name,
                )
                .order_by(AmountBifurcation.amount.desc())
            )

            results = query.all()

            # Convert the list of Row objects into a list of dictionaries
            # This is easy for the frontend to use.
            data = [
                {
                    "mr_id": r.mr_id,
                    "po_number": r.po_number,
                    "owner_name": r.owner_name.split("@")[0],
                    # Format date as string
                    "date": r.date.strftime("%Y-%m-%d"),
                    "type_name": r.type_name,
                    "details": r.details,
                    "vendor_name": r.vendor_name,
                    # Format date as string
                    "bifurcation_month": r.bifurcation_month.strftime("%Y-%m-%d"),
                    # Convert Decimal to float
                    "bifurcation_amount": float(r.bifurcation_amount),
                    "total_amount": float(r.total_amount),
                }
                for r in results
            ]
            return data

        except Exception as e:
            # Handle any potential errors
            print(f"Error in get_department_spending_details: {e}")
            return None  # Or raise the exception
