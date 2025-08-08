from .exceptions import HDCoError


def base_assert(error_code, msg):
    raise HDCoError(status_code=error_code, message=msg)


def assert_auth(cond, msg="UNAUTHORIZED"):
    if cond is False:
        base_assert(401, msg)


def assert_true(cond, msg="FORBIDDEN"):
    if cond is False:
        base_assert(403, msg)


def assert_valid(cond, msg="BAD_REQUEST"):
    if cond is False:
        base_assert(400, msg)


def assert_found(_obj, msg="NOT_FOUND"):
    if _obj is None:
        base_assert(404, msg)
