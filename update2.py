import json
import re

file_path = r"c:\Users\shiva\Desktop\HairDrama-Internal\client\components\planners\HeroPlanningTab.tsx"
with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Replace handleRaisePR
raise_pr_new = """  const handleRaisePR = async () => {
    const currentPlan = lockedPlans[0];
    if (!currentPlan) return;
    try {
      toast.loading("Raising PR for all procured items...", { id: "pr" });
      const bifurcations = procuredItems.map(item => ({
        sku: item.sku,
        uom: "units", // Should be fetched from item if available
        qty: procuredEdits[item.sku] ?? item.net_required,
        delivery_date: format(new Date(), "yyyy-MM-dd"),
        remarks: Hero Plan PR for ,
      })).filter(b => b.qty > 0);

      if (bifurcations.length === 0) {
        toast.error("No procured items with quantity > 0", { id: "pr" });
        return;
      }

      const prRes = await PRService.postCreatePR({
        sku_bifurcation: bifurcations,
        extra_charges_bifurcation: [],
      });

      await HeroPlannerService.linkDocument(currentPlan.plan_id, "PR", prRes.pr_id || prRes.id);
      toast.success("PR Raised successfully", { id: "pr" });
      loadLockedView(selectedMonths.join(","));
    } catch (e: any) {
      toast.error(e?.body?.message || "Failed to raise PR", { id: "pr" });
    }
  };"""

content = re.sub(
    r"const handleRaisePR = async \([^)]*\) => \{.*?\setIsLockedView\(true\);\s*\}\s*\};\s*",
    "",
    content,
    flags=re.DOTALL,
)  # remove if existing wrongly
content = re.sub(
    r"const handleRaisePR = async \([^)]*\) => \{.*?\catch \(e: any\) \{\s*toast\.error[^}]*\}\s*\}\s*\};",
    raise_pr_new,
    content,
    flags=re.DOTALL,
)

# Replace handleRaiseTicket
raise_ticket_new = """  const handleRaiseTicket = async () => {
    const currentPlan = lockedPlans[0];
    if (!currentPlan) return;
    try {
      toast.loading("Raising Ticket for all in-house items...", { id: "tkt" });

      const lineItems = inhouseItems.map(item => ({
        sku_id: item.product_id,
        qty: inhouseEdits[item.sku] ?? item.net_required
      })).filter(b => b.qty > 0);

      if (lineItems.length === 0) {
        toast.error("No in-house items with quantity > 0", { id: "tkt" });
        return;
      }

      const tktRes = await TicketServices.createAtomicPendencyTicket({
        ticketHeader: {
          owner_id: prekshaUser?.id || 1,
          project_name: Hero Build Plan - ,
          deadline_date: format(new Date(), "yyyy-MM-dd"),
          remarks: "Auto-generated from Hero Planning Tab",
          Assigned_department: "Production",
          ticket_type: "Inventory",
        },
        skuLineItems: lineItems,
        mfg_plan_id: null,
        new_mfg_plan_name: null,
      });

      await HeroPlannerService.linkDocument(currentPlan.plan_id, "TICKET", tktRes.ticket_id || tktRes.id);
      toast.success("Ticket Raised successfully", { id: "tkt" });
      loadLockedView(selectedMonths.join(","));
    } catch (e: any) {
      toast.error(e?.body?.message || "Failed to raise Ticket", { id: "tkt" });
    }
  };"""

content = re.sub(
    r"const handleRaiseTicket = async \([^)]*\) => \{.*?\catch \(e: any\) \{\s*toast\.error[^}]*\}\s*\}\s*\};",
    raise_ticket_new,
    content,
    flags=re.DOTALL,
)

# Now remove the action columns in the table
# 1. Remove the header <TableHead className="text-center">Action</TableHead>
content = content.replace(
    '{isLockedView && <TableHead className="text-center">Action</TableHead>}', ""
)

# 2. Remove the cell logic for procured
#    We can just remove the whole cell using regex
content = re.sub(
    r'\{isLockedView && \(\s*<TableCell className="text-center">.*?</TableCell>\s*\)\}',
    "",
    content,
    flags=re.DOTALL,
)

# Let's add the Plan Level buttons
# Find "Locked Plan" or "Draft Plan" header
plan_buttons = """
            {isLockedView && lockedPlans[0] && (
              <div className="flex gap-2 mr-4">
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
    '{isLockedView && (\\n              <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-300 gap-1">',
    plan_buttons
    + '\\n            {isLockedView && (\\n              <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-300 gap-1">',
)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)
