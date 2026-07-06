"""Reattach client<->server API-call edges to graphify-out/graph.json.

graphify's own AST extraction only sees same-language calls (Python-to-Python,
TS-to-TS) - it has no way to know that a client fetch() and a Flask route are
the same HTTP call. This script closes that gap deterministically:

1. Parse server/core/apis/__init__.py to get each Flask blueprint's URL prefix
   and the file that defines it.
2. Regex each blueprint file's `@blueprint.route(...)` decorators to get
   (method, path, function name).
3. Regex every client/middleware/services/**/*.ts file's generated
   `{ method: "...", url: "..." }` call objects to get the same shape.
4. Match client calls to server routes on (method, normalized path) and add a
   `calls_api` edge (confidence EXTRACTED, 1.0) between the two graph nodes.
5. Recluster the graph now that cross-boundary edges exist, relabel
   communities from their dominant file path, and regenerate
   GRAPH_REPORT.md + graph.html.

Every graphify rebuild (via the AST extractor) regenerates graph.json from
scratch and would silently drop these edges - that's why this script must run
AFTER every graphify rebuild, not just once. It is called from
.git/hooks/post-commit and .git/hooks/post-merge.

Safe to run standalone: `python scripts/graphify_api_link.py`
No LLM calls, no network access, pure regex + AST-produced graph.json.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GRAPH_PATH = ROOT / "graphify-out" / "graph.json"
DETECT_CACHE_PATH = ROOT / "graphify-out" / ".graphify_api_link_detect.json"


def norm_path(p):
    p = p.rstrip("/")
    p = re.sub(r"<[^>]+>", "{param}", p)  # Flask converters: <int:id> -> {param}
    return p.lower()


def build_node_index(nodes):
    index = {}
    for n in nodes:
        sf = (n.get("source_file") or "").replace("\\", "/")
        label = (n.get("label") or "").strip()
        m = re.match(r"^\.?([A-Za-z0-9_]+)\(\)$", label)
        if m:
            index[(sf, m.group(1).lower())] = n["id"]
    return index


def parse_server_routes():
    init_path = ROOT / "server" / "core" / "apis" / "__init__.py"
    if not init_path.exists():
        return []
    init_text = init_path.read_text(encoding="utf-8")

    import_map = {}
    for m in re.finditer(
        r"from\s+(core\.apis[\w.]*)\s+import\s+(\([^)]*\)|[^\n(]+)", init_text
    ):
        module = m.group(1)
        names = [x.strip() for x in re.split(r"[,\n()]", m.group(2)) if x.strip()]
        file_path = "server/" + module.replace(".", "/") + ".py"
        for nm in names:
            import_map[nm] = file_path

    route_block_match = re.search(r"ALL_API_ROUTES\s*=\s*\[(.*?)\]", init_text, re.S)
    prefix_map = {}
    if route_block_match:
        for m in re.finditer(
            r'\(\s*([\w]+)\s*,\s*["\']([^"\']+)["\']\s*\)', route_block_match.group(1)
        ):
            prefix_map[m.group(1)] = m.group(2)

    routes = []
    for var_name, prefix in prefix_map.items():
        file_path = import_map.get(var_name)
        if not file_path or not (ROOT / file_path).exists():
            continue
        text = (ROOT / file_path).read_text(encoding="utf-8", errors="replace")
        for m in re.finditer(
            r"@"
            + re.escape(var_name)
            + r'\.route\(\s*["\']([^"\']*)["\'](?:.*?methods\s*=\s*\[([^\]]*)\])?.*?\)\s*\n'
            r"(?:@[^\n]*\n)*"
            r"def\s+(\w+)\s*\(",
            text,
            re.S,
        ):
            route_path, methods_raw, func_name = m.groups()
            methods = ["GET"]
            if methods_raw:
                methods = [
                    mm.strip().strip("\"'").upper()
                    for mm in methods_raw.split(",")
                    if mm.strip()
                ]
            full_path = norm_path(prefix + route_path)
            for method in methods:
                routes.append((method, full_path, file_path, func_name))
    return routes


def parse_client_calls():
    calls = []
    services_dir = ROOT / "client" / "middleware" / "services"
    if not services_dir.exists():
        return calls
    for f in services_dir.rglob("*.ts"):
        text = f.read_text(encoding="utf-8", errors="replace")
        rel = str(f.relative_to(ROOT)).replace("\\", "/")
        method_starts = [
            (mm.start(), mm.group(1))
            for mm in re.finditer(r"static\s+(\w+)\s*\(", text)
        ]
        for m in re.finditer(
            r'method:\s*["\'](\w+)["\']\s*,\s*\n?\s*url:\s*[`"\']([^`"\']*)[`"\']',
            text,
        ):
            method, url = m.groups()
            url_norm = norm_path(re.sub(r"\$\{[^}]*\}", "{param}", url))
            pos = m.start()
            func_name = None
            for start, name in method_starts:
                if start <= pos:
                    func_name = name
                else:
                    break
            if func_name:
                calls.append((method.upper(), url_norm, rel, func_name))
    return calls


def build_api_edges(node_index):
    server_routes = parse_server_routes()
    client_calls = parse_client_calls()

    server_lookup = {}
    for method, path, file, func in server_routes:
        server_lookup.setdefault((method, path), []).append((file, func))

    edges = []
    matched, unmatched = 0, 0
    for method, path, file, func in client_calls:
        targets = server_lookup.get((method, path))
        client_id = node_index.get((file, func.lower()))
        if not targets or not client_id:
            unmatched += 1
            continue
        for sfile, sfunc in targets:
            server_id = node_index.get((sfile, sfunc.lower()))
            if not server_id:
                continue
            edges.append(
                {
                    "relation": "calls_api",
                    "confidence": "EXTRACTED",
                    "confidence_score": 1.0,
                    "source_file": file,
                    "source_location": None,
                    "weight": 1.0,
                    "source": client_id,
                    "target": server_id,
                }
            )
            matched += 1

    seen = set()
    deduped = []
    for e in edges:
        key = (e["source"], e["target"])
        if key not in seen:
            seen.add(key)
            deduped.append(e)
    print(
        f"[graphify-api-link] server routes={len(server_routes)} client calls={len(client_calls)} "
        f"matched={matched} unmatched={unmatched} edges={len(deduped)}"
    )
    return deduped


def derive_labels(communities, node_lookup):
    from collections import Counter

    labels = {}
    for cid, members in communities.items():
        counter = Counter()
        for m in members:
            n = node_lookup.get(m)
            if not n:
                continue
            sf = (n.get("source_file") or "").replace("\\", "/")
            parts = [p for p in sf.split("/") if p]
            if parts:
                fname = parts[-1].rsplit(".", 1)[0]
                dirn = parts[-2] if len(parts) > 1 else ""
                top = parts[0] if parts else ""
                key = f"{top}:{dirn}/{fname}" if dirn else f"{top}:{fname}"
                counter[key] += 1
        if counter:
            top = counter.most_common(1)[0][0]
            labels[cid] = (
                top.replace("_", " ").replace("/", " - ").replace(":", " ").title()
            )
        else:
            labels[cid] = f"Community {cid}"
    return labels


def main():
    if not GRAPH_PATH.exists():
        print(
            "[graphify-api-link] no graphify-out/graph.json - skipping (run /graphify first)"
        )
        return

    from networkx.readwrite import json_graph
    from graphify.cluster import cluster, score_all
    from graphify.analyze import god_nodes, surprising_connections, suggest_questions
    from graphify.report import generate
    from graphify.export import to_json, to_html
    from graphify.detect import detect

    graph_data = json.loads(GRAPH_PATH.read_text(encoding="utf-8"))
    node_index = build_node_index(graph_data["nodes"])
    node_ids = {n["id"] for n in graph_data["nodes"]}
    node_lookup = {n["id"]: n for n in graph_data["nodes"]}

    api_edges = build_api_edges(node_index)
    existing = {(l["source"], l["target"]) for l in graph_data["links"]}
    added = 0
    for e in api_edges:
        if e["source"] not in node_ids or e["target"] not in node_ids:
            continue
        key = (e["source"], e["target"])
        if key in existing:
            continue
        graph_data["links"].append(e)
        existing.add(key)
        added += 1
    print(f"[graphify-api-link] injected {added} calls_api edges")

    G = json_graph.node_link_graph(graph_data, edges="links")
    communities = cluster(G)
    cohesion = score_all(G, communities)
    gods = god_nodes(G)
    surprises = surprising_connections(G, communities)
    labels = derive_labels(communities, node_lookup)
    questions = suggest_questions(G, communities, labels)

    to_json(G, communities, str(GRAPH_PATH), force=True)

    try:
        d1 = detect(ROOT / "server")
        d2 = detect(ROOT / "client")
        files1, files2 = d1.get("files", {}), d2.get("files", {})
        merged_files = {
            cat: files1.get(cat, []) + files2.get(cat, [])
            for cat in ("code", "document", "paper", "image", "video")
        }
        detection = {
            "total_files": sum(len(v) for v in merged_files.values()),
            "total_words": d1.get("total_words", 0) + d2.get("total_words", 0),
            "files": merged_files,
            "skipped_sensitive": [],
            "scan_root": ".",
        }
    except Exception:
        detection = {
            "total_files": G.number_of_nodes(),
            "total_words": 0,
            "files": {},
            "skipped_sensitive": [],
        }

    report = generate(
        G,
        communities,
        cohesion,
        labels,
        gods,
        surprises,
        detection,
        {"input": 0, "output": 0},
        ".",
        suggested_questions=questions,
    )
    (ROOT / "graphify-out" / "GRAPH_REPORT.md").write_text(report, encoding="utf-8")
    (ROOT / "graphify-out" / ".graphify_labels.json").write_text(
        json.dumps({str(k): v for k, v in labels.items()}, ensure_ascii=False),
        encoding="utf-8",
    )

    try:
        to_html(
            G,
            communities,
            str(ROOT / "graphify-out" / "graph.html"),
            community_labels=labels,
        )
    except Exception as exc:
        print(f"[graphify-api-link] html export skipped: {exc}")

    print(
        f"[graphify-api-link] done: {G.number_of_nodes()} nodes, {G.number_of_edges()} edges, "
        f"{len(communities)} communities"
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[graphify-api-link] failed (non-fatal): {exc}", file=sys.stderr)
