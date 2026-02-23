"use client";

import { useEffect, useState } from "react";
import { UsersService } from "@/middleware";

type Worker = {
  id: number;
  name: string;
  email?: string;
  phone_number: string;
  department?: string;
};

export default function WorkersPage() {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone_number: "",
    
    password: "",
  });

  const [error, setError] = useState("");

  // 🔥 Fetch Workers
  const fetchWorkers = async () => {
    try {
      setLoading(true);
      const data = await UsersService.getAllWorkers(); // ✅ FIXED
      setWorkers(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkers();
  }, []);

  // 🔥 Create Worker
  const handleCreate = async () => {
    setError("");

    // ✅ Validation
    if (!form.name || !form.phone_number) {
      setError("Please fill all required fields");
      return;
    }

    try {
      setSaving(true);

      await UsersService.postWorkerCreate(form); // ✅ FIXED

      console.log("Worker created successfully", form);

      setShowModal(false);
      setForm({ name: "", email: "", phone_number: "", password: "" });

      fetchWorkers();
    } catch (err) {
      console.error(err);
      setError("Failed to create worker");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 min-h-screen bg-gray-100 dark:bg-gray-900 text-gray-900 dark:text-gray-100">

      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Workers</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Manage production workers
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="bg-blue-600 hover:bg-blue-700 transition px-4 py-2 rounded-lg text-white shadow"
        >
          + Add Worker
        </button>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow border border-gray-200 dark:border-gray-700 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-200 dark:bg-gray-700 text-left text-xs uppercase tracking-wide">
            <tr>
              <th className="p-3">Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Phone</th>
              
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="p-6 text-center">
                  Loading...
                </td>
              </tr>
            ) : workers.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-gray-500">
                  No workers found
                </td>
              </tr>
            ) : (
              workers.map((w) => (
                <tr
                  key={w.id}
                  className="border-t border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 transition"
                >
                  <td className="p-3 font-medium">{w.name}</td>
                  <td className="p-3">{w.email || "-"}</td>
                  <td className="p-3">{w.phone_number}</td>

                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">

          <div className="bg-white dark:bg-gray-800 p-6 rounded-xl w-[420px] shadow-lg border border-gray-200 dark:border-gray-700">

            <h2 className="text-lg font-semibold mb-4">Add Worker</h2>

            {/* Error */}
            {error && (
              <div className="mb-3 text-sm text-red-500">{error}</div>
            )}

            {/* Name */}
            <input
              placeholder="Name *"
              className="w-full p-2 border rounded-lg mb-3 bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500"
              value={form.name}
              onChange={(e) =>
                setForm({ ...form, name: e.target.value })
              }
            />

            {/* Email */}
            <input
              placeholder="Email"
              className="w-full p-2 border rounded-lg mb-3 bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500"
              value={form.email}
              onChange={(e) =>
                setForm({ ...form, email: e.target.value })
              }
            />

            {/* Phone */}
            <input
              placeholder="Phone *"
              className="w-full p-2 border rounded-lg mb-3 bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500"
              value={form.phone_number}
              onChange={(e) =>
                setForm({ ...form, phone_number: e.target.value })
              }
            />

            <input
  type="password"
  placeholder="Password"
  className="w-full p-2 border rounded-lg mb-3 bg-gray-50 dark:bg-gray-700"
  value={form.password}
  onChange={(e) =>
    setForm({ ...form, password: e.target.value })
  }
/>


            {/* Department */}
           

            {/* Buttons */}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg bg-gray-300 dark:bg-gray-600 hover:opacity-80"
              >
                Cancel
              </button>

              <button
                onClick={handleCreate}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save"}
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
