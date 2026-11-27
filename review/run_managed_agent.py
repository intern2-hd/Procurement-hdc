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

INJECTION SINK ENFORCEMENT (S06 - ZERO TOLERANCE):
- Any function, method, or helper accepting parameters that interpolates variables into raw SQL or SQLAlchemy text() strings (e.g. text(f"SELECT ... WHERE col = '{{var}}'")) without bind parameters is an IMMEDIATE, DIRECT, CONFIRMED CRITICAL [S06] VULNERABILITY.
- Do NOT downgrade or dismiss raw SQL string interpolation due to "missing caller route in diff" or "variable origin not verified". A function parameter in a database query helper is an untrusted boundary; formatting it directly into raw SQL is an exploitable SQL injection sink.
- Treat OS command injection (subprocess shell=True with variables), XSS in templates/dangerouslySetInnerHTML, and unvalidated URL fetches (SSRF) with the same strictness.

CONFIDENCE & SEVERITY CLASSIFICATION:
For each finding, provide:
1. "confidence":
   - "confirmed": Direct proof in changed lines (e.g. SQL string interpolation, hardcoded secret, missing auth decorator on sensitive endpoint, float money math).
   - "likely_risk": High-probability concurrency/race condition or failure mode directly triggered by changed lines.
   - "insufficient_evidence": DO NOT EMIT INLINE FINDINGS FOR INSUFFICIENT EVIDENCE. Mention any unverified external assumptions only in the PR summary.
   - "informational": Defensive hardening suggestion (only for enhancement or suggestion severity).
2. "severity":
   - "critical": Direct exploitable vulnerability (SQL injection, auth bypass, IDOR/missing permission on sensitive data/action, hardcoded production secret, self-approval bypass).
   - "high": Serious defect (duplicate record race condition, float currency calculation, partial DB commit without rollback, missing server-side role validation, unvalidated file upload/formula injection, CI gate bypass).
   - "medium": Concrete functional correctness defect with localized impact (unbounded query, missing audit log, React hooks/double-submit issue, missing external timeout, broken test assertion).
   - "enhancement": Defensive hardening that does not fix an active exploit (e.g. adding helper-level byte cap when framework cap exists, stricter typing).
   - "suggestion": Non-breaking cosmetic improvement or minor style suggestion.

CI AND TEST EVIDENCE INTEGRITY:
- A passing CI run (JUnit tests passing) is NOT proof that security is safe. Review the code independently.
- If static analysis (e.g. Ruff S608 SQL injection) flags an issue in a changed file, review and report it under its checklist rule (e.g. S06).

MANDATORY HUMAN PROCESS RULES (S01 & S17):
- S01 (Requirement / scope correctness) and S17 (Independent peer review of latest commit) are mandatory human process checks.
- Do NOT create inline diff findings for S01 or S17.
- In your "summary", include explicit evaluation notes for both:
  1. Scope alignment note (S01): whether changes appear focused on the requested scope.
  2. Peer review reminder (S17): "Independent human review of latest commit {head_sha} is required; this automated review is advisory only."

REQUIRED JSON OUTPUT FORMAT:
Return exactly one JSON object:
{{
  "summary": "Concise summary covering PR scope, checklist areas evaluated, CI status note, S01 requirement check, and mandatory S17 peer review reminder.",
  "findings": [
    {{
      "rule_id": "S06",
      "severity": "critical",
      "confidence": "confirmed",
      "file": "server/core/libs/sample_pr_review_check.py",
      "line": 9,
      "title": "SQL Injection in lookup_product_by_sku via string interpolation in text()",
      "evidence": "query = text(f\"SELECT id, sku, name FROM products WHERE sku = '{{sku}}'\")",
      "impact": "Direct SQL injection sink allowing arbitrary query manipulation via sku parameter.",
      "recommendation": "Use bound parameter: text(\"SELECT id, sku, name FROM products WHERE sku = :sku\"), {{\"sku\": sku}}"
    }}
  ]
}}
If no actionable findings exist, return "findings": [].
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
