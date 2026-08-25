"use client";

import React, { useState, useEffect } from "react";
import { TaskService } from "@/middleware/services/warehouse/TaskService";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Progress } from "@/components/ui/progress";

export default function TaskManagementPage() {
  const [loading, setLoading] = useState(true);
  
  // Data states
  const [workers, setWorkers] = useState<any[]>([]);
  const [taskGroups, setTaskGroups] = useState<any[]>([]);
  const [pendingSkus, setPendingSkus] = useState<any[]>([]);
  
  // Sidebar state
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [updateQty, setUpdateQty] = useState("");

  // Modal & Form states
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedSku, setSelectedSku] = useState("");
  const [mainAssignments, setMainAssignments] = useState([{ worker_id: "", assigned_qty: "" }]);
  const [subtasks, setSubtasks] = useState<any[]>([]);
  const [newSubtaskName, setNewSubtaskName] = useState("");
  const [assignLoading, setAssignLoading] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const skusRes = await TaskService.getPendingSkus();
      setPendingSkus(Array.isArray(skusRes) ? skusRes : []);
    } catch (e) {
      console.error("Failed to load pending SKUs", e);
    }
    try {
      const workersRes = await TaskService.getAvailableWorkers();
      setWorkers(Array.isArray(workersRes) ? workersRes : []);
    } catch (e) {
      console.error("Failed to load workers", e);
    }
    try {
      const tasksRes = await TaskService.getTasks();
      setTaskGroups(Array.isArray(tasksRes) ? tasksRes : []);
    } catch (e) {
      console.error("Failed to load tasks", e);
    }
    setLoading(false);
  };

  const resetForm = () => {
    setSelectedSku("");
    setMainAssignments([{ worker_id: "", assigned_qty: "" }]);
    setSubtasks([]);
    setNewSubtaskName("");
  };

  const handleAddMainAssignment = () => {
    setMainAssignments([...mainAssignments, { worker_id: "", assigned_qty: "" }]);
  };

  const handleRemoveMainAssignment = (index: number) => {
    const updated = [...mainAssignments];
    updated.splice(index, 1);
    setMainAssignments(updated);
  };

  const handleMainAssignmentChange = (index: number, field: string, value: string) => {
    const updated: any = [...mainAssignments];
    updated[index][field] = value;
    setMainAssignments(updated);
  };

  const handleAddSubtask = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && newSubtaskName.trim()) {
      e.preventDefault();
      setSubtasks([...subtasks, { name: newSubtaskName.trim(), assignments: [{ worker_id: "", assigned_qty: "" }] }]);
      setNewSubtaskName("");
    }
  };

  const handleRemoveSubtask = (index: number) => {
    const updated = [...subtasks];
    updated.splice(index, 1);
    setSubtasks(updated);
  };

  const handleAddSubtaskAssignment = (subtaskIndex: number) => {
    const updated = [...subtasks];
    updated[subtaskIndex].assignments.push({ worker_id: "", assigned_qty: "" });
    setSubtasks(updated);
  };

  const handleRemoveSubtaskAssignment = (subtaskIndex: number, assignmentIndex: number) => {
    const updated = [...subtasks];
    updated[subtaskIndex].assignments.splice(assignmentIndex, 1);
    setSubtasks(updated);
  };

  const handleSubtaskAssignmentChange = (subtaskIndex: number, assignmentIndex: number, field: string, value: string) => {
    const updated = [...subtasks];
    updated[subtaskIndex].assignments[assignmentIndex][field] = value;
    setSubtasks(updated);
  };

  const handleSaveWork = async () => {
    if (!selectedSku) {
      toast.error("Please select a SKU");
      return;
    }

    const validMainAssignments = mainAssignments
      .filter(a => a.worker_id && a.assigned_qty)
      .map(a => ({ worker_id: parseInt(a.worker_id), assigned_qty: parseInt(a.assigned_qty) }));

    const validSubtasks = subtasks.map(st => ({
      name: st.name,
      assignments: st.assignments
        .filter((a: any) => a.worker_id && a.assigned_qty)
        .map((a: any) => ({ worker_id: parseInt(a.worker_id), assigned_qty: parseInt(a.assigned_qty) }))
    })).filter(st => st.assignments.length > 0 || st.name);

    if (validMainAssignments.length === 0 && validSubtasks.length === 0) {
      toast.error("Please add at least one valid worker assignment.");
      return;
    }

    setAssignLoading(true);
    try {
      await TaskService.createTask({
        ticket_id: parseInt(selectedSku),
        main_assignments: validMainAssignments,
        subtasks: validSubtasks
      });
      toast.success("Work assigned successfully");
      resetForm();
      setModalOpen(false);
      loadData();
    } catch (error) {
      console.error(error);
      toast.error("Failed to assign work");
    } finally {
      setAssignLoading(false);
    }
  };

  const openTaskSidebar = (task: any) => {
    setSelectedTask(task);
    setUpdateQty(task.completed_qty?.toString() || "0");
    setSidebarOpen(true);
  };

  const handleUpdateQty = async () => {
    if (!selectedTask) return;
    try {
      await TaskService.updateTaskQty(selectedTask.id, parseInt(updateQty || "0"));
      toast.success("Quantity updated successfully");
      loadData();
      setSidebarOpen(false);
    } catch (error) {
      toast.error("Failed to update quantity");
    }
  };

  const handleSendToApprove = async () => {
    if (!selectedTask) return;
    try {
      await TaskService.sendToApprove(selectedTask.id);
      toast.success("Task sent for approval");
      loadData();
      setSidebarOpen(false);
    } catch (error) {
      toast.error("Failed to send to approve");
    }
  };

  const handleApprove = async (taskId: number) => {
    try {
      await TaskService.approveTask(taskId);
      toast.success("Task approved successfully");
      loadData();
    } catch (error) {
      toast.error("Failed to approve task");
    }
  };

  const handleReject = async (taskId: number) => {
    try {
      await TaskService.rejectTask(taskId);
      toast.success("Task rejected");
      loadData();
    } catch (error) {
      toast.error("Failed to reject task");
    }
  };

  // KPI Calculations
  const totalPendingQty = pendingSkus.reduce((sum, sku) => sum + sku.pending_qty, 0);
  
  // Flatten assignments for KPIs and Kanban
  const allAssignments = taskGroups.flatMap(group => 
    group.assignments.map((a: any) => ({
      ...a,
      group_name: group.name,
      ticket_id: group.ticket_id
    }))
  );
  
  const activeTasks = allAssignments.filter(a => a.status !== "COMPLETED").length;
  const completedTasks = allAssignments.filter(a => a.status === "COMPLETED").length;

  const addedWorkByTicket = taskGroups.reduce((acc: any, group: any) => {
    if (!acc[group.ticket_id]) {
      acc[group.ticket_id] = { ticket_id: group.ticket_id, groups: [] };
    }
    acc[group.ticket_id].groups.push(group);
    return acc;
  }, {});
  
  const addedWorkList = Object.values(addedWorkByTicket) as any[];

  const handleEditWork = (ticketId: number) => {
    setSelectedSku(ticketId.toString());
    const ticketGroups = taskGroups.filter((g: any) => g.ticket_id === ticketId);
    
    // Find main task
    const mainGroup = ticketGroups.find((g: any) => !g.is_subtask);
    if (mainGroup && mainGroup.assignments.length > 0) {
      setMainAssignments(mainGroup.assignments.map((a: any) => ({
        worker_id: a.worker_id?.toString() || "",
        assigned_qty: a.assigned_qty?.toString() || ""
      })));
    } else {
      setMainAssignments([{ worker_id: "", assigned_qty: "" }]);
    }
    
    // Find subtasks
    const subGroups = ticketGroups.filter((g: any) => g.is_subtask);
    if (subGroups.length > 0) {
      setSubtasks(subGroups.map((g: any) => ({
        name: g.name,
        assignments: g.assignments.length > 0 ? g.assignments.map((a: any) => ({
          worker_id: a.worker_id?.toString() || "",
          assigned_qty: a.assigned_qty?.toString() || ""
        })) : [{ worker_id: "", assigned_qty: "" }]
      })));
    } else {
      setSubtasks([]);
    }
    
    setModalOpen(true);
  };

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-100px)] items-center justify-center">
        <Loader2 className="w-12 h-12 text-primary animate-spin" />
      </div>
    );
  }

  const columns = [
    { id: "PENDING", title: "Pending" },
    { id: "IN_PROGRESS", title: "In Progress" },
    { id: "UNDER_REVIEW", title: "Under Review" },
    { id: "COMPLETED", title: "Completed" },
  ];

  const selectedSkuData = pendingSkus.find(s => s.ticket_id.toString() === selectedSku);

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Task Management</h1>
          <p className="text-muted-foreground mt-1">Assign work to daily wagers and track SKU flow</p>
        </div>
        
        <Dialog open={modalOpen} onOpenChange={(open) => {
            setModalOpen(open);
            if (!open) resetForm();
        }}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="w-4 h-4" /> Add Work
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Assign Work to Workers</DialogTitle>
            </DialogHeader>
            <div className="mt-4 space-y-6">
              
              {/* SKU Selection & Quantity */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Select SKU</label>
                  <Select value={selectedSku} onValueChange={setSelectedSku}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select pending SKU..." />
                    </SelectTrigger>
                    <SelectContent>
                      {pendingSkus.map((sku) => (
                        <SelectItem key={sku.ticket_id} value={sku.ticket_id.toString()}>
                          {sku.sku_code ? `${sku.sku_code} - ${sku.sku_name}` : sku.sku_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Available Quantity</label>
                  <div className="flex items-center h-10 px-3 rounded-md border bg-muted/50 text-muted-foreground">
                    {selectedSkuData ? `${selectedSkuData.pending_qty} remaining (Total: ${selectedSkuData.assigned_qty})` : "Select a SKU first"}
                  </div>
                </div>
              </div>

              {/* Main Worker Assignments */}
              <div className="space-y-3 p-4 border rounded-lg bg-card">
                <h3 className="font-semibold text-sm">Assign Main Task</h3>
                {mainAssignments.map((assignment, idx) => (
                  <div key={idx} className="flex items-center gap-3">
                    <Select value={assignment.worker_id} onValueChange={(val) => handleMainAssignmentChange(idx, "worker_id", val)}>
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="Assign to worker..." />
                      </SelectTrigger>
                      <SelectContent>
                        {workers.map((w) => (
                          <SelectItem key={w.id} value={w.id.toString()}>
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input 
                      type="number" 
                      placeholder="Qty" 
                      className="w-24" 
                      value={assignment.assigned_qty}
                      onChange={(e) => handleMainAssignmentChange(idx, "assigned_qty", e.target.value)}
                    />
                    <Button variant="ghost" size="icon" onClick={() => handleRemoveMainAssignment(idx)} disabled={mainAssignments.length === 1}>
                      <X className="w-4 h-4 text-destructive" />
                    </Button>
                  </div>
                ))}
                <button 
                  type="button" 
                  onClick={handleAddMainAssignment}
                  className="text-sm text-primary hover:underline font-medium mt-2 block"
                >
                  + Add another worker
                </button>
              </div>

              {/* Subtasks Section */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-semibold">Subtasks (Optional)</label>
                  <div className="flex items-center">
                    <Input 
                      placeholder="Add subtask and press Enter..." 
                      value={newSubtaskName}
                      onChange={(e) => setNewSubtaskName(e.target.value)}
                      onKeyDown={handleAddSubtask}
                    />
                    <Button type="button" onClick={() => {
                        if(newSubtaskName.trim()) {
                            setSubtasks([...subtasks, { name: newSubtaskName.trim(), assignments: [{ worker_id: "", assigned_qty: "" }] }]);
                            setNewSubtaskName("");
                        }
                    }} className="ml-2 w-10 p-0">
                      <Plus className="w-5 h-5" />
                    </Button>
                  </div>
                </div>
                
                {subtasks.length > 0 && (
                  <div className="space-y-4 mt-4">
                    {subtasks.map((st, sIdx) => (
                      <div key={sIdx} className="p-4 border rounded-lg bg-muted/20 relative">
                        <div className="flex justify-between items-center mb-3">
                          <h4 className="font-medium text-sm text-primary">{st.name}</h4>
                          <Button variant="ghost" size="sm" onClick={() => handleRemoveSubtask(sIdx)} className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive">
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                        
                        <div className="space-y-2">
                          {st.assignments.map((assignment: any, aIdx: number) => (
                            <div key={aIdx} className="flex items-center gap-3">
                              <Select value={assignment.worker_id} onValueChange={(val) => handleSubtaskAssignmentChange(sIdx, aIdx, "worker_id", val)}>
                                <SelectTrigger className="h-8 flex-1">
                                  <SelectValue placeholder="Worker..." />
                                </SelectTrigger>
                                <SelectContent>
                                  {workers.map((w) => (
                                    <SelectItem key={w.id} value={w.id.toString()}>
                                      {w.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Input 
                                type="number" 
                                placeholder="Qty" 
                                className="w-20 h-8" 
                                value={assignment.assigned_qty}
                                onChange={(e) => handleSubtaskAssignmentChange(sIdx, aIdx, "assigned_qty", e.target.value)}
                              />
                              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleRemoveSubtaskAssignment(sIdx, aIdx)} disabled={st.assignments.length === 1}>
                                <X className="w-3 h-3 text-destructive" />
                              </Button>
                            </div>
                          ))}
                        </div>
                        <button 
                          type="button" 
                          onClick={() => handleAddSubtaskAssignment(sIdx)}
                          className="text-xs text-primary hover:underline font-medium mt-3 block"
                        >
                          + Add worker to this subtask
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              
              <div className="flex justify-end pt-4 border-t">
                <Button onClick={handleSaveWork} disabled={assignLoading || !selectedSku}>
                  {assignLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save Work Assignments
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* KPIs Section */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="bg-gradient-to-br from-blue-50 to-blue-100/50 dark:from-blue-950/50 border-blue-200/50 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-blue-800 dark:text-blue-300">Total Pending SKU Qty</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-blue-900 dark:text-blue-100">{totalPendingQty}</div>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-amber-50 to-amber-100/50 dark:from-amber-950/50 border-amber-200/50 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-amber-800 dark:text-amber-300">Active Tasks</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-amber-900 dark:text-amber-100">{activeTasks}</div>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-emerald-50 to-emerald-100/50 dark:from-emerald-950/50 border-emerald-200/50 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-emerald-800 dark:text-emerald-300">Completed Tasks</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-emerald-900 dark:text-emerald-100">{completedTasks}</div>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-purple-50 to-purple-100/50 dark:from-purple-950/50 border-purple-200/50 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-purple-800 dark:text-purple-300">Available Workers</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-purple-900 dark:text-purple-100">{workers.length}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Main Section: Pending SKUs */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Assembly Tickets (Pending SKUs)</CardTitle>
            <CardDescription>SKUs from active packaging/assembly tickets requiring work.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-[300px] overflow-y-auto space-y-3 pr-2">
              {pendingSkus.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">No pending SKUs found.</div>
              ) : (
                pendingSkus.map((sku) => (
                  <div key={sku.ticket_id} className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors">
                    <div>
                      <div className="font-semibold text-sm">
                        {sku.sku_code ? `${sku.sku_code} - ${sku.sku_name}` : sku.sku_name}
                      </div>
                      <div className="text-xs text-muted-foreground flex gap-3 mt-1">
                        <span>Total Qty: {sku.assigned_qty}</span>
                        <span className="text-emerald-600 dark:text-emerald-400">Completed: {sku.completed_qty}</span>
                      </div>
                    </div>
                    <Badge variant="outline" className="bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                      Pending: {sku.pending_qty}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        {/* Added Work Section */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Added Work</CardTitle>
            <CardDescription>Work assigned to SKUs, ready for more workers.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-[300px] overflow-y-auto space-y-3 pr-2">
              {addedWorkList.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">No added work yet.</div>
              ) : (
                addedWorkList.map((work) => {
                  const skuInfo = pendingSkus.find(s => s.ticket_id === work.ticket_id);
                  const skuDisplayName = skuInfo ? (skuInfo.sku_code ? `${skuInfo.sku_code} - ${skuInfo.sku_name}` : skuInfo.sku_name) : `Ticket #${work.ticket_id}`;
                  const mainTasks = work.groups.find((g: any) => !g.is_subtask)?.assignments?.length || 0;
                  const subTasksCount = work.groups.filter((g: any) => g.is_subtask).length;
                  return (
                    <div key={work.ticket_id} className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors">
                      <div>
                        <div className="font-semibold text-sm">{skuDisplayName}</div>
                        <div className="text-xs text-muted-foreground flex gap-3 mt-1">
                          <span>Workers on Main: {mainTasks}</span>
                          <span>Subtasks: {subTasksCount}</span>
                        </div>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => handleEditWork(work.ticket_id)}>
                        Assign More Workers
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Review Pending Section */}
      {allAssignments.filter(a => a.status === "UNDER_REVIEW").length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 dark:border-amber-900 shadow-sm">
          <CardHeader className="py-3 px-4 flex flex-row items-center space-x-2">
            <span className="text-amber-600 dark:text-amber-500">⚠️</span>
            <CardTitle className="text-amber-800 dark:text-amber-500 text-base">Review Pending ({allAssignments.filter(a => a.status === "UNDER_REVIEW").length})</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="flex gap-4 overflow-x-auto pb-2">
              {allAssignments.filter(a => a.status === "UNDER_REVIEW").map(task => (
                <div key={task.id} className="min-w-[280px] bg-card border rounded-lg p-3 shadow-sm">
                  <div className="flex justify-between items-start mb-2">
                    <div className="font-semibold text-sm">{task.group_name}</div>
                    <Badge variant="outline" className="bg-amber-100 text-amber-800">Review</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground mb-3">
                    Ticket #{task.ticket_id} • {task.worker_name}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" className="flex-1 bg-emerald-600 hover:bg-emerald-700" onClick={() => handleApprove(task.id)}>
                      Approve
                    </Button>
                    <Button size="sm" variant="outline" className="flex-1" onClick={() => handleReject(task.id)}>
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Task Flow (Kanban) */}
      <Card className="shadow-sm border-0 bg-transparent">
        <CardHeader className="px-0">
          <CardTitle>Added Work flow</CardTitle>
          <CardDescription>Track the status of assigned work.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {columns.map((col) => {
              const colTasks = allAssignments.filter(a => a.status === col.id);
              return (
                <div key={col.id} className="flex flex-col bg-muted/30 rounded-xl p-3 border border-border/50 min-h-[400px]">
                  <div className="flex items-center justify-between mb-4 px-1">
                    <h3 className="font-semibold text-sm">{col.title}</h3>
                    <Badge variant="secondary" className="rounded-full">{colTasks.length}</Badge>
                  </div>
                  
                  <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                    {colTasks.length === 0 ? (
                      <div className="text-center text-xs text-muted-foreground py-8 border-2 border-dashed border-border/50 rounded-lg">
                        No tasks
                      </div>
                    ) : (
                      colTasks.map((task: any) => (
                        <div 
                          key={task.id} 
                          className="bg-card border shadow-sm rounded-lg p-3 hover:shadow-md transition-all cursor-pointer hover:border-primary/50"
                          onClick={() => openTaskSidebar(task)}
                        >
                          <div className="flex justify-between items-start mb-2">
                            <Badge variant="outline" className="text-xs font-normal">Ticket #{task.ticket_id}</Badge>
                            <span className="text-xs text-muted-foreground">{new Date(task.created_at).toLocaleDateString()}</span>
                          </div>
                          
                          <div className="font-medium text-sm mb-1">{task.group_name}</div>
                          
                          <div className="text-sm text-muted-foreground mb-3 flex items-center gap-2">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                              {task.worker_name ? task.worker_name.charAt(0).toUpperCase() : '?'}
                            </span>
                            {task.worker_name || 'Unassigned'}
                          </div>
                          
                          <div className="flex items-center justify-between mt-3 pt-3 border-t">
                            <div className="text-xs font-medium text-muted-foreground">Assigned Qty: {task.assigned_qty}</div>
                            {task.completed_qty > 0 && (
                              <div className="text-xs font-medium text-emerald-600">Completed: {task.completed_qty}</div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Task Detail Sidebar */}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent className="sm:max-w-md overflow-y-auto">
          <SheetHeader className="mb-6">
            <SheetTitle>TASK DETAIL</SheetTitle>
          </SheetHeader>
          
          {selectedTask && (
            <div className="space-y-6">
              <div>
                <div className="flex justify-between items-start">
                  <h2 className="text-xl font-bold">{selectedTask.group_name}</h2>
                  {selectedTask.status === "PENDING" && <Badge variant="secondary" className="bg-amber-100 text-amber-800">Pending</Badge>}
                  {selectedTask.status === "IN_PROGRESS" && <Badge variant="secondary" className="bg-blue-100 text-blue-800">In Progress</Badge>}
                  {selectedTask.status === "UNDER_REVIEW" && <Badge variant="secondary" className="bg-purple-100 text-purple-800">Under Review</Badge>}
                  {selectedTask.status === "COMPLETED" && <Badge variant="secondary" className="bg-emerald-100 text-emerald-800">Completed</Badge>}
                </div>
              </div>

              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-[120px_1fr] gap-2">
                  <span className="text-muted-foreground font-medium">ASSIGNED TO</span>
                  <span>{selectedTask.worker_name}</span>
                </div>
                <div className="grid grid-cols-[120px_1fr] gap-2">
                  <span className="text-muted-foreground font-medium">TICKET</span>
                  <span>#{selectedTask.ticket_id}</span>
                </div>
                <div className="grid grid-cols-[120px_1fr] gap-2">
                  <span className="text-muted-foreground font-medium">DATE</span>
                  <span>{new Date(selectedTask.created_at).toLocaleDateString()}</span>
                </div>
                <div className="grid grid-cols-[120px_1fr] gap-2">
                  <span className="text-muted-foreground font-medium">ASSIGNED QTY</span>
                  <span>{selectedTask.assigned_qty}</span>
                </div>
              </div>

              <div className="space-y-2 pt-4">
                <div className="flex justify-between text-sm font-medium">
                  <span className="text-muted-foreground">PROGRESS</span>
                  <span className="text-primary">{Math.round(((selectedTask.completed_qty || 0) / selectedTask.assigned_qty) * 100)}%</span>
                </div>
                <Progress value={((selectedTask.completed_qty || 0) / selectedTask.assigned_qty) * 100} className="h-2" />
              </div>

              {selectedTask.status !== "COMPLETED" && selectedTask.status !== "UNDER_REVIEW" && (
                <div className="space-y-4 pt-4 border-t">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-muted-foreground uppercase">Log Completed Quantity</label>
                    <Input 
                      type="number" 
                      min="0"
                      max={selectedTask.assigned_qty}
                      value={updateQty} 
                      onChange={(e) => setUpdateQty(e.target.value)}
                    />
                  </div>
                  <Button className="w-full bg-primary" onClick={handleUpdateQty}>
                    Save Quantity
                  </Button>
                  
                  {selectedTask.status === "IN_PROGRESS" && (
                    <Button variant="outline" className="w-full mt-2" onClick={handleSendToApprove}>
                      Send to Approve
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

    </div>
  );
}
