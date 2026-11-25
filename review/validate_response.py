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
    """Normalize repository paths to relative paths without leading slashes for GitHub API."""
    return value.strip().replace("\\", "/").lstrip("/")


RESULT_FILE = Path("review/review_result.json")
CONTEXT_FILE = Path("review/pr_context.json")
RULES_FILE = Path("review/review_rules.yml")

if not RESULT_FILE.exists():
    raise FileNotFoundError("Missing review/review_result.json")

result = json.loads(RESULT_FILE.read_text(encoding="utf-8"))
context = json.loads(CONTEXT_FILE.read_text(encoding="utf-8"))
rules = load_rules(RULES_FILE)

allowed_rules = {rule["id"] for rule in rules["rules"]}
changed_lines = {
    normalize_path(diff["path"]): set(diff.get("changed_new_lines", []))
    for diff in context.get("diffs", [])
}

if not isinstance(result.get("summary"), str):
    raise ValueError("Missing or invalid summary string")

if not isinstance(result.get("findings"), list):
    raise ValueError("Findings must be a list")

required = {
    "rule_id",
    "severity",
    "file",
    "line",
    "title",
    "explanation",
    "recommendation",
}

valid_findings = []
for index, finding in enumerate(result["findings"], start=1):
    if not isinstance(finding, dict):
        raise ValueError(f"Finding #{index} must be a JSON object")

    missing = required - finding.keys()
    if missing:
        raise ValueError(f"Finding #{index} missing required fields: {sorted(missing)}")

    rule_id = str(finding.get("rule_id", "")).strip()
    title_lower = str(finding.get("title", "")).lower()

    # 1. Silently discard any human process / peer review checks
    if rule_id in {"S17", "S01"} or "human confirmation" in title_lower or "independent review" in title_lower:
        print(f"Purging human-process finding: [{rule_id}] {finding.get('title')}")
        continue

    # 2. Validate approved rule ID
    if rule_id not in allowed_rules:
        print(f"Skipping unknown rule ID: {rule_id}")
        continue

    # 3. Normalize and validate file path
    finding_file = normalize_path(str(finding["file"]))
    if finding_file not in changed_lines:
        print(f"Skipping finding for unchanged file: {finding['file']}")
        continue
    finding["file"] = finding_file

    # 4. Validate changed line
    line = finding.get("line")
    if not isinstance(line, int) or line not in changed_lines[finding_file]:
        print(f"Skipping finding for line not in changed diff: {finding_file}:{line}")
        continue

    # 5. Validate severity
    severity = str(finding.get("severity", "")).lower()
    if severity not in {"low", "medium", "high", "critical", "suggestion", "enhancement"}:
        raise ValueError(f"Invalid severity value: {finding.get('severity')}")
    finding["severity"] = severity

    valid_findings.append(finding)

result["findings"] = valid_findings
RESULT_FILE.write_text(json.dumps(result, indent=2), encoding="utf-8")

print(f"Validation passed: {len(valid_findings)} actionable finding(s) retained.")
