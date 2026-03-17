from core import app, db
from core.libs.response import APIResponse


class HDCoError(Exception):
    status_code = 400

    def __init__(self, status_code, message):
        Exception.__init__(self)
        self.message = message
        self.status_code = status_code

    def to_dict(self):
        """Converts the exception message into a dictionary."""
        res = dict()
        res["message"] = self.message
        return res

    @staticmethod
    def bad_request(message):
        return APIResponse.respond({"message": message}, 400)

    @staticmethod
    def not_found(message):
        return APIResponse.respond({"message": message}, 404)

    @staticmethod
    def server_error(rollback_db=False, error=None):
        """Returns an internal server error and rolls back the db it arg:rollback_db is true."""
        if rollback_db:
            db.session.rollback()
            db.session.commit()
        app.logger.exception(error)
        return APIResponse.respond({"message": "Internal server error"}, 500)
