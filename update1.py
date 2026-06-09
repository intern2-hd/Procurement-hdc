import json
import re

file_path = r"c:\Users\shiva\Desktop\HairDrama-Internal\client\components\planners\HeroPlanningTab.tsx"
with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Replace getLockedPlans(monthsStr) with getLockedPlans()
content = content.replace(
    "await HeroPlannerService.getLockedPlans(monthsStr);",
    "await HeroPlannerService.getLockedPlans();",
)

# In loadLockedView, we need to find the plan_id matching the selected months.
# Since we might not want to write complex regex, let's just replace the whole function.

load_locked_view_new = """  const loadLockedView = async (monthsStr: string) => {
    setIsFetching(true);
    try {
      const allPlans = await HeroPlannerService.getLockedPlans();
      const selectedArr = monthsStr.split(",");
      // Find the plan that exactly matches these months
      const plan = allPlans.find((p: any) =>
        p.months.length === selectedArr.length &&
        p.months.every((m: string) => selectedArr.includes(m))
      );

      if (!plan) {
        toast.error("Could not find a locked plan for these exactly selected months");
        setIsFetching(false);
        return;
      }

      setLockedPlans([{
        plan_id: plan.id,
        status: plan.status,
        name: plan.name,
        documents: plan.documents
      }]); // We store the plan info in lockedPlans array (size 1)

      const dataRes = await HeroPlannerService.getLockedPlanningData(plan.id);
      setProcuredItems(dataRes.procured || []);
      setInhouseItems(dataRes.inhouse || []);

      const pEdits: Record<string, number> = {};
      (dataRes.procured || []).forEach((i: PlanData) => {
        pEdits[i.sku] = i.net_required;
      });
      setProcuredEdits(pEdits);

      const iEdits: Record<string, number> = {};
      (dataRes.inhouse || []).forEach((i: PlanData) => {
        iEdits[i.sku] = i.net_required;
      });
      setInhouseEdits(iEdits);

      setIsLockedView(true);
      setHasGenerated(true);
    } catch {
      toast.error("Failed to load locked plan");
    } finally {
      setIsFetching(false);
    }
  };"""

# Replace loadLockedView
content = re.sub(
    r"const loadLockedView = async \(monthsStr: string\) => \{.*?\setIsFetching\(false\);\s*\}\s*\};",
    load_locked_view_new,
    content,
    flags=re.DOTALL,
)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)
