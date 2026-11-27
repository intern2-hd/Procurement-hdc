import json
import subprocess
import sys
from pathlib import Path

def test_pipeline():
    mock_context = {
        "diffs": [
            {
                "path": "server/core/libs/sample_pr_review_check.py",
                "changed_new_lines": [9, 10, 15]
            }
        ]
    }
    mock_result = {
        "summary": "Scope verified against S01. S17 independent peer review required for latest commit.",
        "findings": [
            {
                "rule_id": "S06",
                "severity": "critical",
                "confidence": "confirmed",
                "file": "server/core/libs/sample_pr_review_check.py",
                "line": 9,
                "title": "SQL Injection in lookup_product_by_sku",
                "evidence": "query = text(f\"SELECT...\")",
                "impact": "Arbitrary SQL execution",
                "recommendation": "Use bound parameters"
            },
            {
                "rule_id": "S17",
                "severity": "high",
                "confidence": "confirmed",
                "file": "server/core/libs/sample_pr_review_check.py",
                "line": 9,
                "title": "Independent peer review needed",
                "explanation": "Must be reviewed by another peer",
                "recommendation": "Get peer review"
            },
            {
                "rule_id": "P08",
                "severity": "critical",
                "file": "server/core/libs/sample_pr_review_check.py",
                "line": 10,
                "title": "Old Entra check",
                "recommendation": "fix"
            },
            {
                "rule_id": "S16",
                "severity": "enhancement",
                "confidence": "insufficient_evidence",
                "file": "server/core/libs/sample_pr_review_check.py",
                "line": 15,
                "title": "Upload size check",
                "recommendation": "add cap"
            }
        ]
    }

    Path("review/pr_context.json").write_text(json.dumps(mock_context, indent=2), encoding="utf-8")
    Path("review/review_result.json").write_text(json.dumps(mock_result, indent=2), encoding="utf-8")

    # Run validate_response.py
    proc = subprocess.run([sys.executable, "review/validate_response.py"], capture_output=True, text=True)
    print("validate_response output:\n", proc.stdout)
    if proc.returncode != 0:
        print("validate_response stderr:\n", proc.stderr)
        raise RuntimeError("validate_response failed")

    res = json.loads(Path("review/review_result.json").read_text(encoding="utf-8"))
    findings = res["findings"]
    print("Validated findings count:", len(findings))
    for f in findings:
        print(f"  - [{f['severity'].upper()}] [{f['rule_id']}] {f['file']}:{f['line']} -> {f['title']}")

    assert len(findings) == 1, f"Expected exactly 1 finding, got {len(findings)}"
    assert findings[0]["rule_id"] == "S06"
    assert findings[0]["severity"] == "critical"

    # Test merge-blocking gate logic
    blocking = [f for f in findings if f.get("severity") in ("critical", "high")]
    print(f"Merge-blocking findings count: {len(blocking)}")
    assert len(blocking) == 1, "Expected 1 blocking finding"
    print("Merge-blocking gate verification: SUCCESS (Correctly identifies S06 as blocking)")

    # Clean up
    Path("review/pr_context.json").unlink(missing_ok=True)
    Path("review/review_result.json").unlink(missing_ok=True)
    print("All review pipeline unit tests passed successfully!")

if __name__ == "__main__":
    test_pipeline()
