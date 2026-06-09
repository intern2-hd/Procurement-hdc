import json
import os

log_path = r"C:\Users\shiva\.gemini\antigravity-ide\brain\fc08d63d-778e-46b6-9fcc-30da9bdd2082\.system_generated\logs\transcript.jsonl"
out_path = r"C:\Users\shiva\.gemini\antigravity-ide\brain\89f23378-07e7-49b7-aaaf-9814be581654\scratch\fc08_hero_planner.txt"

os.makedirs(os.path.dirname(out_path), exist_ok=True)

with open(log_path, "r", encoding="utf-8") as f, open(
    out_path, "w", encoding="utf-8"
) as out:
    for line in f:
        try:
            data = json.loads(line)
            if data.get("type") == "TOOL_RESPONSE":
                content = data.get("content", "")
                if "hero_planner.py" in content:
                    out.write(f'--- STEP {data.get("step_index")} ---\n')
                    out.write(content + "\n\n")
        except Exception:
            pass
