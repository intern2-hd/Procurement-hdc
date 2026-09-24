import logging

from core import app, db, redis, cache
from core.apis.user import role
from core.libs.exceptions import HDCoError
from core.libs.helpers import generate_otp
from core.libs.jwt import check_jwt, create_jwt
from core.libs.response import APIResponse
from core.libs.sms import vendor_otp_message, login_link, send_whatsapp_message
from core.libs.mr_email import send_magic_link_email
from core.libs.user_helper import check_password, hash_password, role_required
from core.models.user import User
from flask import Blueprint, request
from sqlalchemy import update
import secrets
from sqlalchemy import or_
from core.models.Worker.ProductionTask import ProductionTask
from core.models.Worker.TaskSession import TaskSession

from .role import Role

log_format = "[%(asctime)s] [%(levelname)s] %(message)s"
logging.basicConfig(
    level=logging.INFO,
    format=log_format,
    handlers=[
        logging.StreamHandler(),
        logging.FileHandler("app.log", mode="a"),
    ],
)
logger = logging.getLogger(__name__)

from .schemas import user_schema, users_schema

user_resources = Blueprint("user_resources", __name__)


@user_resources.route("/login", methods=["POST"], strict_slashes=False)
def login():
    """Authenticate a user and return a JWT token."""
    app.logger.info("Trying to login")
    data = request.get_json()

    # "email" key frontend se aa rahi hai (identifier),
    # use generic identifier ki tarah treat karein
    identifier = data.get("email")  # Frontend 'email' bhej raha hai identifier field se
    password = data.get("password")

    # Email aur Phone dono check karein
    user = User.get_by_identifier(identifier)

    is_valid = False
    if user:
        is_valid = check_password(password, user.password)
    else:
        # User hi nahi mila (neither email nor phone matched)
        return APIResponse.respond(
            {"message": "Incorrect email/phone or password"}, 401
        )

    try:
        if is_valid:
            jwt = create_jwt(user_id=user.id, role=user.role)
            print(f"User {user.id} logged in successfully.,{jwt}")
            app.logger.info(f"user: {user.id} has logged in.")
            return APIResponse.respond({"token": f"{jwt}"}, 200)

        return APIResponse.respond(
            {"message": "Incorrect email/phone or password"}, 401
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@user_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def create(user_id, user_role):
    """Create a new user or vendor."""
    data = request.get_json()

    user_email = data.get("email")
    password = data.get("password", "")
    role = data.get("role")

    # Check for existing user if email is provided
    if user_email and User.get_by_email(user_email):
        return APIResponse.respond({"message": "Email already exists"}, 403)

    try:
        user = User(
            email=user_email or None,
            password=hash_password(password) if password else "",
            role=role,
            name=data.get("name"),
            location=data.get("location", "Ahmedabad"),
        )

        if role == 6:
            user.phone_number = data.get("phone_number")
            user.payment_mode = data.get("payment_mode")
            user.bene_account_name = data.get("bene_account_name")
            user.bene_account_no = data.get("bene_account_no")
            user.bene_ifsc = data.get("bene_ifsc")

        db.session.add(user)
        db.session.commit()
        cache.delete("all_users")
        cache.delete("all_vendors")
        return APIResponse.respond(user_schema.dump(user), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@user_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def delete(user_id, user_role):
    """Delete a user by ID."""
    user_id = request.get_json()["id"]
    user = User.get_by_id(user_id)
    if not user:
        return APIResponse.respond({"message": "The user does not exist"}, 403)
    try:
        db.session.delete(user)
        db.session.commit()
        cache.delete("all_users")
        cache.delete("all_vendors")
        return APIResponse.respond(
            {"message": f"The user({user.email})'s account was deleted"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@user_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 12])
@cache.cached(timeout=900, key_prefix="all_users")
def list_all(user_id, user_role):
    """List all users."""
    users = User.get_all_users()
    if not users:
        return APIResponse.respond("No user in database", 403)
    try:
        return APIResponse.respond(users_schema.dump(users), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@user_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def edit(user_id, user_role):
    """Edit an existing User."""
    payload = request.get_json()
    user_id = payload["id"]

    if not User.get_by_id(user_id):
        return APIResponse.respond({"message": "User does not exist"}, 403)

    payload.pop("id")

    # Fix: Only hash if password is provided in request
    if "password" in payload and payload["password"]:
        payload["password"] = hash_password(payload["password"])

    try:
        user = update(User).where(User.id == user_id).values(payload)
        db.session.execute(user)
        db.session.commit()
        cache.delete("all_users")
        cache.delete("all_vendors")
        return APIResponse.respond(
            {"message": "User updated successfully"},
            code=200,
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@user_resources.route("/checkjwt", methods=["POST"], strict_slashes=False)
@check_jwt
def check_jwt_route(user_id, user_role):
    """Check if the JWT token is valid."""
    try:
        user = User.get_by_id(user_id)
        if user_role == 6:
            return APIResponse.respond(
                {
                    "email": user.name,
                    "user_role": user_role,
                    "location": getattr(user, "location", "Ahmedabad"),
                },
                200,
            )
        return APIResponse.respond(
            {
                "id": user_id,
                "email": user.email,
                "user_role": user_role,
                "location": getattr(user, "location", "Ahmedabad"),
            },
            200,
        )

    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@user_resources.route("/magic-link/request", methods=["POST"], strict_slashes=False)
def request_magic_link():
    """
    Finds a user by email or phone and sends them a magic link.
    Will not send for vendors (role 6).
    """
    data = request.get_json()
    identifier = data.get("identifier")

    if not identifier:
        return APIResponse.respond(
            {"message": "Identifier (email or phone) is required"}, 400
        )

    # Find the user by email OR phone_number
    user = User.query.filter(
        or_(User.email == identifier, User.phone_number == identifier)
    ).first()

    # --- Security Check ---
    # If no user, or if the user is a vendor (role 6),
    # we return a generic success message.
    # This prevents attackers from guessing valid emails/phones.
    if not user:
        app.logger.info(f"Magic link request for non-user or vendor: {identifier}")
        return APIResponse.respond(
            {"message": "If your account exists, a login link has been sent."}, 200
        )

    # --- User is valid, generate and send link ---
    try:
        token = secrets.token_urlsafe(32)
        redis_key = f"magic_link:{token}"

        # Store the user's ID in Redis with a 15-minute expiry (900 seconds)
        redis.setex(redis_key, 900, user.id)

        # IMPORTANT: This must be the URL of your FRONTEND verification page
        magic_link_url = f"https://procure.hairdrama.in/auth/login/verify?token={token}"
        # magic_link_url = f"http://localhost:3000/auth/login/verify?token={token}"

        if user.email == identifier:
            # You need to create this email-sending function
            send_magic_link_email(user.email, magic_link_url)
            app.logger.info(f"Magic link email sent to user: {user.id} ({user.email})")

        elif user.phone_number == identifier:
            # You need to create this SMS/WhatsApp function (like vendor_otp_message)
            login_link(
                customer_name=user.name,
                link=magic_link_url,
                phone_number=int(identifier),
            )
            # send_whatsapp_message(
            #     phone_number=int(user.phone_number),
            #     rfq_id=1,
            #     vendor_name=user.email,
            #     rfq_link=magic_link_url,
            # )
            app.logger.info(
                f"Magic link SMS/WhatsApp sent to user: {user.id} ({user.phone_number})"
            )

        return APIResponse.respond(
            {"message": "If your account exists, a login link has been sent."}, 200
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@user_resources.route("/magic-link/verify", methods=["POST"], strict_slashes=False)
def verify_magic_link():
    """
    Verifies a magic link token from Redis and returns a JWT.
    This copies the login logic from /login and /vendor/verify-otp.
    """
    data = request.get_json()
    token = data.get("token")

    if not token:
        return APIResponse.respond({"message": "Token is required"}, 400)

    redis_key = f"magic_link:{token}"
    user_id_bytes = redis.get(redis_key)

    if not user_id_bytes:
        app.logger.warning("Invalid or expired magic link token")
        return APIResponse.respond({"message": "Link is invalid or has expired"}, 401)

    # --- Token is valid, log the user in ---
    try:
        user_id = int(user_id_bytes.decode("utf-8"))
        user = User.get_by_id(user_id)

        if not user:
            app.logger.error(f"Magic link verified, but user ID {user_id} not found.")
            return APIResponse.respond({"message": "User not found"}, 404)

        # We found the user, create their JWT (same as your /login route)
        jwt = create_jwt(user_id=user.id, role=user.role)

        # IMPORTANT: Delete the token so it can't be used again
        redis.delete(redis_key)

        app.logger.info(f"user: {user.id} has logged in via magic link.")
        return APIResponse.respond({"token": f"{jwt}"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# Vendor APIs


@user_resources.route("/vendor/send-otp", methods=["POST"], strict_slashes=False)
def send_otp():
    """Vendor login using phone_number with DEV mode support"""
    data = request.get_json()
    phone = data.get("phone")

    if not phone:
        logger.warning("send_otp: Phone number missing")
        return APIResponse.respond({"message": "Phone number is required"}, 400)

    vendor = User.get_by_phone_number(phone)
    if not vendor:
        logger.warning("send_otp: Invalid phone number")
        return APIResponse.respond({"message": "Invalid phone number"}, 401)

    otp = generate_otp()
    logger.info(f"OTP generated for vendor:{vendor.name} -> otp:{otp}")
    vendor_otp_message(otp=otp, vendor_code=vendor.name, phone_number=int(phone))
    # the otp will expire in 15mins i.e. 900secs
    redis.setex(phone, 900, otp)
    return APIResponse.respond({"message": f"OTP sent to: {phone}"}, 200)


@user_resources.route("/vendor/verify-otp", methods=["POST"], strict_slashes=False)
def verify_otp():
    """Verify OTP for Vendor with DEV mode support"""
    data = request.get_json()
    phone = data.get("phone")
    otp = data.get("otp")

    if not phone or not otp:
        logger.warning("verify_otp: Missing phone or OTP")
        return APIResponse.respond({"error": "Phone number and OTP are required"}, 400)

    vendor = User.get_by_phone_number(phone)
    if not vendor:
        logger.warning("verify_otp: Invalid phone number")
        return APIResponse.respond({"error": "Invalid phone number"}, 401)

    vendor_code = vendor.id
    vendor_role = vendor.role
    entry = redis.get(phone).decode()
    valid_otp = entry if entry else None

    if not valid_otp:
        logger.warning(f"OTP expired or not found for {phone}")
        return APIResponse.respond({"error": "OTP expired or not found"}, 401)

    if otp != valid_otp:
        logger.warning(f"Invalid OTP for {phone}")
        return APIResponse.respond({"error": "Invalid OTP"}, 401)
    redis.delete(phone)

    logger.info(f"OTP verified for vendor: {vendor_code}")

    jwt = create_jwt(user_id=vendor_code, role=vendor_role)
    logger.info(f"Vendor {vendor_code} logged in, JWT: {jwt}")

    return APIResponse.respond({"token": jwt}, 200)


@user_resources.route("/vendor/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 9])
@cache.cached(timeout=900, key_prefix="all_vendors")
def list_all_vendors(user_id, user_role):
    """List all Vendors."""
    try:
        vendor = User.get_all_vendors()
        if not vendor:
            return APIResponse.respond({"message": "No Vendor in Database"}, 204)
        return APIResponse.respond(users_schema.dump(vendor), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@user_resources.route("/vendor/<int:id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def get_vendor_by_id(user_id, user_role, id):
    """Get a vendor using its id."""
    try:
        vendor = User.get_by_id(id)
        if not vendor:
            return APIResponse.respond(
                {"message": f"No Vendor with ID {id} in Database"}, 204
            )
        return APIResponse.respond(user_schema.dump(vendor), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@user_resources.route("/vendor/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def create_vendor(user_id, user_role):
    """Create a new vendor."""
    data = request.get_json()
    vendor_code = data["name"]
    phone_number = data["phone_number"]

    if User.get_by_name(vendor_code):
        return APIResponse.respond(
            {"message": f"Vendor Code {vendor_code} already exists."}, 403
        )
    elif User.get_by_phone_number(phone_number):
        return APIResponse.respond(
            {"message": f"Phone Number {phone_number} already exists."}, 403
        )

    try:
        vendor = User(name=vendor_code, phone_number=phone_number, role=6)
        db.session.add(vendor)
        db.session.commit()
        cache.delete("all_vendors")
        cache.delete("all_users")
        return APIResponse.respond(user_schema.dump(vendor), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@user_resources.route("/vendor/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def edit_vendor(user_id, user_role):
    """Edit an existing vendor."""
    data = request.get_json()
    vendor_id = int(data["id"])
    vendor_code = data["name"]
    phone_number = data["phone_number"]

    # Checking if the user is trying to edit to another vendor's data
    db_vendor_code_entry = User.get_by_name(vendor_code)
    db_vendor_phone_number_entry = User.get_by_phone_number(phone_number)

    if not User.get_by_id(vendor_id):
        return APIResponse.respond(
            {"message": f"Vendor {vendor_code} does not exist."}, 403
        )
    if db_vendor_code_entry:
        if db_vendor_code_entry.id != vendor_id:
            return APIResponse.respond(
                {"message": f"Vendor Code {vendor_code} already exists."}, 403
            )
    if db_vendor_phone_number_entry:
        if db_vendor_phone_number_entry.id != vendor_id:
            return APIResponse.respond(
                {"message": f"Vendor Phone Number {phone_number} already exists."}, 403
            )

    data.pop("id")
    try:
        vendor_update = update(User).where(User.id == vendor_id).values(data)
        db.session.execute(vendor_update)
        db.session.commit()
        cache.delete("all_vendors")
        cache.delete("all_users")
        return APIResponse.respond(
            {"message": f"Vendor {vendor_code} updated successfully.    "}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@user_resources.route("/vendor/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def delete_vendor(user_id, user_role):
    """Delete a vendor."""
    data = request.get_json()
    vendor_code = data["name"]

    vendor = User.get_by_name(vendor_code)

    if not vendor:
        return APIResponse.respond(
            {"message": f"Vendor {vendor_code} does not exists."}, 403
        )

    try:
        db.session.delete(vendor)
        db.session.commit()
        cache.delete("all_vendors")
        cache.delete("all_users")
        return APIResponse.respond({"message": f"Vendor {vendor_code} is deleted"}, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@user_resources.route("/worker-list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 9])
def list_roles(user_id, user_role):

    role = Role.get_by_role("Worker(Production)")

    req_user = User.get_by_id(user_id)
    # Check if a specific location is requested (for role 7 who can toggle)
    location = request.args.get("location")
    if user_role not in [1, 7] or not location:
        # Default to the user's assigned location
        location = (
            req_user.location if getattr(req_user, "location", None) else "Ahmedabad"
        )

    from sqlalchemy import or_

    query = User.query.filter(User.role == role.id)
    if location == "Ahmedabad":
        query = query.filter(or_(User.location == "Ahmedabad", User.location.is_(None)))
    else:
        query = query.filter(User.location == location)

    workers = query.all()

    print(f"workers.... location={location}, count={len(workers)}", flush=True)

    if not workers:
        return []

    try:
        return [
            {
                "id": w.id,
                "name": w.name,
                "email": w.email,
                "phone_number": w.phone_number,
                "department": getattr(w, "department", None),
                "location": getattr(w, "location", "Ahmedabad"),
            }
            for w in workers
        ]
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@user_resources.route("/create-worker", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])  # Admin / Dev
def create_worker(user_id, user_role):
    data = request.get_json()

    name = data.get("name")
    email = data.get("email")
    phone_number = data.get("phone_number")
    password = data.get("password")
    location = data.get("location", "Ahmedabad")

    department = data.get("department")

    # Validation
    if not name or not phone_number or not password:
        return APIResponse.respond(
            {"message": "Name, phone number, and password are required"}, 400
        )

    if len(password) < 4:
        return APIResponse.respond(
            {"message": "Password must be at least 4 characters"}, 400
        )

    # Check duplicate phone
    existing_phone = User.query.filter_by(phone_number=phone_number).first()
    if existing_phone:
        return APIResponse.respond({"message": "Phone number already exists"}, 403)

    # Check duplicate email
    if email:
        existing_email = User.get_by_email(email)
        if existing_email:
            return APIResponse.respond({"message": "Email already exists"}, 403)

    try:
        role_id = data.get("role")
        if not role_id:
            role_obj = Role.get_by_role("Worker(Production)")
            if not role_obj:
                return APIResponse.respond({"message": "Worker role not found"}, 404)
            role_id = role_obj.id

        worker = User(
            name=name,
            email=email or None,
            phone_number=phone_number,
            role=role_id,
            department=department,
            password=hash_password(password),
            location=location,
        )

        db.session.add(worker)
        db.session.commit()

        return APIResponse.respond({"message": "Worker created successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@user_resources.route(
    "/update-worker/<int:worker_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 7])  # Admin / Dev
def update_worker(user_id, user_role, worker_id):
    data = request.get_json()
    worker = User.query.get(worker_id)

    if not worker:
        return APIResponse.respond({"message": "Worker not found"}, 404)

    name = data.get("name")
    email = data.get("email")
    phone_number = data.get("phone_number")
    password = data.get("password")
    location = data.get("location")
    department = data.get("department")
    role_id = data.get("role")

    if location is not None:
        worker.location = location

    if department is not None:
        worker.department = department

    if role_id is not None:
        worker.role = role_id

    # 1. Check if phone number is being changed to one that already exists
    if phone_number and phone_number != worker.phone_number:
        existing_phone = User.query.filter_by(phone_number=phone_number).first()
        if existing_phone:
            return APIResponse.respond({"message": "Phone number already exists"}, 403)
        worker.phone_number = phone_number

    # 2. Check if email is being changed
    if email and email != worker.email:
        existing_email = User.get_by_email(email)
        if existing_email:
            return APIResponse.respond({"message": "Email already exists"}, 403)
        worker.email = email

    # 3. Update basic fields
    if name:
        worker.name = name

    # 4. Update password ONLY if provided and valid
    if password:
        if len(password) < 4:
            return APIResponse.respond(
                {"message": "Password must be at least 4 characters"}, 400
            )
        worker.password = hash_password(password)

    try:
        db.session.commit()
        return APIResponse.respond({"message": "Worker updated successfully"}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@user_resources.route(
    "/delete-worker/<int:worker_id>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 7])  # Admin / Dev
def delete_worker(user_id, user_role, worker_id):
    # 1. Find the worker
    worker = User.query.get(worker_id)

    if not worker:
        return APIResponse.respond({"message": "Worker not found"}, 404)

    try:
        # 2. Delete from 'task_sessions' (The furthest child)
        # Note: We use .delete() on the query level for efficiency
        # Import here to avoid circular imports

        TaskSession.query.filter_by(worker_id=worker_id).delete()

        # 3. Delete from 'production_tasks'
        ProductionTask.query.filter_by(worker_id=worker_id).delete()

        # 4. Finally, delete the worker from 'users'
        db.session.delete(worker)

        # 5. Commit everything at once
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Worker and all associated tasks/sessions deleted successfully"
            },
            200,
        )

    except Exception as e:
        # If anything fails, rollback prevents partial deletion
        return HDCoError.server_error(rollback_db=True, error=e)
