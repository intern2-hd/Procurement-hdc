import re

file_path = r"c:\Users\shiva\Desktop\HairDrama-Internal\client\components\planners\HeroPlanningTab.tsx"
with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Remove the "Action" column from the TableHeaders
content = content.replace(
    '{isLockedView && <TableHead className="text-center">Action</TableHead>}', ""
)

# 2. Remove the "Action" cell from Procured TableBody
content = re.sub(
    r'\{isLockedView && \(\s*<TableCell className="text-center">.*?</TableCell>\s*\)\}',
    "",
    content,
    flags=re.DOTALL,
)

# 3. Fix colSpan
content = content.replace("colSpan={isLockedView ? 9 : 8}", "colSpan={8}")

# 4. Add the Buttons to the Header
plan_buttons = """
            {isLockedView && lockedPlans[0] && (
              <div className="flex items-center gap-2 mr-4">
                <Button size="sm" variant="outline" className="h-8 gap-2 border-green-200 bg-green-50 text-green-700 hover:bg-green-100" onClick={handleRaisePR}>
                  <Package className="w-4 h-4" /> Raise PR
                </Button>
                <Button size="sm" variant="outline" className="h-8 gap-2 border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100" onClick={handleRaiseTicket}>
                  <ClipboardList className="w-4 h-4" /> Raise Ticket
                </Button>
              </div>
            )}
"""
content = content.replace(
    '{isLockedView && (\n              <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-300 gap-1">',
    plan_buttons
    + '\n            {isLockedView && (\n              <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-300 gap-1">',
)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)
