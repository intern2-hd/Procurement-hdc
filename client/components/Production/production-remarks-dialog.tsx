"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ClipboardList } from "lucide-react";
import { useState, useEffect, useRef } from "react";

export default function ProductionRemarksDialog({
  isOpen,
  onClose,
  data,
  remarksList = [],
  onSave,
  currentUser = "user",
}: any) {
  const [remark, setRemark] = useState("");
  const bottomRef = useRef<any>(null);

  // ✅ Auto scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [remarksList]);

  // ✅ Reset input on open
  useEffect(() => {
    setRemark("");
  }, [isOpen]);

  if (!data) return null;

  // 🔹 Group remarks by date
  const groupedRemarks = groupByDate(remarksList);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-lg rounded-2xl flex flex-col h-[80vh]">

        {/* HEADER */}
        <DialogHeader>
          <DialogTitle className="flex flex-col gap-2">

            <div className="flex items-center gap-2">
              <ClipboardList className="text-blue-600" size={20} />
              <span>Production Remark</span>

              {remarksList?.length > 0 && (
                <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
                  {remarksList.length}
                </span>
              )}
            </div>

            <div className="text-sm text-slate-700">
              SKU:{" "}
              <span className="font-semibold text-blue-600">
                {data.sku_code}
              </span>
            </div>

            <div className="text-xs text-slate-400">
              {data.product_name}
            </div>

            {data.ticket_id && (
              <div className="text-xs text-slate-500">
                Ticket: {data.ticket_name} (#{data.ticket_id})
              </div>
            )}

          </DialogTitle>
        </DialogHeader>

        {/* 🔥 CHAT AREA */}
        <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4 bg-slate-50 rounded-xl">

          {remarksList.length === 0 && (
            <div className="text-center text-slate-400 text-sm">
              No remarks yet
            </div>
          )}

          {Object.keys(groupedRemarks).map((dateKey) => (
            <div key={dateKey}>

              {/* DATE LABEL */}
              <div className="text-center text-xs text-slate-400 my-2">
                {dateKey}
              </div>

              {/* MESSAGES */}
              {groupedRemarks[dateKey].map((r: any, index: number) => {
                const isMe = r.author === currentUser;

                return (
                  <div
                    key={index}
                    className={`flex ${
                      isMe ? "justify-end" : "justify-start"
                    } mb-2`}
                  >
                    <div
                      className={`max-w-[70%] px-3 py-2 rounded-xl shadow text-sm
                      ${
                        isMe
                          ? "bg-blue-600 text-white rounded-br-none"
                          : "bg-white text-slate-800 rounded-bl-none"
                      }`}
                    >
                      {/* USER */}
                      <div className="text-[10px] opacity-70 mb-1">
                        {r.author || "User"}
                      </div>

                      {/* MESSAGE */}
                      <div className="whitespace-pre-wrap">
                        {r.remark}
                      </div>

                      {/* TIME */}
                      <div className="text-[10px] opacity-60 text-right mt-1">
                        {formatTime(r.created_at)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          <div ref={bottomRef} />
        </div>

        {/* 🔥 INPUT */}
        <div className="mt-3 flex gap-2">
          <textarea
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            rows={2}
            placeholder="Type remark..."
            className="flex-1 resize-none border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <Button
            onClick={() => {
              if (!remark.trim()) return;
              onSave(remark);
              setRemark("");
            }}
            className="bg-blue-600 hover:bg-blue-500"
          >
            Send
          </Button>
        </div>

      </DialogContent>
    </Dialog>
  );
}

/* ================= HELPERS ================= */

// 🔹 Format time
function formatTime(date: string) {
  const d = new Date(date);
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// 🔹 Group by date (Today / Yesterday / Date)
function groupByDate(list: any[]) {
  const groups: any = {};

  list.forEach((item) => {
    const date = new Date(item.created_at);

    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    let label = date.toLocaleDateString();

    if (isSameDay(date, today)) {
      label = "Today";
    } else if (isSameDay(date, yesterday)) {
      label = "Yesterday";
    }

    if (!groups[label]) {
      groups[label] = [];
    }

    groups[label].push(item);
  });

  return groups;
}

// 🔹 Compare dates
function isSameDay(d1: Date, d2: Date) {
  return (
    d1.getDate() === d2.getDate() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getFullYear() === d2.getFullYear()
  );
}