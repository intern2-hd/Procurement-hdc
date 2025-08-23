from core import app, db
from core.apis import ALL_API_ROUTES
from core.libs import helpers
from flask import jsonify, request
from core.apis.backup import backup_resources

# Register all routes
for blueprint, url_prefix in ALL_API_ROUTES:
    app.register_blueprint(blueprint, url_prefix=url_prefix)

app.register_blueprint(backup_resources, url_prefix="/api/backup")


@app.route("/", methods=["GET"])
def ready():
    """Health check endpoint."""
    return jsonify(
        {
            "status": "ready",
            "time": helpers.get_ist_now(),
            "ip": f"{request.remote_addr}",
        }
    )
