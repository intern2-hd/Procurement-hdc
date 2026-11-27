import json
import re
from pathlib import Path

try:
    import yaml

    def load_rules(path: Path) -> dict:
        return yaml.safe_load(path.read_text(encoding="utf-8"))
except ImportError:
    def load_rules(path: Path) -> dict:
        text = path.read_text(encoding="utf-8")
        ids = re.findall(r"^\s*-\s*id:\s*([A-Za-z0-9_-]+)", text, re.MULTILINE)
        return {"rules": [{"id": rid} for rid in ids]}


def normalize_path(value: str) -> str:
    """Normalize repository paths to relative paths without leading slashes."""
    return value.strip().replace("\\", "/").lstrip("/")


RESULT_FILE = Path("review/review_result.json")
CONTEXT_FILE = Path("review/pr_context.json")
RULES_FILE = Path("review/review_rules.yml")

if not RESULT_FILE.exists():
    raise FileNotFoundError("Missing review/review_result.json")

result = json.loads(RESULT_FILE.read_text(encoding="utf-8"))
context = json.loads(CONTEXT_FILE.read_text(encoding="utf-8"))
rules = load_rules(RULES_FILE)

# Allowed rules are strictly S02-S19 and P01-P07 from the checklist
allowed_rules = {rule["id"] for rule in rules.get("rules", [])}
changed_lines = {
    normalize_path(diff["path"]): set(diff.get("changed_new_lines", []))
    for diff in context.get("diffs", [])
}

if not isinstance(result.get("summary"), str):
    raise ValueError("Missing or invalid summary string in review result")

if not isinstance(result.get("findings"), list):
    raise ValueError("Findings must be a list")

valid_findings = []
for index, finding in enumerate(result["findings"], start=1):
    if not isinstance(finding, dict):
        raise ValueError(f"Finding #{index} must be a JSON object")

    rule_id = str(finding.get("rule_id", "")).strip().upper()
    title_lower = str(finding.get("title", "")).lower()

    # 1. Silently discard any human process checks (S01, S17) from inline diff findings
    if (
        rule_id in {"S01", "S17"}
        or "human review" in title_lower
        or "peer review" in title_lower
        or "independent review" in title_lower
    ):
        print(f"Skipping human-process finding from inline comments: [{rule_id}] {finding.get('title')}")
        continue

    # 2. Reject non-checklist IDs (such as P08, P09, T01, T02, D01-D11)
    if rule_id not in allowed_rules:
        print(f"Skipping invalid / non-checklist rule ID: {rule_id}")
        continue

    # 3. Discard findings with confidence 'insufficient_evidence'
    confidence = str(finding.get("confidence", "confirmed")).strip().lower()
    if confidence == "insufficient_evidence":
        print(f"Skipping finding due to insufficient evidence: [{rule_id}] {finding.get('title')}")
        continue
    if confidence not in {"confirmed", "likely_risk", "informational"}:
        confidence = "confirmed"
    finding["confidence"] = confidence

    # 4. Normalize and validate file path
    finding_file = normalize_path(str(finding.get("file", "")))
    if finding_file not in changed_lines:
        print(f"Skipping finding for file not in PR diff: {finding.get('file')}")
        continue
    finding["file"] = finding_file

    # 5. Validate changed line number
    line = finding.get("line")
    if not isinstance(line, int) or line not in changed_lines[finding_file]:
        print(f"Skipping finding for line not in PR changed diff: {finding_file}:{line}")
        continue

    # 6. Validate severity
    severity = str(finding.get("severity", "")).strip().lower()
    if severity not in {"critical", "high", "medium", "low", "enhancement", "suggestion"}:
        raise ValueError(f"Invalid severity value '{severity}' in finding #{index}")
    finding["severity"] = severity

    # 7. Normalize evidence, impact, and recommendation fields
    if "evidence" not in finding and "explanation" in finding:
        finding["evidence"] = finding["explanation"]
    if "impact" not in finding and "explanation" in finding:
        finding["impact"] = finding["explanation"]

    finding["rule_id"] = rule_id
    valid_findings.append(finding)

result["findings"] = valid_findings
RESULT_FILE.write_text(json.dumps(result, indent=2), encoding="utf-8")

print(f"Validation passed: {len(valid_findings)} actionable finding(s) retained.")
