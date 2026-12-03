import json
import os
import re
import sys
from pathlib import Path

from anthropic import Anthropic

CONTEXT_FILE = Path("review/pr_context.json")
RULES_FILE = Path("review/review_rules.yml")
OUTPUT_FILE = Path("review/review_result.json")
AUDIT_FILE = Path("review/managed_agent_run.json")
ERROR_LOG_FILE = Path("review/managed_agent_error.log")


def required_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def extract_json(text: str) -> dict:
    cleaned = text.strip()

    cleaned = re.sub(
        r"```(?:json)?\s*(.*?)\s*```",
        r"\1",
        cleaned,
        flags=re.IGNORECASE | re.DOTALL,
    ).strip()

    try:
        result = json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")

        if start == -1 or end <= start:
            raise RuntimeError(
                f"Managed Agent returned no JSON object. Preview: {cleaned[:500]!r}"
            )

        try:
            result = json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError as exc:
            raise RuntimeError(
                f"Managed Agent returned invalid JSON. Preview: {cleaned[:500]!r}"
            ) from exc

    if not isinstance(result, dict):
        raise RuntimeError("Managed Agent response must be a JSON object")

    return result


def chunk_diffs(diffs: list[dict], max_files: int = 10, max_bytes: int = 100_000) -> list[list[str]]:
    """Group changed file paths into batches bounded by file count and diff size."""
    batches: list[list[str]] = []
    current_batch: list[str] = []
    current_bytes = 0

    for item in diffs:
        path = item.get("path", "")
        if not path:
            continue
        item_bytes = len(json.dumps(item).encode("utf-8"))
        if current_batch and (
            len(current_batch) >= max_files or current_bytes + item_bytes > max_bytes
        ):
            batches.append(current_batch)
            current_batch = []
            current_bytes = 0
        current_batch.append(path)
        current_bytes += item_bytes

    if current_batch:
        batches.append(current_batch)

    return batches


def send_and_wait(client: Anthropic, session_id: str, stream, text: str) -> tuple[str, str]:
    """Send a user.message event and collect agent.message text until session.status_idle."""
    response_parts: list[str] = []
    final_stop_reason = ""

    client.beta.sessions.events.send(
        session_id,
        events=[
            {
                "type": "user.message",
                "content": [{"type": "text", "text": text}],
            }
        ],
    )

    for event in stream:
        if event.type == "agent.message":
            for block in event.content:
                if getattr(block, "type", "") == "text":
                    response_parts.append(block.text)
        elif event.type == "session.error":
            message = (
                getattr(getattr(event, "error", None), "message", None)
                or "Unknown Managed Agent error"
            )
            ERROR_LOG_FILE.write_text(f"Session Error: {message}\n", encoding="utf-8")
            raise RuntimeError(f"Managed Agent session error: {message}")
        elif event.type == "session.status_idle":
            stop_reason = getattr(event, "stop_reason", None)
            final_stop_reason = getattr(stop_reason, "type", "unknown")
            break

    return "\n".join(response_parts).strip(), final_stop_reason


def main() -> None:
    dry_run = os.getenv("CLAUDE_DRY_RUN", "true").strip().lower()
    if dry_run == "true":
        raise RuntimeError(
            "CLAUDE_DRY_RUN is true. Live Managed Agent execution is blocked."
        )

    api_key = required_env("ANTHROPIC_API_KEY")
    agent_id = required_env("CLAUDE_AGENT_ID")
    environment_id = required_env("CLAUDE_ENVIRONMENT_ID")
    review_key = required_env("REVIEW_KEY")
    head_sha = required_env("HEAD_SHA")
    budget_cents = required_env("CLAUDE_SESSION_BUDGET_CENTS")

    if not re.fullmatch(r"[1-9][0-9]*", budget_cents):
        raise RuntimeError(
            "CLAUDE_SESSION_BUDGET_CENTS must be a positive whole number of cents"
        )

    budget_amount = budget_cents
    budget_usd = f"{int(budget_cents) / 100:.2f}"

    if not CONTEXT_FILE.exists():
        raise RuntimeError("Missing review/pr_context.json")

    if not RULES_FILE.exists():
        raise RuntimeError("Missing review/review_rules.yml")

    context = json.loads(CONTEXT_FILE.read_text(encoding="utf-8"))
    rules_text = RULES_FILE.read_text(encoding="utf-8")

    context_sha = context.get("pull_request", {}).get("source_commit", "").strip()
    if context_sha != head_sha:
        raise RuntimeError(
            f"PR context SHA does not match pipeline SHA: context={context_sha}, pipeline={head_sha}"
        )

    diffs = context.get("diffs", [])
    batches = chunk_diffs(diffs)
    manifest_lines = [
        f"- {d.get('path')} ({len(d.get('changed_new_lines', []))} changed lines)"
        for d in diffs
        if d.get("path")
    ]
    manifest_text = "\n".join(manifest_lines) if manifest_lines else "(no changed files)"

    prompt = f"""
You are a strict, objective, and authoritative security and code reviewer for one GitHub pull request on the HairDrama Internal / Procure-HDC application (Flask/SQLAlchemy/Alembic/PostgreSQL/Redis/Azure Blob backend + Next.js/TypeScript frontend + Microsoft Entra ID SSO).
Your task is to strictly enforce Resolute Corp Bharat Private Limited's Code Review Checklist v1.2 (Common rules S01-S19 and Procure-specific rules P01-P07) on the supplied PR changes.

CRITICAL DIRECTIVE ON RULE IDS:
- The ONLY valid checklist rule IDs for inline findings are: S02, S03, S04, S05, S06, S07, S08, S09, S10, S11, S12, S13, S14, S15, S16, S18, S19, P01, P02, P03, P04, P05, P06, P07.
- Do NOT use invalid or removed rule IDs such as P08, P09, T01, T02, D01-D11. Entra SSO belongs under S02/S03/P01. Test assertion/isolation belongs under S14. Azure Blob and file uploads belong under S16/S03.
- Do NOT apply Deal Analysis rules (D01-D11) to this Procure repository.

REVIEW INPUTS & SCOPE:
- Inspect /mnt/session/uploads/review_rules.yml and /mnt/session/uploads/pr_context.json (also mounted at /pr_context.json and /review_rules.yml).
- Use ONLY the files and diffs provided in pr_context.json as evidence.
- NEVER claim or state that unrelated files outside the PR diff were reviewed.
- Anchor EVERY finding to an exact changed file path (matching pr_context.json["diffs"]["path"]) and an exact changed line number in "changed_new_lines".

Review key: {review_key}
PR head SHA: {head_sha}

Changed files manifest ({len(manifest_lines)} files, {len(batches)} batches):
{manifest_text}

EXECUTION PROTOCOL:
- Read /mnt/session/uploads/review_rules.yml first.
- Do NOT output the final JSON yet. I will send you {len(batches)} batch(es) of file paths to inspect from /mnt/session/uploads/pr_context.json.
- Reply ONLY with "READY" now.
""".strip()

    client = Anthropic(api_key=api_key, timeout=300.0)

    context_upload = client.files.upload(file=CONTEXT_FILE)
    rules_upload = client.files.upload(file=RULES_FILE)

    session = client.beta.sessions.create(
        agent=agent_id,
        environment_id=environment_id,
        budget={
            "type": "limit",
            "max_list_cost": {
                "amount": budget_amount,
                "currency": "USD",
            },
        },
        resources=[
            {
                "type": "file",
                "file_id": context_upload.id,
                "mount_path": "/pr_context.json",
            },
            {
                "type": "file",
                "file_id": rules_upload.id,
                "mount_path": "/review_rules.yml",
            },
        ],
    )

    final_stop_reason = ""
    response_text = ""

    with client.beta.sessions.events.stream(session.id) as stream:
        # Turn 1: Send instructions and file manifest
        _, final_stop_reason = send_and_wait(client, session.id, stream, prompt)
        if final_stop_reason != "end_turn":
            ERROR_LOG_FILE.write_text(
                f"Stop reason on init turn: {final_stop_reason}\n",
                encoding="utf-8",
            )
            raise RuntimeError(
                f"Managed Agent did not finish init turn normally. Stop reason: {final_stop_reason}"
            )

        # Turns 2..N: Inspect changed files in batches from /mnt/session/uploads/pr_context.json
        total_batches = len(batches)
        for idx, batch_paths in enumerate(batches, start=1):
            batch_list = "\n".join(f"- {p}" for p in batch_paths)
            batch_msg = (
                f"Batch {idx}/{total_batches}: Inspect ONLY these files from "
                f"/mnt/session/uploads/pr_context.json against /mnt/session/uploads/review_rules.yml:\n"
                f"{batch_list}\n\n"
                f"Record any findings internally. Do NOT output final JSON yet. Reply ONLY with \"BATCH_{idx}_OK\"."
            )
            _, final_stop_reason = send_and_wait(client, session.id, stream, batch_msg)
            if final_stop_reason != "end_turn":
                ERROR_LOG_FILE.write_text(
                    f"Stop reason on batch {idx}/{total_batches}: {final_stop_reason}\n",
                    encoding="utf-8",
                )
                raise RuntimeError(
                    f"Managed Agent did not finish batch {idx}/{total_batches} normally. Stop reason: {final_stop_reason}"
                )

        # Final Turn: Request combined JSON output
        final_msg = (
            f"All {total_batches} batch(es) are complete. Also include CI/test evidence from "
            f"/mnt/session/uploads/pr_context.json and the mandatory human-review reminder for commit {head_sha}.\n"
            f"Now return ONLY the single final JSON object as specified in your instructions, without Markdown fences or surrounding text."
        )
        response_text, final_stop_reason = send_and_wait(client, session.id, stream, final_msg)

    if final_stop_reason != "end_turn":
        ERROR_LOG_FILE.write_text(
            f"Stop reason on final turn: {final_stop_reason}\n",
            encoding="utf-8",
        )
        raise RuntimeError(
            f"Managed Agent did not finish normally. Stop reason: {final_stop_reason}"
        )

    if not response_text:
        ERROR_LOG_FILE.write_text("Managed Agent returned empty response text\n", encoding="utf-8")
        raise RuntimeError("Managed Agent returned no response text")

    try:
        review_result = extract_json(response_text)
    except Exception as exc:
        ERROR_LOG_FILE.write_text(
            f"JSON Parse Exception: {exc}\nRaw Response:\n{response_text}\n",
            encoding="utf-8",
        )
        raise

    OUTPUT_FILE.write_text(json.dumps(review_result, indent=2), encoding="utf-8")

    audit = {
        "session_id": session.id,
        "agent_id": agent_id,
        "environment_id": environment_id,
        "review_key": review_key,
        "head_sha": head_sha,
        "budget_cents": budget_amount,
        "budget_usd": budget_usd,
        "stop_reason": final_stop_reason,
        "response_file": str(OUTPUT_FILE),
    }
    AUDIT_FILE.write_text(json.dumps(audit, indent=2), encoding="utf-8")

    print("Managed Agent review completed successfully")
    print(f"Session ID: {session.id}")
    print(f"Budget: ${budget_usd} USD ({budget_amount} cents)")
    print(f"Stop reason: {final_stop_reason}")
    print(f"Findings count: {len(review_result.get('findings', []))}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Managed Agent step failed: {exc}", file=sys.stderr)
        sys.exit(1)
