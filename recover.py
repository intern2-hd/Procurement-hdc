import json
import os

log_path = r"C:\Users\shiva\.gemini\antigravity-ide\brain\d89d5054-9aac-4cc1-9f42-378feb19916d\.system_generated\logs\transcript.jsonl"
out_path = r"C:\Users\shiva\.gemini\antigravity-ide\brain\89f23378-07e7-49b7-aaaf-9814be581654\scratch\recovered_code.txt"

os.makedirs(os.path.dirname(out_path), exist_ok=True)

with open(log_path, "r", encoding="utf-8") as f, open(
    out_path, "w", encoding="utf-8"
) as out:
    for line in f:
        try:
            data = json.loads(line)
            if data.get("type") == "TOOL_RESPONSE":
                content = data.get("content", "")
                if (
                    "hero_planner.py" in content
                    or "page.tsx" in content
                    or "Hero" in content
                ):
                    out.write(f'--- STEP {data.get("step_index")} ---\n')
                    # If it's very large, just take the first 2000 chars, but if it has view_file output we want it all
                    out.write(content + "\n\n")
        except Exception:
            pass
