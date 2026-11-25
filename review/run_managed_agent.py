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

    prompt = f"""
You are a read-only code and security reviewer for one GitHub pull request on the HairDrama Internal / Procure-HDC application (Flask/SQLAlchemy/Alembic/PostgreSQL/Redis/Azure Blob backend + Next.js/TypeScript frontend + Microsoft Entra ID SSO).
Your task is to identify actionable defects introduced or materially worsened by the supplied changes. Prioritize accurate findings over the number of findings.

REVIEW INPUTS
Inspect:
- /mnt/session/uploads/review_rules.yml
- /mnt/session/uploads/pr_context.json
Use only these inputs as evidence. Anchor every finding to a changed file and changed new line listed in pr_context.json["diffs"].
The "file" field MUST match the exact path string in pr_context.json["diffs"] (no leading slash, e.g. "server/core/apis/user/user.py").

HUMAN AND PROCESS REQUIREMENTS (MANDATORY)
- S01 and S17 are human process responsibilities managed by GitHub branch protection rules.
- NEVER create an inline finding for S17, missing approvals, or human verification reminders.
- Missing human approval information is not a code defect and must NOT receive a severity.
- Include in your summary only once: "Independent human review is required; this automated review is advisory only."

REFRACTORING, NAMING, AND INITIALIZATION
- Do NOT report naming conventions, formatting, or variable names as defects.
- Refactoring direct client/SDK setup to a lazy getter helper (e.g., _get_blob_service_client()) is an intentional pattern to prevent import-time crashes. Do NOT report this as a defect.
- A broad exception handler or print statement in an auxiliary notification helper (like email alerts) is NOT a high or critical vulnerability.

SEVERITY & CATEGORIZATION (RESOLUTE ENGINEERING GUIDE)
- critical: Direct, evidenced path to catastrophic impact (remote command execution, auth/Entra bypass, SQL injection, real leaked production secrets, destructive production DB loss).
- high: Directly evidenced major functional defect or security risk (race conditions producing duplicate POs/invoices/records, financial calculation corruption, broken Alembic migration graph, IDOR/unauthorized role escalation).
- medium: Concrete functional correctness defect with limited scope, unhandled primary workflow error, or broken test assertion.
- enhancement: Defensive hardening, missing guardrails, or architectural improvements that do not break basic happy-path functionality (e.g., adding file upload size limits, Pydantic/Marshmallow schema bounds, adding historical audit snapshots).
- suggestion: Minor code quality, non-fatal edge case, or defensive refactoring suggestion.
Do NOT label defensive hardening or enhancements as medium or high. Assign enhancement or suggestion to non-breaking improvements.

OUTPUT FORMAT
Return exactly one JSON object with this structure:
{{
  "summary": "Brief scope, material evidence limitations, CI pass/fail note, and human review reminder.",
  "findings": [
    {{
      "rule_id": "An approved rule ID from review_rules.yml",
      "severity": "suggestion|enhancement|low|medium|high|critical",
      "file": "exact/path/from/context.diffs",
      "line": 1,
      "title": "Specific concise defect title",
      "explanation": "Concrete trigger, behavior, and consequence supported by the supplied code.",
      "recommendation": "Concrete fix."
    }}
  ]
}}
Use an empty findings array [] when no actionable defect is established.
Return JSON only, without Markdown fences or surrounding commentary.

Review key: {review_key}
PR head SHA: {head_sha}

Approved review rules:
--- REVIEW RULES START ---
{rules_text}
--- REVIEW RULES END ---

PR context and same-commit pipeline evidence:
--- PR CONTEXT START ---
{json.dumps(context, indent=2)}
--- PR CONTEXT END ---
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

    response_parts = []
    final_stop_reason = ""

    with client.beta.sessions.events.stream(session.id) as stream:
        client.beta.sessions.events.send(
            session.id,
            events=[
                {
                    "type": "user.message",
                    "content": [{"type": "text", "text": prompt}],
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

    if final_stop_reason != "end_turn":
        ERROR_LOG_FILE.write_text(
            f"Stop reason: {final_stop_reason}\nParts collected: {len(response_parts)}\n",
            encoding="utf-8",
        )
        raise RuntimeError(
            f"Managed Agent did not finish normally. Stop reason: {final_stop_reason}"
        )

    response_text = "\n".join(response_parts).strip()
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
