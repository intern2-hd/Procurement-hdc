import json
import os
import sys
from pathlib import Path

import requests

RESULT_FILE = Path("review/review_result.json")

if not RESULT_FILE.exists():
    print("No review/review_result.json found. Skipping comment posting.")
    sys.exit(0)

result = json.loads(RESULT_FILE.read_text(encoding="utf-8"))

api_base = os.getenv("GITHUB_API_URL", "https://api.github.com").rstrip("/")
repo = os.environ["GITHUB_REPOSITORY"]
pr_number = os.environ["PR_NUMBER"]
head_sha = os.environ["HEAD_SHA"]
token = os.environ["GITHUB_TOKEN"]
review_key = os.environ.get("REVIEW_KEY", "").strip()

headers = {
    "Authorization": f"Bearer {token}",
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
}

marker = (
    f"<!-- claude-pr-review:{review_key} -->"
    if review_key
    else "<!-- claude-pr-review -->"
)

issue_comments_url = f"{api_base}/repos/{repo}/issues/{pr_number}/comments"
review_comments_url = f"{api_base}/repos/{repo}/pulls/{pr_number}/comments"


def fetch_paginated(url: str) -> list[dict]:
    items = []
    page = 1
    while True:
        resp = requests.get(url, headers=headers, params={"per_page": 100, "page": page}, timeout=30)
        if not resp.ok:
            print(f"Warning: Failed to fetch {url} (HTTP {resp.status_code})")
            break
        batch = resp.json()
        if not batch:
            break
        items.extend(batch)
        if len(batch) < 100:
            break
        page += 1
    return items


existing_issue_comments = fetch_paginated(issue_comments_url)
existing_review_comments = fetch_paginated(review_comments_url)


def summary_already_posted() -> bool:
    return any(marker in (c.get("body") or "") for c in existing_issue_comments)


def inline_already_posted(file_path: str, line: int) -> bool:
    for c in existing_review_comments:
        if marker in (c.get("body") or "") and c.get("path") == file_path and c.get("line") == line:
            return True
    return False


def post_issue_comment(body: str, label: str) -> None:
    resp = requests.post(issue_comments_url, headers=headers, json={"body": body}, timeout=30)
    if not resp.ok:
        raise RuntimeError(f"GitHub issue comment failed for {label}: HTTP {resp.status_code}: {resp.text[:500]}")
    print(f"Posted GitHub PR comment: {label}")


summary = str(result.get("summary", "")).strip()
findings = result.get("findings", [])

# 1. Post top-level summary comment if not already posted
if summary_already_posted():
    print("Summary comment for this review key already exists. Skipping duplicate summary.")
else:
    post_issue_comment(f"## Claude PR Review\n\n{summary}\n\n{marker}", "summary")

# 2. Post inline finding comments
new_comments_posted = 0
fallback_notes = []

for index, finding in enumerate(findings, start=1):
    file_path = str(finding["file"]).lstrip("/")
    line = int(finding["line"])

    if inline_already_posted(file_path, line):
        print(f"Finding at {file_path}:{line} already exists. Skipping duplicate.")
        continue

    severity_str = str(finding.get("severity", "medium")).upper()
    rule_id = str(finding.get("rule_id", "")).strip()
    title_str = str(finding.get("title", "")).strip()
    explanation_str = str(finding.get("explanation", "")).strip()
    recommendation_str = str(finding.get("recommendation", "")).strip()

    body = (
        f"**{severity_str} [{rule_id}]: {title_str}**\n\n"
        f"{explanation_str}\n\n"
        f"**Fix:** {recommendation_str}\n\n"
        f"{marker}"
    )

    payload = {
        "body": body,
        "commit_id": head_sha,
        "path": file_path,
        "line": line,
        "side": "RIGHT",
    }

    resp = requests.post(review_comments_url, headers=headers, json=payload, timeout=30)
    if resp.ok:
        print(f"Posted GitHub inline comment: finding {index} ({file_path}:{line})")
        new_comments_posted += 1
    elif resp.status_code == 422:
        # GitHub rejects inline comments if the diff line is outside visible hunk range; fall back safely.
        print(
            f"Warning: GitHub rejected inline placement for {file_path}:{line} (HTTP 422). "
            "Posting in fallback summary comment."
        )
        fallback_notes.append(f"### `{file_path}:{line}`\n{body}")
    else:
        raise RuntimeError(
            f"GitHub inline comment failed for finding {index} ({file_path}:{line}): "
            f"HTTP {resp.status_code}: {resp.text[:500]}"
        )

if fallback_notes:
    fallback_body = (
        "## Additional Findings (Outside Inline Diff Placement)\n\n"
        + "\n---\n".join(fallback_notes)
    )
    post_issue_comment(fallback_body, "fallback findings")

print(
    f"Completed review posting: {new_comments_posted} inline comment(s) posted, "
    f"{len(fallback_notes)} fallback comment(s)."
)
