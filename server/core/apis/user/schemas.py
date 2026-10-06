from core import ma
from core.models.user.role import Role
from core.models.user.user import User


class RoleSchema(ma.SQLAlchemySchema):
    class Meta:
        model = Role
        load_instance = True

    id = ma.auto_field()
    role = ma.auto_field()


# import these for creating db dumps
role_schema = RoleSchema()
roles_schema = RoleSchema(many=True)


class userSchema(ma.SQLAlchemySchema):
    class Meta:
        model = User
        load_instance = True

    id = ma.auto_field()
    email = ma.auto_field()
    name = ma.auto_field()
    phone_number = ma.auto_field()
    role = ma.auto_field()
    status = ma.auto_field()
    is_super_admin = ma.auto_field()
    payment_mode = ma.auto_field()
    bene_account_name = ma.auto_field()
    bene_account_no = ma.auto_field()
    bene_ifsc = ma.auto_field()
    created_at = ma.auto_field()
    updated_at = ma.auto_field()


# import these for creating db dumps
user_schema = userSchema()
users_schema = userSchema(many=True)
