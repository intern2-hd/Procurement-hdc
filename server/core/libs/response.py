from flask import Response, jsonify, make_response


class APIResponse(Response):
    @classmethod
    def respond(cls, data: dict, code: int):
        """Abstraction to create a response based on the dict passed in data, and the http code to return."""
        return make_response(jsonify(data=data), code)
