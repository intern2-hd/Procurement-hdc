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
