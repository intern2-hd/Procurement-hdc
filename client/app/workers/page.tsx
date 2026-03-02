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
  const [editId, setEditId] = useState<number | null>(null);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone_number: "",
    password: "",
  });

  const [error, setError] = useState("");

  // --- API Actions ---

  const fetchWorkers = async () => {
    try {
      setLoading(true);
      const data = await UsersService.getAllWorkers();
      setWorkers(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this worker?")) return;
    try {
      await UsersService.deleteWorker(id);
      fetchWorkers();
    } catch (err) {
      console.error(err);
      alert("Failed to delete worker. They might be assigned to existing tasks.");
    }
  };

  const handleSave = async () => {
    setError("");

    // Validation
    if (!form.name || !form.phone_number) {
      setError("Please fill all required fields");
      return;
    }
    
    // Password is only mandatory for new workers
    if (!editId && !form.password) {
      setError("Password is required for new workers");
      return;
    }

    try {
      setSaving(true);
      if (editId) {
        // Update existing
        await UsersService.putWorkerUpdate(editId, form);
      } else {
        // Create new
        await UsersService.postWorkerCreate(form);
      }

      closeModal();
      fetchWorkers();
    } catch (err) {
      console.error(err);
      setError(editId ? "Failed to update worker" : "Failed to create worker");
    } finally {
      setSaving(false);
    }
  };

  // --- UI Helpers ---

  const openEditModal = (worker: Worker) => {
    setEditId(worker.id);
    setForm({
      name: worker.name,
      email: worker.email || "",
      phone_number: worker.phone_number,
      password: "", // Keep blank; backend only updates if not empty
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditId(null);
    setForm({ name: "", email: "", phone_number: "", password: "" });
    setError("");
  };

  useEffect(() => {
    fetchWorkers();
  }, []);

  return (
    <div className="p-6 min-h-screen bg-gray-100 dark:bg-gray-900 text-gray-900 dark:text-gray-100">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Workers</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage production workers</p>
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
              <th className="p-3 text-center">Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="p-6 text-center">Loading...</td>
              </tr>
            ) : workers.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-gray-500">No workers found</td>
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
                  <td className="p-3 flex justify-center gap-3">
                    <button
                      onClick={() => openEditModal(w)}
                      className="text-blue-600 hover:text-blue-800 font-medium"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(w.id)}
                      className="text-red-600 hover:text-red-800 font-medium"
                    >
                      Delete
                    </button>
                  </td>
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
            <h2 className="text-lg font-semibold mb-4">
              {editId ? "Update Worker" : "Add New Worker"}
            </h2>

            {error && <div className="mb-3 text-sm text-red-500">{error}</div>}

            <label className="block text-xs mb-1 text-gray-500 uppercase">Name *</label>
            <input
              placeholder="Full Name"
              className="w-full p-2 border rounded-lg mb-3 bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />

            <label className="block text-xs mb-1 text-gray-500 uppercase">Email</label>
            <input
              placeholder="email@example.com"
              className="w-full p-2 border rounded-lg mb-3 bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />

            <label className="block text-xs mb-1 text-gray-500 uppercase">Phone Number *</label>
            <input
              placeholder="Phone Number"
              className="w-full p-2 border rounded-lg mb-3 bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600"
              value={form.phone_number}
              onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
            />

            <label className="block text-xs mb-1 text-gray-500 uppercase">
              {editId ? "New Password (Leave blank to keep current)" : "Password *"}
            </label>
            <input
              type="password"
              placeholder="••••••••"
              className="w-full p-2 border rounded-lg mb-4 bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />

            <div className="flex justify-end gap-2">
              <button
                onClick={closeModal}
                className="px-4 py-2 rounded-lg bg-gray-300 dark:bg-gray-600 hover:opacity-80"
              >
                Cancel
              </button>

              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow disabled:opacity-50"
              >
                {saving ? "Saving..." : editId ? "Update" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}