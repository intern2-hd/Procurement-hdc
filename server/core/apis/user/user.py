import logging
import hmac
import json
import os
import logging
from urllib.parse import urlencode

from flask import Blueprint, redirect, request
from sqlalchemy import func, update
from sqlalchemy.exc import IntegrityError

from core.libs.entra_auth import (
    get_entra_user_profile,
    redeem_entra_auth_code,
    start_entra_auth_flow,
)
from core import app, db, redis, cache
from core.apis.user import role
from core.libs.exceptions import HDCoError
from core.libs.helpers import generate_otp, send_access_request_email, send_email
from core.libs import helpers
from core.libs.jwt import check_jwt, create_jwt
from core.libs.response import APIResponse
from core.libs.sms import vendor_otp_message, login_link, send_whatsapp_message
from core.libs.mr_email import send_magic_link_email
from core.libs.user_helper import check_password, hash_password, role_required
from core.models.user import User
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
            # Check user status
            if hasattr(user, "status") and user.status in ("pending", "blocked"):
                app.logger.warning(f"Login attempt for {user.status} account: {user.id}")
                message = (
                    "Your account is not active. Please contact your administrator for assistance."
                    if user.status == "blocked"
                    else "Your account is pending approval. Please wait for an administrator to review your access request."
                )
                return APIResponse.respond(
                    {"message": message}, 403
                )
            
            jwt = create_jwt(user_id=user.id, role=user.role)
            print(f"User {user.id} logged in successfully.,{jwt}")
            app.logger.info(f"user: {user.id} has logged in.")
            return APIResponse.respond({"token": f"{jwt}"}, 200)

        return APIResponse.respond(
            {"message": "Incorrect email/phone or password"}, 401
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# Redirects to the client with a one-time login code or access result.
def _entra_frontend_redirect(**params):
    callback_url = os.getenv("ENTRAFRONTENDCALLBACKURL")
    if not callback_url:
        raise RuntimeError("ENTRAFRONTENDCALLBACKURL is not configured")

    separator = "&" if "?" in callback_url else "?"
    response = redirect(f"{callback_url}{separator}{urlencode(params)}")
    response.delete_cookie(
        "entra_browser_state",
        path="/user/microsoft",
        httponly=True,
        samesite="Lax",
        secure=os.getenv("COOKIESECURE", "false").lower() == "true",
    )
    return response


# Starts Entra sign-in and binds its short-lived state to this browser.
@user_resources.route("/microsoft/login", methods=["GET"], strict_slashes=False)
def microsoft_login():
    try:
        flow = start_entra_auth_flow()
        browser_state = secrets.token_urlsafe(32)

        redis.setex(
            f"entra_auth_flow:{flow['state']}",
            600,
            json.dumps({"flow": flow, "browser_state": browser_state}),
        )

        response = redirect(flow["auth_uri"])
        response.set_cookie(
            "entra_browser_state",
            browser_state,
            max_age=600,
            httponly=True,
            secure=os.getenv("COOKIESECURE", "false").lower() == "true",
            samesite="Lax",
            path="/user/microsoft",
        )
        return response

    except Exception:
        app.logger.exception("Could not start Microsoft sign-in")
        return APIResponse.respond(
            {"message": "Microsoft sign-in could not be started."}, 500
        )


# Validates the Entra response and routes users by their Procure access status.
@user_resources.route(
    "/microsoft/callback", methods=["GET"], strict_slashes=False
)
def microsoft_callback():
    try:
        if request.args.get("error"):
            return _entra_frontend_redirect(error="microsoft_sign_in_failed")

        state = request.args.get("state")
        if not state:
            return _entra_frontend_redirect(error="microsoft_sign_in_failed")

        flow_key = f"entra_auth_flow:{state}"
        raw_flow = redis.get(flow_key)
        if not raw_flow:
            return _entra_frontend_redirect(error="microsoft_sign_in_failed")

        stored = json.loads(
            raw_flow.decode("utf-8")
            if isinstance(raw_flow, bytes)
            else raw_flow
        )

        cookie_state = request.cookies.get("entra_browser_state", "")
        if not cookie_state or not hmac.compare_digest(
            cookie_state, stored["browser_state"]
        ):
            redis.delete(flow_key)
            return _entra_frontend_redirect(error="microsoft_sign_in_failed")

        # Consume the flow before redeeming the authorization code.
        redis.delete(flow_key)

        token_result = redeem_entra_auth_code(
            stored["flow"],
            request.args.to_dict(),
        )
        access_token = token_result.get("access_token")
        if not access_token:
            app.logger.warning(
                "Microsoft code redemption failed: %s",
                token_result.get("error", "unknown_error"),
            )
            return _entra_frontend_redirect(error="microsoft_sign_in_failed")

        profile = get_entra_user_profile(access_token)
        email = (profile.get("mail") or profile.get("userPrincipalName") or "")
        email = email.strip().lower()
        display_name = profile.get("displayName", "")
        object_id = profile.get("id", "")
        
        # Get tenant ID from ENTRA config, not from untrusted profile data
        import os
        tenant_id = os.getenv("ENTRATENANTID", "")

        if not email or not object_id or not tenant_id:
            return _entra_frontend_redirect(error="microsoft_sign_in_failed")

        user = User.query.filter(func.lower(User.email) == email).first()

        # Vendor accounts keep using the existing phone-and-OTP flow.
        if user and user.role == 6:
            return _entra_frontend_redirect(error="account_not_authorized")

        # Check existing user status
        if user:
            if user.status == "pending":
                return _entra_frontend_redirect(status="request_pending")
            elif user.status == "blocked":
                return _entra_frontend_redirect(status="account_blocked")
            elif user.status == "active":
                # Store only the user ID in Redis. The exchange endpoint rechecks
                # the live account before issuing a JWT, closing the delete race.
                login_code = secrets.token_urlsafe(32)
                redis.setex(
                    f"entra_login_code:{login_code}", 60, f"user:{user.id}"
                )
                return _entra_frontend_redirect(code=login_code)
        else:
            # A prior approved request is historical only. If its user was
            # deleted, create a fresh pending request while retaining that history.
            from core.models.user import AccessRequest

            new_access_request = None
            try:
                pending_request = AccessRequest.get_pending_by_entra_identity(
                    tenant_id, object_id
                )
                latest_request = AccessRequest.get_latest_by_entra_identity(
                    tenant_id, object_id
                )
                if pending_request:
                    pending_request.email = email
                    pending_request.display_name = display_name
                    db.session.commit()
                elif latest_request and latest_request.status == "blocked":
                    return _entra_frontend_redirect(status="access_request_blocked")
                else:
                    # A prior approved row is history. If its user was deleted,
                    # create a fresh pending request while keeping the approval.
                    access_req = AccessRequest(
                        email=email,
                        display_name=display_name,
                        entra_tenant_id=tenant_id,
                        entra_object_id=object_id,
                        status="pending",
                    )
                    db.session.add(access_req)
                    db.session.commit()
                    new_access_request = access_req
            except Exception as e:
                app.logger.exception(f"Error creating access request: {e}")
                db.session.rollback()
                # A parallel callback may have created the same pending row.
                # Treat that as an existing request instead of a false failure.
                pending_request = AccessRequest.get_pending_by_entra_identity(
                    tenant_id, object_id
                )
                if pending_request:
                    return _entra_frontend_redirect(status="request_pending")
                return _entra_frontend_redirect(status="access_request_failed")

            # Notify active Super Admins only when this callback created a new
            # pending request. Notification failures must not undo the request.
            if new_access_request is not None:
                try:
                    admins = User.query.filter(
                        User.is_super_admin.is_(True),
                        User.status == "active",
                    ).all()
                    admin_emails = sorted(
                        {
                            admin.email.strip()
                            for admin in admins
                            if admin.email and admin.email.strip()
                        },
                        key=str.lower,
                    )

                    if admin_emails:
                        from html import escape

                        requester_name = escape(
                            new_access_request.display_name or "Unknown user"
                        )
                        requester_email = escape(new_access_request.email)
                        sent = send_access_request_email(
                            subject="New Procure access request",
                            recipients=admin_emails,
                            html=(
                                "<p>A user has requested access to Procure.</p>"
                                f"<p><strong>Name:</strong> {requester_name}<br>"
                                f"<strong>Email:</strong> {requester_email}</p>"
                                "<p>Review the request in Procure under "
                                "<strong>Users &gt; Access Requests</strong>.</p>"
                            ),
                        )
                        if not sent:
                            app.logger.error(
                                "Failed to send new access request notification "
                                "for %s",
                                new_access_request.email,
                            )
                    else:
                        app.logger.warning(
                            "No active Super Admin email addresses found for "
                            "new access request from %s",
                            new_access_request.email,
                        )
                except Exception:
                    app.logger.exception(
                        "Could not notify Super Admins about access request from %s",
                        new_access_request.email,
                    )
            
            return _entra_frontend_redirect(status="request_pending")

    except Exception:
        app.logger.exception("Microsoft sign-in callback failed")
        return _entra_frontend_redirect(error="microsoft_sign_in_failed")


@user_resources.route(
    "/microsoft/exchange", methods=["POST"], strict_slashes=False
)
# Consumes the one-time handoff code and returns the Procure JWT.
def exchange_microsoft_login_code():
    data = request.get_json(silent=True) or {}
    login_code = data.get("code")

    if not login_code:
        return APIResponse.respond({"message": "Login code is required."}, 400)

    # Read and delete atomically so the temporary code can only be used once.
    identity_ref = redis.eval(
        """
        local value = redis.call('GET', KEYS[1])
        if value then
            redis.call('DEL', KEYS[1])
        end
        return value
        """,
        1,
        f"entra_login_code:{login_code}",
    )

    if not identity_ref:
        return APIResponse.respond(
            {"message": "Login code is invalid or expired."}, 401
        )

    if isinstance(identity_ref, bytes):
        identity_ref = identity_ref.decode("utf-8")

    # Never accept a JWT from Redis. Resolve the user again so deletion or a
    # status change between the Entra callback and code exchange blocks sign-in.
    if not identity_ref.startswith("user:"):
        app.logger.warning("Rejected legacy or malformed Entra login handoff")
        return APIResponse.respond(
            {"message": "Login code is invalid or expired."}, 401
        )

    try:
        user = User.get_by_id(int(identity_ref.removeprefix("user:")))
    except (TypeError, ValueError):
        user = None

    if not user or user.status != "active" or user.role == 6:
        return APIResponse.respond(
            {"message": "This account is not authorized to sign in."}, 403
        )

    procure_jwt = create_jwt(user_id=user.id, role=user.role)

    return APIResponse.respond({"token": procure_jwt}, 200)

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
        if user.is_super_admin and user.status == "active":
            active_super_admins = _lock_active_super_admins()
            if len(active_super_admins) <= 1:
                return APIResponse.respond(
                    {"message": "Cannot delete the last active Super Admin"}, 400
                )

        cache.delete("all_users")
        cache.delete("all_vendors")
        db.session.delete(user)
        db.session.commit()
        return APIResponse.respond(
            {"message": f"The user({user.email})'s account was deleted"}, 200
        )
    except IntegrityError:
        db.session.rollback()
        app.logger.info(
            "User deletion blocked by existing database references (user_id=%s)",
            user_id,
            exc_info=True,
        )
        return APIResponse.respond(
            {
                "message": (
                    "This account is referenced by existing records and cannot "
                    "be permanently deleted. Set the account status to blocked "
                    "to prevent sign-in while preserving its history."
                )
            },
            409,
        )
    except Exception:
        db.session.rollback()
        app.logger.exception("Error deleting user (user_id=%s)", user_id)
        return APIResponse.respond(
            {"message": "The account could not be deleted."}, 500
        )


@user_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 12], allow_super_admin=True)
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

    if "is_super_admin" in payload:
        return APIResponse.respond(
            {"message": "Use the Super Admin permission endpoint to change this flag"},
            400,
        )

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
                    "status": getattr(user, "status", "active"),
                    "is_super_admin": getattr(user, "is_super_admin", False),
                },
                200,
            )
        return APIResponse.respond(
            {
                "id": user_id,
                "email": user.email,
                "user_role": user_role,
                "location": getattr(user, "location", "Ahmedabad"),
                "status": getattr(user, "status", "active"),
                "is_super_admin": getattr(user, "is_super_admin", False),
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

        # Check user status
        if hasattr(user, "status") and user.status in ("pending", "blocked"):
            app.logger.warning(f"Magic link login attempt for {user.status} account: {user.id}")
            redis.delete(redis_key)  # Still delete the token
            message = (
                "Your account is not active. Please contact your administrator for assistance."
                if user.status == "blocked"
                else "Your account is pending approval. Please wait for an administrator to review your access request."
            )
            return APIResponse.respond(
                {"message": message}, 403
            )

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

    # Check vendor status
    if hasattr(vendor, "status") and vendor.status in ("pending", "blocked"):
        logger.warning(f"verify_otp: Blocked or pending vendor: {vendor.id}")
        return APIResponse.respond({"error": "Your account is not active"}, 403)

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



# ============================================================================ #
#                           Super Admin Endpoints                             #
# ============================================================================ #

def _lock_active_super_admins():
    """Serialize privilege/status changes that could remove the last active admin."""
    return (
        User.query.filter(
            User.is_super_admin.is_(True),
            User.status == "active",
        )
        .order_by(User.id)
        .with_for_update()
        .all()
    )


# Returns pending access requests to an authenticated Super Admin.
@user_resources.route("/access-requests/list", methods=["GET"], strict_slashes=False)
@check_jwt
def list_access_requests(user_id, user_role):
    """List access requests. Super Admin only."""
    from core.models.user import AccessRequest

    # Check Super Admin permission
    user = User.get_by_id(user_id)
    if not user or not getattr(user, "is_super_admin", False):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    try:
        search_term = request.args.get("search", "").strip().lower()

        # This is the Super Admin's action inbox, not an audit-history view.
        # Completed requests remain in the database but are no longer listed.
        query = AccessRequest.query.filter(AccessRequest.status == "pending")
        
        if search_term:
            query = query.filter(
                (func.lower(AccessRequest.email).contains(search_term)) |
                (func.lower(AccessRequest.display_name).contains(search_term))
            )

        requests = query.order_by(AccessRequest.requested_at.desc()).all()

        return APIResponse.respond(
            [
                {
                    "id": r.id,
                    "email": r.email,
                    "display_name": r.display_name,
                    "status": r.status,
                    "requested_at": r.requested_at.isoformat() if r.requested_at else None,
                    "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
                    "assigned_role_id": r.assigned_role_id,
                }
                for r in requests
            ],
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# Activates the requester with the selected role and records the review.
@user_resources.route("/access-requests/<int:request_id>/approve", methods=["POST"], strict_slashes=False)
@check_jwt
def approve_access_request(user_id, user_role, request_id):
    """Approve an access request and create/activate user. Super Admin only."""
    from core.models.user import AccessRequest

    # Check Super Admin permission
    user = User.get_by_id(user_id)
    if not user or not getattr(user, "is_super_admin", False):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    try:
        data = request.get_json()
        role_id = data.get("role_id")

        if not role_id:
            return APIResponse.respond({"message": "role_id is required"}, 400)

        # Get the access request
        access_req = AccessRequest.get_by_id(request_id)
        if not access_req:
            return APIResponse.respond({"message": "Access request not found"}, 404)

        if access_req.status != "pending":
            return APIResponse.respond(
                {"message": f"Request is {access_req.status}, not pending"}, 400
            )

        # Validate role exists and is not Vendor
        from core.models.user import Role
        role_obj = Role.get_by_id(role_id)
        if not role_obj:
            return APIResponse.respond({"message": "Role does not exist"}, 404)
        
        # Vendor (role_id=6) must use OTP, not Entra
        if role_id == 6:
            return APIResponse.respond(
                {"message": "Vendor role is not eligible for Microsoft sign-in"}, 403
            )

        # Create or update user
        existing_user = User.query.filter(func.lower(User.email) == func.lower(access_req.email)).first()
        
        if existing_user:
            # Update existing user to active
            existing_user.status = "active"
            existing_user.role = role_id
            created_user = existing_user
        else:
            # Create new user
            created_user = User(
                email=access_req.email,
                name=access_req.display_name or access_req.email,
                role=role_id,
                status="active",
                password="",  # No password for Entra users
            )
            db.session.add(created_user)

        # Update access request
        access_req.status = "approved"
        access_req.assigned_role_id = role_id
        access_req.reviewed_by = user_id
        access_req.reviewed_at = helpers.get_ist_now()

        db.session.commit()
        cache.delete("all_users")

        # Send approval email
        try:
            send_email(
                subject="Procure Access Granted",
                recipients=access_req.email,
                html=f"""
                <p>Hello {access_req.display_name or 'User'},</p>
                <p>Your access request for Procure has been approved.</p>
                <p>You can now sign in using your Microsoft account.</p>
                <p>Best regards,<br>Procure Admin</p>
                """
            )
        except Exception as e:
            app.logger.error(f"Failed to send approval email to {access_req.email}: {e}")

        return APIResponse.respond(
            {"message": "Access request approved", "user_id": created_user.id}, 200
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=e)


# Marks a pending access request as blocked and records its reviewer.
@user_resources.route("/access-requests/<int:request_id>/block", methods=["POST"], strict_slashes=False)
@check_jwt
def block_access_request(user_id, user_role, request_id):
    """Block a pending access request. Super Admin only."""
    from core.models.user import AccessRequest

    # Check Super Admin permission
    user = User.get_by_id(user_id)
    if not user or not getattr(user, "is_super_admin", False):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    try:
        access_req = AccessRequest.get_by_id(request_id)
        if not access_req:
            return APIResponse.respond({"message": "Access request not found"}, 404)

        if access_req.status != "pending":
            return APIResponse.respond(
                {"message": f"Request is {access_req.status}, not pending"}, 400
            )

        access_req.status = "blocked"
        access_req.reviewed_by = user_id
        access_req.reviewed_at = helpers.get_ist_now()

        db.session.commit()

        return APIResponse.respond({"message": "Access request blocked"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# Updates an account status while protecting the last active Super Admin.
@user_resources.route("/users/<int:target_user_id>/status", methods=["PATCH"], strict_slashes=False)
@check_jwt
def update_user_status(user_id, user_role, target_user_id):
    """Block or reactivate a user. Super Admin only."""
    # Check Super Admin permission
    user = User.get_by_id(user_id)
    if not user or not getattr(user, "is_super_admin", False):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    try:
        data = request.get_json()
        new_status = data.get("status")

        if new_status not in ("active", "blocked"):
            return APIResponse.respond(
                {"message": "Status must be 'active' or 'blocked'"}, 400
            )

        target_user = User.get_by_id(target_user_id)
        if not target_user:
            return APIResponse.respond({"message": "User not found"}, 404)

        # Prevent a Super Admin from blocking themselves
        if user_id == target_user_id and new_status == "blocked":
            return APIResponse.respond(
                {"message": "Cannot block your own account"}, 400
            )

        if (
            target_user.is_super_admin
            and target_user.status == "active"
            and new_status == "blocked"
        ):
            active_super_admins = _lock_active_super_admins()
            if len(active_super_admins) <= 1:
                return APIResponse.respond(
                    {"message": "Cannot block the last active Super Admin"}, 400
                )

        cache.delete("all_users")
        target_user.status = new_status
        db.session.commit()

        return APIResponse.respond(
            {"message": f"User status updated to {new_status}"}, 200
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=e)


# Grants or revokes Super Admin permission with self-change and lockout safeguards.
@user_resources.route(
    "/users/<int:target_user_id>/super-admin",
    methods=["PATCH"],
    strict_slashes=False,
)
@check_jwt
def update_user_super_admin(user_id, user_role, target_user_id):
    """Grant or revoke Super Admin permission. Super Admin only."""
    actor = User.get_by_id(user_id)
    if not actor or not actor.is_super_admin:
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    if user_id == target_user_id:
        return APIResponse.respond(
            {"message": "You cannot change your own Super Admin permission"}, 400
        )

    data = request.get_json(silent=True) or {}
    is_super_admin = data.get("is_super_admin")
    if not isinstance(is_super_admin, bool):
        return APIResponse.respond(
            {"message": "is_super_admin must be a boolean"}, 400
        )

    target_user = User.get_by_id(target_user_id)
    if not target_user:
        return APIResponse.respond({"message": "User not found"}, 404)

    if is_super_admin and target_user.status != "active":
        return APIResponse.respond(
            {"message": "Only active users can be made Super Admin"}, 400
        )

    try:
        if (
            target_user.is_super_admin
            and target_user.status == "active"
            and not is_super_admin
        ):
            active_super_admins = _lock_active_super_admins()
            if len(active_super_admins) <= 1:
                return APIResponse.respond(
                    {"message": "Cannot revoke the last active Super Admin"}, 400
                )

        cache.delete("all_users")
        target_user.is_super_admin = is_super_admin
        db.session.commit()
        app.logger.info(
            "Super Admin permission %s for user %s by user %s",
            "granted" if is_super_admin else "revoked",
            target_user_id,
            user_id,
        )
        return APIResponse.respond(
            {
                "message": (
                    "Super Admin permission granted"
                    if is_super_admin
                    else "Super Admin permission revoked"
                ),
                "is_super_admin": target_user.is_super_admin,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=e)
