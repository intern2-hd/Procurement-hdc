import ast
import difflib
import json
import os
import re
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

import requests

API_BASE = os.getenv("GITHUB_API_URL", "https://api.github.com").rstrip("/")
MAX_CHANGED_FILES = 2000
MAX_RELATED_DEPTH = 2
MAX_RELATED_FILES = 60

repo = os.environ["GITHUB_REPOSITORY"]
token = os.environ["GITHUB_TOKEN"]
run_id = os.environ.get("GITHUB_RUN_ID", "")
event_path = Path(os.environ["GITHUB_EVENT_PATH"])

event = json.loads(event_path.read_text(encoding="utf-8"))
pr = event.get("pull_request")
if not pr:
    raise RuntimeError("GITHUB_EVENT_PATH does not contain a pull_request payload")

pr_number = str(pr["number"])
source_commit = pr["head"]["sha"]
target_commit = pr["base"]["sha"]
source_branch = pr["head"]["ref"]
target_branch = pr["base"]["ref"]

headers = {
    "Authorization": f"Bearer {token}",
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
}


def get_json(url: str, params: dict | None = None) -> dict | list:
    response = requests.get(url, headers=headers, params=params, timeout=60)
    response.raise_for_status()
    return response.json()


def get_pr_files() -> list[dict]:
    files = []
    page = 1
    while len(files) < MAX_CHANGED_FILES:
        batch = get_json(
            f"{API_BASE}/repos/{repo}/pulls/{pr_number}/files",
            params={"per_page": 100, "page": page},
        )
        if not batch:
            break
        files.extend(batch)
        if len(batch) < 100:
            break
        page += 1
    return files[:MAX_CHANGED_FILES]


def get_file_content(path: str, commit_sha: str) -> str:
    """Read a file's UTF-8 text at a given commit using local git or GitHub Contents API."""
    clean_path = path.lstrip("/")
    proc = subprocess.run(
        ["git", "show", f"{commit_sha}:{clean_path}"],
        capture_output=True,
        check=False,
    )
    if proc.returncode == 0:
        return proc.stdout.decode("utf-8", errors="replace")

    # Fallback to GitHub Contents API if commit object isn't available locally
    response = requests.get(
        f"{API_BASE}/repos/{repo}/contents/{clean_path}",
        headers={**headers, "Accept": "application/vnd.github.raw+json"},
        params={"ref": commit_sha},
        timeout=60,
    )
    if response.status_code == 404:
        return ""
    response.raise_for_status()
    return response.text


def extract_changed_line_numbers(unified_diff: str) -> tuple[list[int], list[int]]:
    """
    Read unified-diff hunk headers and return exact changed line numbers.

    changed_new_lines:
      Added or modified lines on the PR source/head version.

    changed_old_lines:
      Removed or modified lines on the target/base version.
    """
    changed_old_lines = []
    changed_new_lines = []

    old_line = 0
    new_line = 0

    hunk_pattern = re.compile(
        r"^@@ -(?P<old_start>\d+)(?:,\d+)? "
        r"\+(?P<new_start>\d+)(?:,\d+)? @@"
    )

    for line in unified_diff.splitlines():
        hunk_match = hunk_pattern.match(line)
        if hunk_match:
            old_line = int(hunk_match.group("old_start"))
            new_line = int(hunk_match.group("new_start"))
            continue

        if line.startswith("---") or line.startswith("+++"):
            continue

        if line.startswith("+"):
            changed_new_lines.append(new_line)
            new_line += 1
            continue

        if line.startswith("-"):
            changed_old_lines.append(old_line)
            old_line += 1
            continue

        if line.startswith(" "):
            old_line += 1
            new_line += 1

    return changed_old_lines, changed_new_lines


def related_paths(path: str, content: str) -> list[str]:
    """Follow direct local Python (server/) and TypeScript (client/) imports."""
    clean_path = path.lstrip("/")
    candidates = set()

    if clean_path.endswith(".py"):
        try:
            tree = ast.parse(content)
        except SyntaxError:
            return []
        root = clean_path.split("/", 1)[0]  # e.g. 'server'
        for node in ast.walk(tree):
            modules = []
            if isinstance(node, ast.ImportFrom) and node.module:
                modules = [node.module]
            elif isinstance(node, ast.Import):
                modules = [alias.name for alias in node.names]
            for module in modules:
                if root == "server":
                    candidate_py = f"server/{module.replace('.', '/')}.py"
                    candidate_init = f"server/{module.replace('.', '/')}/__init__.py"
                    if candidate_py != clean_path:
                        candidates.add(candidate_py)
                    if candidate_init != clean_path:
                        candidates.add(candidate_init)
        stem = Path(clean_path).stem
        candidates.add(f"server/tests/test_{stem}.py")

    elif clean_path.endswith((".ts", ".tsx")) and clean_path.startswith("client/"):
        import_pattern = re.compile(r"""(?:from|import)\s+['"]([^'"]+)['"]""")
        parent_dir = Path(clean_path).parent
        for match in import_pattern.finditer(content):
            imp = match.group(1)
            if imp.startswith("@/"):
                base = f"client/{imp[2:]}"
            elif imp.startswith("."):
                base = (parent_dir / imp).as_posix()
                base = os.path.normpath(base).replace("\\", "/")
            else:
                continue
            for ext in ("", ".ts", ".tsx", "/index.ts", "/index.tsx"):
                candidate = f"{base}{ext}"
                if candidate != clean_path:
                    candidates.add(candidate)

    return sorted(candidates)


def collect_junit_test_results() -> list[dict]:
    """Read same-commit Stage 1 & Stage 2 JUnit XML test summaries if present."""
    results_dir = Path("review/ci_results")
    if not results_dir.exists():
        return []

    summaries = []
    for xml_file in sorted(results_dir.rglob("*.xml")):
        try:
            tree = ET.parse(xml_file)
            root = tree.getroot()
            suites = [root] if root.tag == "testsuite" else list(root.findall("testsuite"))
            for suite in suites:
                cases = []
                for tc in suite.findall("testcase"):
                    failure = tc.find("failure")
                    error = tc.find("error")
                    skipped = tc.find("skipped")
                    status = "passed"
                    message = ""
                    if failure is not None:
                        status = "failed"
                        message = (failure.get("message") or "")[:300]
                    elif error is not None:
                        status = "error"
                        message = (error.get("message") or "")[:300]
                    elif skipped is not None:
                        status = "skipped"
                        message = (skipped.get("message") or "")[:300]
                    cases.append({
                        "name": tc.get("name"),
                        "classname": tc.get("classname"),
                        "status": status,
                        "message": message,
                    })
                summaries.append({
                    "file": xml_file.name,
                    "suite": suite.get("name"),
                    "tests": int(suite.get("tests", len(cases))),
                    "failures": int(suite.get("failures", 0)),
                    "errors": int(suite.get("errors", 0)),
                    "skipped": int(suite.get("skipped", 0)),
                    "cases": cases,
                })
        except Exception as exc:
            summaries.append({"file": xml_file.name, "parse_error": str(exc)})
    return summaries


def collect_workflow_jobs() -> list[dict]:
    """Fetch current GitHub Actions workflow job statuses for this run."""
    if not run_id:
        return []
    try:
        data = get_json(f"{API_BASE}/repos/{repo}/actions/runs/{run_id}/jobs")
        return [
            {
                "name": job.get("name"),
                "status": job.get("status"),
                "conclusion": job.get("conclusion"),
                "started_at": job.get("started_at"),
                "completed_at": job.get("completed_at"),
            }
            for job in data.get("jobs", [])
        ]
    except Exception as exc:
        return [{"warning": f"Failed to fetch GitHub jobs: {exc}"}]


pr_files = get_pr_files()

file_contents = []
related_context = []
related_seen = set()
diffs = []
changes = []

for entry in pr_files:
    path = entry["filename"].lstrip("/")
    old_path = (entry.get("previous_filename") or path).lstrip("/")
    status = entry.get("status", "modified")

    changes.append(
        {
            "path": path,
            "old_path": old_path,
            "change_type": status,
            "additions": entry.get("additions", 0),
            "deletions": entry.get("deletions", 0),
        }
    )

    if status != "removed":
        new_content = get_file_content(path, source_commit)
        file_contents.append(
            {
                "path": path,
                "change_type": status,
                "content": new_content,
            }
        )
    else:
        new_content = ""

    old_content = "" if status == "added" else get_file_content(old_path, target_commit)

    unified_diff = "".join(
        difflib.unified_diff(
            old_content.splitlines(keepends=True),
            new_content.splitlines(keepends=True),
            fromfile=f"a/{old_path}",
            tofile=f"b/{path}",
            n=3,
        )
    )

    # Fall back to GitHub patch if local diff is empty (e.g., binary or missing object)
    if not unified_diff and entry.get("patch"):
        unified_diff = entry["patch"]

    changed_old_lines, changed_new_lines = extract_changed_line_numbers(unified_diff)

    diffs.append(
        {
            "path": path,
            "old_path": old_path,
            "change_type": status,
            "unified_diff": unified_diff,
            "changed_old_lines": changed_old_lines,
            "changed_new_lines": changed_new_lines,
        }
    )

related_queue = [(entry["path"], entry["content"], 0) for entry in file_contents]
changed_paths = {entry["path"] for entry in file_contents}
related_omitted = set()

for parent_path, parent_content, depth in related_queue:
    if depth >= MAX_RELATED_DEPTH:
        continue
    for rel_path in related_paths(parent_path, parent_content):
        if rel_path in related_seen or rel_path in changed_paths:
            continue
        if len(related_context) >= MAX_RELATED_FILES:
            related_omitted.add(rel_path)
            continue
        related_seen.add(rel_path)
        rel_content = get_file_content(rel_path, source_commit)
        if rel_content:
            related_context.append(
                {
                    "path": rel_path,
                    "content": rel_content,
                    "included_from": parent_path,
                    "import_depth": depth + 1,
                }
            )
            related_queue.append((rel_path, rel_content, depth + 1))

# Seed core framework configuration context if server code changed
if any(p.startswith("server/") for p in changed_paths):
    for framework_cfg in ("server/core/__init__.py", "server/gunicorn_config.py"):
        if framework_cfg not in related_seen and framework_cfg not in changed_paths:
            cfg_content = get_file_content(framework_cfg, source_commit)
            if cfg_content:
                related_seen.add(framework_cfg)
                related_context.append(
                    {
                        "path": framework_cfg,
                        "content": cfg_content,
                        "included_from": "framework_defaults",
                        "import_depth": 0,
                    }
                )

junit_suites = collect_junit_test_results()
workflow_jobs = collect_workflow_jobs()

static_analysis_findings = []
ruff_report = Path("review/ci_results/ruff-security-report.json")
if ruff_report.exists():
    try:
        static_analysis_findings = json.loads(ruff_report.read_text(encoding="utf-8"))
    except Exception as exc:
        static_analysis_findings = [{"parse_error": str(exc)}]

context = {
    "pull_request": {
        "id": pr["number"],
        "title": pr.get("title"),
        "description": pr.get("body"),
        "source_branch": source_branch,
        "target_branch": target_branch,
        "source_commit": source_commit,
        "target_commit": target_commit,
        "url": pr.get("html_url"),
    },
    "changes": changes,
    "diffs": diffs,
    "file_contents": file_contents,
    "related_context": related_context,
    "context_collection": {
        "max_related_depth": MAX_RELATED_DEPTH,
        "max_related_files": MAX_RELATED_FILES,
        "related_file_limit_reached": bool(related_omitted),
        "omitted_related_paths": sorted(related_omitted),
    },
    "pipeline": {
        "run_id": run_id,
        "jobs": workflow_jobs,
        "junit_test_suites": junit_suites,
        "static_analysis_findings": static_analysis_findings,
        "test_evidence_source": "GitHub Actions Stage 1 & Stage 2 JUnit XML, Ruff security scan, and live workflow jobs",
    },
}

Path("review/pr_context.json").write_text(
    json.dumps(context, indent=2),
    encoding="utf-8",
)

print(f"Collected PR: #{pr_number} ({source_branch} -> {target_branch})")
print(f"Head commit: {source_commit}")
print(f"Changed files: {len(changes)}")
print(f"File contents collected: {len(file_contents)}")
print(f"Related files collected: {len(related_context)}")
print(f"Diffs collected: {len(diffs)}")
print(f"JUnit suites collected: {len(junit_suites)}")
print(f"Workflow jobs collected: {len(workflow_jobs)}")
