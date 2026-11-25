import hashlib
import json
import os
import sys
from pathlib import Path


def env(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def set_output(name: str, value: str) -> None:
    github_output = os.getenv("GITHUB_OUTPUT", "").strip()
    if github_output:
        with open(github_output, "a", encoding="utf-8") as fh:
            fh.write(f"{name}={value}\n")
    print(f"OUTPUT {name}={value}")


def skip(reason: str) -> None:
    print(f"Preflight: SKIP - {reason}")
    set_output("SHOULD_CALL", "false")
    set_output("SKIP_REASON", reason)
    sys.exit(0)


def fail(reason: str) -> None:
    print(f"Preflight: FAIL - {reason}", file=sys.stderr)
    set_output("SHOULD_CALL", "false")
    set_output("SKIP_REASON", reason)
    sys.exit(1)


def main() -> None:
    event_name = env("GITHUB_EVENT_NAME")
    event_path_str = env("GITHUB_EVENT_PATH")

    if event_name != "pull_request":
        skip(f"not a pull_request event (got {event_name})")

    if not event_path_str or not Path(event_path_str).exists():
        fail("missing GITHUB_EVENT_PATH payload")

    event = json.loads(Path(event_path_str).read_text(encoding="utf-8"))
    pr = event.get("pull_request")
    if not pr:
        fail("GITHUB_EVENT_PATH does not contain pull_request data")

    pr_id = str(pr.get("number", "")).strip()
    target_branch = (pr.get("base", {}).get("ref") or env("GITHUB_BASE_REF")).strip()
    head_sha = (pr.get("head", {}).get("sha") or "").strip()
    is_fork = bool((pr.get("head", {}).get("repo") or {}).get("fork", False))

    review_mode = env("REVIEW_MODE", "dry-run").lower()
    live_enabled = env("REVIEW_LIVE_ENABLED", "false").lower()

    if is_fork:
        skip("fork pull requests are not allowed")

    allowed_branches = {
        b.strip()
        for b in env("REVIEW_ALLOWED_TARGET_BRANCHES", "dev,staging,main").split(",")
        if b.strip()
    }
    if target_branch not in allowed_branches:
        skip(f"target branch '{target_branch}' is not in approved review branches: {sorted(allowed_branches)}")

    if not pr_id:
        fail("missing pull request number")

    if not head_sha:
        fail("missing PR head commit SHA")

    review_key_input = (
        f"github:{env('GITHUB_REPOSITORY')}:pr-{pr_id}:{head_sha}:"
        f"claude-managed-agent:{env('REVIEW_RULES_VERSION', 'v1.2')}"
    )
    review_key = hashlib.sha256(review_key_input.encode("utf-8")).hexdigest()[:24]

    set_output("REVIEW_KEY", review_key)
    set_output("HEAD_SHA", head_sha)
    set_output("PR_NUMBER", pr_id)

    context_path = Path("review/pr_context.json")
    if not context_path.exists():
        fail("review/pr_context.json was not created")

    try:
        context = json.loads(context_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"pr_context.json is invalid JSON: {exc}")

    context_sha = context.get("pull_request", {}).get("source_commit", "").strip()
    if context_sha != head_sha:
        fail(f"context SHA does not match PR head SHA: context={context_sha}, head={head_sha}")

    context_size = context_path.stat().st_size
    max_bytes = int(env("REVIEW_MAX_CONTEXT_BYTES", "12000000"))
    if context_size > max_bytes:
        fail(f"review context is too large: {context_size} bytes > {max_bytes} bytes")

    if review_mode != "live":
        skip("REVIEW_MODE is not live")

    if live_enabled != "true":
        skip("REVIEW_LIVE_ENABLED is not true")

    print("Preflight: PASS - live Claude call is allowed")
    print(f"PR Number: #{pr_id}")
    print(f"Target Branch: {target_branch}")
    print(f"HEAD SHA: {head_sha}")
    print(f"Review key: {review_key}")
    print(f"Context size: {context_size} bytes")

    set_output("SHOULD_CALL", "true")
    set_output("SKIP_REASON", "")


if __name__ == "__main__":
    main()
