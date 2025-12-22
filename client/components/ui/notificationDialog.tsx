"use client";

import React, { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import {
  Bell,
  BellOff,
  CheckCheck,
  Loader2,
  AlertTriangle,
  WifiOff,
} from "lucide-react";
import { io, Socket } from "socket.io-client";
import useAuthStore from "@/stores/authStore";
import { TicketNotificationServices } from "@/middleware/services/project-house/tikcetNotification";

// 🕒 Helper for human-readable timestamps
const timeAgo = (date: Date) => {
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 172800) return "Yesterday";
  return date.toLocaleDateString();
};

type NotificationItem = {
  id: number | string;
  title: string;
  message: string;
  read: boolean;
  timestamp: Date;
};

const SOCKET_SERVER_URL = process.env.NEXT_PUBLIC_API_BASE_URL;


export function NotificationDialog() {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [socketError, setSocketError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  // ✅ Fetch notifications from API
  const fetchNotifications = async () => {
    if (!token) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await TicketNotificationServices.getNotificationsForUser();
      console.log("✅ API Response:", res);

      const data = Array.isArray(res) ? res : res.notifications || [];
      const parsed = data.map((n: any) => ({
        id: n.id,
        title: n.title ?? "Notification",
        message: n.message ?? "",
        read: n.is_read ?? n.read ?? false,
        timestamp: new Date(n.created_at ?? Date.now()),
      }));

      setNotifications(parsed);
    } catch (err: any) {
      console.error("❌ Error fetching notifications:", err);
      setErrorMsg("Failed to load notifications. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsRead = async (id: number | string) => {
  try {
    await TicketNotificationServices.markNotificationAsRead(Number(id));
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  } catch (err) {
    console.error("Error marking notification as read:", err);
  }
};

  const handleMarkAllAsRead = async () => {
  try {
    await TicketNotificationServices.markAllNotificationsAsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  } catch (err) {
    console.error("Error marking all notifications as read:", err);
  }
};

  // 🧠 Setup socket connection with error handling
  // useEffect(() => {
  //   const uniqueUserId = user?.email;
  //   if (!token || !uniqueUserId) return;

    

  //   const socket: Socket = io(SOCKET_SERVER_URL, {
  //     transports: ["websocket"],
  //     auth: { token },
  //     reconnectionAttempts: 5, // Retry 5 times before failing
  //     reconnectionDelay: 2000,
  //   });

  //   socketRef.current = socket;

  //   socket.on("connect", () => {
  //     console.log("✅ Socket connected:", socket.id);
  //     setSocketConnected(true);
  //     setSocketError(null);
  //     socket.emit("join", { userId: uniqueUserId });
  //   });

  //   socket.on("disconnect", (reason) => {
  //     console.warn("⚠️ Socket disconnected:", reason);
  //     setSocketConnected(false);
  //     if (reason === "io server disconnect") {
  //       setSocketError("Disconnected from server. Reconnecting...");
  //       socket.connect(); // try reconnect
  //     } else if (reason === "io client disconnect") {
  //       setSocketError("You have been disconnected.");
  //     } else {
  //       setSocketError("Connection lost. Trying to reconnect...");
  //     }
  //   });

  //   socket.on("connect_error", (err) => {
  //     console.error("❌ Socket connection error:", err);
  //     setSocketError("Failed to connect to live updates. Retrying...");
  //     setSocketConnected(false);
  //   });

  //   socket.on("reconnect_attempt", (attempt) => {
  //     console.log(`🔁 Reconnect attempt #${attempt}`);
  //   });

  //   socket.on("reconnect_failed", () => {
  //     console.error("❌ Socket reconnection failed.");
  //     setSocketError("Could not reconnect to live notifications.");
  //   });

  //   socket.on(
  //     "new_notification",
  //     (data: Omit<NotificationItem, "read" | "timestamp"> & { timestamp: string }) => {
  //       console.log("📩 Live notification received:", data);
  //       const newNotification: NotificationItem = {
  //         id: data.id,
  //         title: data.title || "Notification",
  //         message: data.message || "",
  //         read: false,
  //         timestamp: new Date(data.timestamp || Date.now()),
  //       };
  //       setNotifications((prev) => [newNotification, ...prev]);
  //     }
  //   );

  //   return () => {
  //     console.log("🧹 Cleaning up socket connection...");
  //     socket.disconnect();
  //     setSocketConnected(false);
  //   };
  // }, [token, user]);


  useEffect(() => {
  if (dialogOpen && token) {
    fetchNotifications();
  }
}, [dialogOpen]);


  // 🔔 Single notification card
  const NotificationItemComponent = ({
    notification,
  }: {
    notification: NotificationItem;
  }) => (
    <div
      key={notification.id}
      className={`group relative flex flex-col gap-1 rounded-lg border border-transparent p-4 transition-all cursor-pointer ${
        notification.read
          ? "bg-gray-50 dark:bg-gray-900/40 hover:bg-gray-100/70 dark:hover:bg-gray-800/60"
          : "bg-indigo-50/70 dark:bg-indigo-900/40 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-100/80 dark:hover:bg-indigo-800/60"
      }`}
      onClick={() => handleMarkAsRead(notification.id)}
    >
      {!notification.read && (
        <div className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
      )}
      <h4
        className={`font-semibold text-sm ${
          notification.read
            ? "text-gray-700 dark:text-gray-300"
            : "text-indigo-700 dark:text-indigo-300"
        }`}
      >
        {notification.title}
      </h4>
      <p className="text-xs text-gray-600 dark:text-gray-400 leading-snug">
        {notification.message}
      </p>
      <span className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
        {timeAgo(notification.timestamp)}
      </span>
    </div>
  );

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      {/* 🔔 Trigger Button */}
      <Button
        variant="ghost"
        size="icon"
        className="relative ml-2"
        onClick={() => setDialogOpen(true)}
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex items-center justify-center h-4 w-4 text-[10px] font-semibold text-white bg-red-600 rounded-full shadow-sm">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
        <VisuallyHidden>Notifications ({unreadCount} unread)</VisuallyHidden>
      </Button>

      {/* 💬 Dialog */}
      <DialogContent className="sm:max-w-[420px] w-full h-[520px] flex flex-col overflow-hidden p-0 bg-gradient-to-b from-white to-gray-50 dark:from-gray-900 dark:to-gray-950 shadow-2xl rounded-2xl border border-gray-200 dark:border-gray-700">
        {/* Header */}
        {/* Header */}
<div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-gray-700 bg-gradient-to-r from-indigo-50 to-white dark:from-indigo-900/40 dark:to-gray-900/40 relative">

  {/* Left Section */}
  <DialogTitle className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-gray-100">
    <Bell className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
    Notifications
    {unreadCount > 0 && (
      <span className="ml-1 text-xs text-gray-500">
        ({unreadCount} unread)
      </span>
    )}
  </DialogTitle>

  {/* Right Section */}
  <div className="flex items-center gap-2">
    <Button
      variant="ghost"
      size="sm"
      onClick={handleMarkAllAsRead}
      disabled={unreadCount === 0}
      className="text-xs text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100/40 dark:hover:bg-indigo-800/40 flex items-center gap-1"
    >
      <CheckCheck className="h-3.5 w-3.5" />
      Mark all
    </Button>

    {/* Close Icon */}
    <button
      onClick={() => setDialogOpen(false)}
      className="rounded-full p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
      aria-label="Close"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="h-4.5 w-4.5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </div>
</div>


        {/* Error / Loading / Empty / Notifications */}
        <ScrollArea className="flex-1 px-4 py-3 space-y-2">
          {socketError && (
            <div className="flex items-center gap-2 p-3 bg-red-100 text-red-700 rounded-md text-xs font-medium">
              <WifiOff className="h-4 w-4" />
              {socketError}
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-400 dark:text-gray-500">
              <Loader2 className="h-6 w-6 animate-spin mb-3" />
              <p className="text-sm">Loading notifications...</p>
            </div>
          ) : errorMsg ? (
            <div className="flex flex-col items-center justify-center h-full text-center text-red-500 dark:text-red-400">
              <AlertTriangle className="h-10 w-10 mb-2" />
              <p className="text-sm font-medium">{errorMsg}</p>
            </div>
          ) : notifications.length > 0 ? (
            notifications
              .sort((a, b) => {
                if (a.read !== b.read) return a.read ? 1 : -1;
                return b.timestamp.getTime() - a.timestamp.getTime();
              })
              .map((n) => (
                <NotificationItemComponent key={n.id} notification={n} />
              ))
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center text-gray-400 dark:text-gray-500">
              <BellOff className="h-12 w-12 mb-3 opacity-50" />
              <p className="text-sm font-medium">You’re all caught up!</p>
              <p className="text-xs text-gray-400">No new notifications</p>
            </div>
          )}
        </ScrollArea>

        {/* Subtle Footer */}
        <div className="h-3 bg-gradient-to-t from-gray-100/80 dark:from-gray-800/80 to-transparent" />
      </DialogContent>
    </Dialog>
  );
}
