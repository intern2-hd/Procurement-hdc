"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Calendar,
  Clock,
  ShieldCheck,
  User as UserIcon,
  Upload,
  Trash2,
  CheckCircle,
  XCircle,
  Save,
  Play,
  FileText,
  FileEdit,
  Edit2
} from "lucide-react";
import useStore from "@/stores/authStore";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";

const ALLOWED_APPROVERS = [
  "vivek.pawar@hairdramacompany.com",
  "aarti@hairdramacompany.com",
  "priyanka@hairdramacompany.com",
  "admin@admin.com",
];

const TicketDetailSkeleton = () => (
  <div className="container mx-auto py-8 px-4 space-y-6 animate-pulse">
    <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded w-32"></div>
    <div className="h-40 bg-gray-200 dark:bg-gray-800 rounded-2xl w-full"></div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div className="h-60 bg-gray-200 dark:bg-gray-800 rounded-2xl md:col-span-2"></div>
      <div className="h-60 bg-gray-200 dark:bg-gray-800 rounded-2xl"></div>
    </div>
  </div>
);

export default function NpdTicketDetailPage() {
  const params = useParams();
  const router = useRouter();
  const ticketId = Number(params.id);
  const queryClient = useQueryClient();

  const user = useStore((state) => state.user);
  const userRole = user?.role;

  const [isUploading, setIsUploading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Edit Mode state
  const [isEditMode, setIsEditMode] = useState(false);
  const [editStatus, setEditStatus] = useState("");
  const [editRevisedDeadline, setEditRevisedDeadline] = useState("");
  const [editRemarks, setEditRemarks] = useState("");

  const {
    data: ticketRes,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["npd-ticket", ticketId],
    queryFn: () => NpdTicketServices.getNpdTicketDetails(ticketId),
    enabled: !!ticketId,
  });

  const ticket = ticketRes?.data || ticketRes;

  if (isLoading) return <TicketDetailSkeleton />;
  if (!ticket) {
    return (
      <div className="container mx-auto py-12 text-center text-gray-500">
        <p className="text-xl font-bold">Ticket not found</p>
        <button onClick={() => router.push("/project-house/npd-tickets")} className="mt-4 text-blue-600 hover:underline">
          Back to list
        </button>
      </div>
    );
  }

  const isOwner = user && user.id === ticket.owner_id;
  const isApprover = user && ALLOWED_APPROVERS.includes(user.email);
  const isAdmin = userRole === 1 || userRole === 7;

  // Initialize edit fields
  const startEditing = () => {
    setEditStatus(ticket.status);
    setEditRevisedDeadline(ticket.revised_deadline || "");
    setEditRemarks(ticket.remarks || "");
    setIsEditMode(true);
  };

  const handleUpdate = async () => {
    setIsUpdating(true);
    try {
      await NpdTicketServices.updateNpdTicket(ticketId, {
        status: editStatus,
        revised_deadline: editRevisedDeadline || undefined,
        remarks: editRemarks,
      });
      toast.success("Ticket updated successfully!");
      setIsEditMode(false);
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to update ticket");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleApprove = async () => {
    setIsActionLoading(true);
    try {
      await NpdTicketServices.approveNpdTicket(ticketId);
      toast.success("NPD Ticket Approved!");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to approve ticket");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleReject = async () => {
    setIsActionLoading(true);
    try {
      await NpdTicketServices.rejectNpdTicket(ticketId);
      toast.error("NPD Ticket Rejected");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to reject ticket");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleApproveMoodboard = async () => {
    setIsActionLoading(true);
    try {
      await NpdTicketServices.approveMoodboard(ticketId);
      toast.success("Moodboard Approved!");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to approve moodboard");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRejectMoodboard = async () => {
    setIsActionLoading(true);
    try {
      await NpdTicketServices.rejectMoodboard(ticketId);
      toast.error("Moodboard Rejected");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to reject moodboard");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const toastId = toast.loading("Uploading file to OneDrive...");
    try {
      await NpdTicketServices.uploadAttachment(ticketId, file);
      toast.success("File uploaded and linked successfully!", { id: toastId });
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to upload file", { id: toastId });
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: number) => {
    if (!confirm("Are you sure you want to delete this attachment?")) return;

    try {
      await NpdTicketServices.deleteAttachment(attachmentId);
      toast.success("Attachment deleted");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to delete attachment");
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black transition-colors duration-300">
      <div className="max-w-[1400px] mx-auto p-4 md:p-8 lg:p-10 space-y-6">
        {/* Back Link */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => router.push("/project-house/npd-tickets")}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
          >
            <ArrowLeft size={16} /> Back to NPD Tickets
          </button>

          {(isOwner || isAdmin) && !isEditMode && (
            <button
              onClick={startEditing}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-sm font-bold transition-all"
            >
              <Edit2 size={16} /> Edit Details
            </button>
          )}
        </div>

        {/* Top Info Banner */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-black uppercase text-blue-500 tracking-widest">NPD Ticket #{ticket.id}</span>
            <h1 className="text-2xl font-black text-gray-900 dark:text-white mt-1">{ticket.project_name}</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Raised by {ticket.owner_name} ({ticket.owner_email})
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400 font-bold uppercase">Status</span>
            <span
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border ${ticket.status === "Pending Approval"
                ? "bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-950/20 dark:border-amber-900"
                : ticket.status === "Raised"
                  ? "bg-blue-50 border-blue-200 text-blue-600 dark:bg-blue-950/20 dark:border-blue-900"
                  : ticket.status === "In-Progress"
                    ? "bg-purple-50 border-purple-200 text-purple-600 dark:bg-purple-950/20 dark:border-purple-900"
                    : ticket.status === "Completed"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-950/20 dark:border-emerald-900"
                      : "bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-950/20 dark:border-rose-900"
                }`}
            >
              {ticket.status}
            </span>
          </div>
        </div>

        {/* Content Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Info Column */}
          <div className="lg:col-span-2 space-y-6">
            {/* Approval Controls */}
            {ticket.status === "Pending Approval" && isApprover && (
              <div className="bg-amber-50/50 dark:bg-amber-950/10 border-2 border-dashed border-amber-200 dark:border-amber-900 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-extrabold text-amber-800 dark:text-amber-400 text-base">Awaiting Ticket Approval</h3>
                  <p className="text-xs text-amber-600 dark:text-amber-500 mt-0.5">
                    You are designated as an approver for this NPD ticket.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleReject}
                    disabled={isActionLoading}
                    className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold transition-all active:scale-95 shadow-lg shadow-rose-500/20"
                  >
                    <XCircle size={16} /> Reject Ticket
                  </button>
                  <button
                    onClick={handleApprove}
                    disabled={isActionLoading}
                    className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold transition-all active:scale-95 shadow-lg shadow-emerald-500/20"
                  >
                    <CheckCircle size={16} /> Approve Ticket
                  </button>
                </div>
              </div>
            )}

            {ticket.status === "Raised" && isApprover && ticket.attachments && ticket.attachments.length > 0 && (
              <div className="bg-blue-50/50 dark:bg-blue-950/10 border-2 border-dashed border-blue-200 dark:border-blue-900 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-extrabold text-blue-800 dark:text-blue-400 text-base">Awaiting Moodboard Approval</h3>
                  <p className="text-xs text-blue-600 dark:text-blue-500 mt-0.5">
                    Review the uploaded moodboard attachments below.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleRejectMoodboard}
                    disabled={isActionLoading}
                    className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold transition-all active:scale-95 shadow-lg shadow-rose-500/20"
                  >
                    <XCircle size={16} /> Reject Moodboard
                  </button>
                  <button
                    onClick={handleApproveMoodboard}
                    disabled={isActionLoading}
                    className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold transition-all active:scale-95 shadow-lg shadow-emerald-500/20"
                  >
                    <CheckCircle size={16} /> Approve Moodboard
                  </button>
                </div>
              </div>
            )}

            {/* Link to Creative Brief */}
            {ticket.moodboard_approved_by_email && (
              <div className="bg-purple-50/50 dark:bg-purple-950/10 border-2 border-dashed border-purple-200 dark:border-purple-900 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-extrabold text-purple-800 dark:text-purple-400 text-base">Content & Creative Brief</h3>
                  <p className="text-xs text-purple-600 dark:text-purple-500 mt-0.5">
                    Moodboard is approved. You can now create or review the creative brief.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => router.push(`/project-house/npd-tickets/${ticketId}/create-brief`)}
                    className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all active:scale-95 shadow-lg shadow-purple-500/20"
                  >
                    <FileEdit size={16} /> Open Creative Brief
                  </button>
                </div>
              </div>
            )}

            {/* General Info Form/Read-only Section */}
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors space-y-6">
              <h2 className="text-lg font-black dark:text-white border-b border-gray-100 dark:border-gray-800 pb-3 uppercase tracking-wider text-xs text-gray-500">
                Ticket Information
              </h2>

              {isEditMode ? (
                <div className="space-y-6">
                  {/* Status edit (for admins/owners) */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase">Status</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      <option value="Pending Approval">Pending Approval</option>
                      <option value="Raised">Raised</option>
                      <option value="In-Progress">In-Progress</option>
                      <option value="Completed">Completed</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </div>

                  {/* Revised Deadline */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase">Revised Deadline</label>
                    <input
                      type="date"
                      value={editRevisedDeadline}
                      onChange={(e) => setEditRevisedDeadline(e.target.value)}
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  {/* Remarks edit */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase">Remarks</label>
                    <textarea
                      value={editRemarks}
                      onChange={(e) => setEditRemarks(e.target.value)}
                      rows={4}
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                    />
                  </div>

                  <div className="flex justify-end gap-3 border-t border-gray-100 dark:border-gray-800 pt-4">
                    <button
                      onClick={() => setIsEditMode(false)}
                      className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleUpdate}
                      disabled={isUpdating}
                      className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-xl font-bold text-sm shadow-md transition-all"
                    >
                      <Save size={16} /> {isUpdating ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Created At</span>
                    <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1.5 mt-0.5">
                      <Clock size={14} className="text-gray-400" />
                      {formatDateGlobal(ticket.created_at)}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Initial Deadline</span>
                    <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1.5 mt-0.5">
                      <Calendar size={14} className="text-gray-400" />
                      {formatDateGlobal(ticket.deadline)}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Revised Deadline</span>
                    <p className={`text-sm font-semibold flex items-center gap-1.5 mt-0.5 ${ticket.revised_deadline ? "text-purple-600 dark:text-purple-400" : "text-gray-450 italic"}`}>
                      <Calendar size={14} className="text-gray-400" />
                      {ticket.revised_deadline ? formatDateGlobal(ticket.revised_deadline) : "None"}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Approval Status</span>
                    {ticket.approved_by ? (
                      <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 mt-0.5">
                        <ShieldCheck size={14} />
                        Approved by {ticket.approved_by_email} on {formatDateGlobal(ticket.approved_at)}
                      </p>
                    ) : (
                      <p className="text-sm font-semibold text-gray-450 italic mt-0.5">
                        {ticket.status === "Rejected" ? "Rejected" : "Awaiting approval"}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-2 space-y-1 pt-3 border-t border-gray-50 dark:border-gray-800/80">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Remarks</span>
                    <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap mt-1">
                      {ticket.remarks || "No remarks provided."}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Attachments Section */}
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors space-y-6">
              <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
                <h2 className="text-lg font-black dark:text-white uppercase tracking-wider text-xs text-gray-500">
                  Moodboard
                </h2>

                {/* Upload Button - Owner Only */}
                {isOwner && ticket.status === "Raised" && (
                  <label className="flex items-center gap-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800 hover:bg-blue-600 hover:text-white transition-all px-4 py-2 rounded-xl text-xs font-black uppercase cursor-pointer">
                    <Upload size={14} />
                    <span>Upload Image/Video</span>
                    <input
                      type="file"
                      accept="image/*,video/*"
                      onChange={handleFileUpload}
                      disabled={isUploading}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Attachments Gallery */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {ticket.attachments && ticket.attachments.length > 0 ? (
                  ticket.attachments.map((attachment: any) => {
                    const isVideo = !!attachment.video_url;
                    let fileUrl = attachment.video_url || attachment.image_url;

                    if (fileUrl && fileUrl.includes("sharepoint.com") && !fileUrl.includes("download=1")) {
                      fileUrl = fileUrl.includes("?") ? `${fileUrl}&download=1` : `${fileUrl}?download=1`;
                    }

                    return (
                      <div
                        key={attachment.id}
                        className="group relative border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col h-64"
                      >
                        {/* Preview panel */}
                        <div className="flex-1 bg-gray-150 dark:bg-gray-900 flex items-center justify-center relative overflow-hidden group">
                          {isVideo ? (
                            <video
                              src={fileUrl}
                              controls
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={fileUrl}
                              alt={attachment.image_name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          )}

                          {/* Zoom overlay / Label */}
                          <div className="absolute top-2 left-2 bg-black/60 text-white rounded-lg px-2 py-1 text-[9px] uppercase tracking-wide font-black">
                            {isVideo ? "Video" : "Image"}
                          </div>

                          {/* Delete attachment - owner or admin */}
                          {(isOwner || isAdmin) && (
                            <button
                              onClick={() => handleDeleteAttachment(attachment.id)}
                              className="absolute top-2 right-2 p-2 bg-red-600 hover:bg-red-700 text-white rounded-xl shadow-lg opacity-0 group-hover:opacity-100 transition-opacity"
                              title="Delete attachment"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>

                        {/* File Details footer */}
                        <div className="p-4 bg-white dark:bg-gray-900 border-t border-gray-100 dark:border-gray-800">
                          <p className="text-xs font-bold text-gray-800 dark:text-gray-200 truncate" title={attachment.image_name}>
                            {attachment.image_name}
                          </p>
                          <div className="flex justify-between items-center mt-2 text-[10px] text-gray-400">
                            <span className="truncate max-w-[120px]">{attachment.uploaded_by_email?.split("@")[0]}</span>
                            <span>{formatDateGlobal(attachment.uploaded_at)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="col-span-full py-12 flex flex-col items-center justify-center opacity-40">
                    <div className="p-6 bg-gray-100 dark:bg-gray-800 rounded-3xl mb-3">
                      <FileText size={36} className="text-gray-400" />
                    </div>
                    <p className="text-xs font-black uppercase tracking-wider text-gray-500">No Attachments Uploaded</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sidebar / Side Column */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors space-y-6">
              <h2 className="text-lg font-black dark:text-white border-b border-gray-100 dark:border-gray-800 pb-3 uppercase tracking-wider text-xs text-gray-500">
                Workflow Details
              </h2>

              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800">
                    <UserIcon size={14} />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Creator</span>
                    <span className="text-xs font-bold text-gray-800 dark:text-gray-200">{ticket.owner_email}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-800">
                    <ShieldCheck size={14} />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Approvers (Any One)</span>
                    <div className="mt-1 flex flex-col gap-0.5 text-[10px] font-semibold text-gray-500">
                      <span>• vivek.pawar@hairdramacompany.com</span>
                      <span>• aarti@hairdramacompany.com</span>
                      <span>• priyanka@hairdramacompany.com</span>
                      <span>• admin@admin.com</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 border-t border-gray-100 dark:border-gray-800 pt-4">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block mb-2">Approval Stages</span>
                  <div className="space-y-3">
                    {/* Stage 1 */}
                    <div className="flex items-start gap-2">
                      <div className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center border ${ticket.approved_by ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-gray-50 border-gray-200 text-gray-400'}`}>
                        {ticket.approved_by ? <CheckCircle size={10} /> : <Clock size={10} />}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-800 dark:text-gray-200">1. Ticket Approval</p>
                        {ticket.approved_by ? (
                          <p className="text-[10px] text-gray-500">By {ticket.approved_by_email?.split('@')[0]} on {formatDateGlobal(ticket.approved_at)}</p>
                        ) : (
                          <p className="text-[10px] text-gray-400 italic">Pending</p>
                        )}
                      </div>
                    </div>
                    {/* Stage 2 */}
                    <div className="flex items-start gap-2">
                      <div className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center border ${ticket.moodboard_approved_by_email ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-gray-50 border-gray-200 text-gray-400'}`}>
                        {ticket.moodboard_approved_by_email ? <CheckCircle size={10} /> : <Clock size={10} />}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-800 dark:text-gray-200">2. Moodboard Approval</p>
                        {ticket.moodboard_approved_by_email ? (
                          <p className="text-[10px] text-gray-500">By {ticket.moodboard_approved_by_email?.split('@')[0]} on {formatDateGlobal(ticket.moodboard_approved_at)}</p>
                        ) : (
                          <p className="text-[10px] text-gray-400 italic">Pending</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
