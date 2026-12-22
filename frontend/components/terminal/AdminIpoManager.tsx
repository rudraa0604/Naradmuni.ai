"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

interface AdminIpoItem {
  id: number;
  company_name: string;
  category: "MAINBOARD" | "SME";
  symbol: string | null;
  status: string;
  open_date: string | null;
  close_date: string | null;
  allotment_date: string | null;
  listing_date: string | null;
  price_band_min: number | null;
  price_band_max: number | null;
  lot_size: number | null;
  min_amount: number | null;
  issue_size_cr: number | null;
  registrar_name: string | null;
  registrar_url: string | null;
  rhp_url: string | null;
  notes: string | null;
  source: string;
  is_manual_override: boolean;
}

const EMPTY_FORM = {
  company_name: "",
  category: "MAINBOARD" as "MAINBOARD" | "SME",
  symbol: "",
  open_date: "",
  close_date: "",
  allotment_date: "",
  listing_date: "",
  price_band_min: "",
  price_band_max: "",
  lot_size: "",
  issue_size_cr: "",
  registrar_name: "KFintech",
  rhp_url: "",
  notes: "",
};

export function AdminIpoManager() {
  const [items, setItems] = useState<AdminIpoItem[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/ipo`, { credentials: "include" });
      if (!r.ok) return;
      const d = await r.json();
      setItems(Array.isArray(d.items) ? d.items : []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const handleRefresh = async () => {
    setBusy(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      const r = await fetch(`${API_BASE}/ipo/admin/refresh`, {
        method: "POST",
        credentials: "include",
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.detail || "Refresh failed.");
      setStatusMsg(`IPO refresh complete: ${d.status} (added ${d.added ?? 0}, updated ${d.updated ?? 0}).`);
      await load();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Could not refresh IPOs.");
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (item: AdminIpoItem) => {
    setEditingId(item.id);
    setForm({
      company_name: item.company_name,
      category: item.category,
      symbol: item.symbol || "",
      open_date: item.open_date || "",
      close_date: item.close_date || "",
      allotment_date: item.allotment_date || "",
      listing_date: item.listing_date || "",
      price_band_min: item.price_band_min !== null ? String(item.price_band_min) : "",
      price_band_max: item.price_band_max !== null ? String(item.price_band_max) : "",
      lot_size: item.lot_size !== null ? String(item.lot_size) : "",
      issue_size_cr: item.issue_size_cr !== null ? String(item.issue_size_cr) : "",
      registrar_name: item.registrar_name || "",
      rhp_url: item.rhp_url || "",
      notes: item.notes || "",
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    setStatusMsg(null);
    const body = {
      company_name: form.company_name.trim(),
      category: form.category,
      symbol: form.symbol.trim() || null,
      open_date: form.open_date || null,
      close_date: form.close_date || null,
      allotment_date: form.allotment_date || null,
      listing_date: form.listing_date || null,
      price_band_min: form.price_band_min ? Number(form.price_band_min) : null,
      price_band_max: form.price_band_max ? Number(form.price_band_max) : null,
      lot_size: form.lot_size ? Number(form.lot_size) : null,
      issue_size_cr: form.issue_size_cr ? Number(form.issue_size_cr) : null,
      registrar_name: form.registrar_name.trim() || null,
      rhp_url: form.rhp_url.trim() || null,
      notes: form.notes.trim() || null,
    };
    try {
      const url = editingId ? `${API_BASE}/ipo/admin/${editingId}` : `${API_BASE}/ipo/admin`;
      const method = editingId ? "PUT" : "POST";
      const r = await fetch(url, {
        method,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.detail || "Save failed.");
      setStatusMsg(editingId ? `Updated ${d.company_name}.` : `Added ${d.company_name}.`);
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await load();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not save IPO.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    setBusy(true);
    setErrMsg(null);
    try {
      const r = await fetch(`${API_BASE}/ipo/admin/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!r.ok) throw new Error("Delete failed.");
      setStatusMsg(`Deleted ${name}.`);
      await load();
    } catch {
      setErrMsg(`Could not delete ${name}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <Building2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>IPO Manager (Manual Fallback &amp; Refresh)</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRefresh()}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Sync NSE/BSE</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm(EMPTY_FORM);
              setShowForm((v) => !v);
            }}
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add IPO</span>
          </button>
        </div>
      </div>

      {errMsg && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{errMsg}</p>}
      {statusMsg && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{statusMsg}</p>}

      {showForm && (
        <form onSubmit={(e) => void handleSave(e)} className="mt-4 grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
          <input required value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} placeholder="Company Name *" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 sm:col-span-2" />
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as "MAINBOARD" | "SME" })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-2">
            <option value="MAINBOARD">Mainboard</option>
            <option value="SME">SME</option>
          </select>
          <input value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })} placeholder="Symbol (optional)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="date" value={form.open_date} onChange={(e) => setForm({ ...form, open_date: e.target.value })} aria-label="Open date" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="date" value={form.close_date} onChange={(e) => setForm({ ...form, close_date: e.target.value })} aria-label="Close date" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="date" value={form.allotment_date} onChange={(e) => setForm({ ...form, allotment_date: e.target.value })} aria-label="Allotment date" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="date" value={form.listing_date} onChange={(e) => setForm({ ...form, listing_date: e.target.value })} aria-label="Listing date" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input value={form.registrar_name} onChange={(e) => setForm({ ...form, registrar_name: e.target.value })} placeholder="Registrar (KFintech / MUFG Intime / Bigshare / Maashitla)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="number" step="any" value={form.price_band_min} onChange={(e) => setForm({ ...form, price_band_min: e.target.value })} placeholder="Price Band Min (₹)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="number" step="any" value={form.price_band_max} onChange={(e) => setForm({ ...form, price_band_max: e.target.value })} placeholder="Price Band Max (₹)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="number" value={form.lot_size} onChange={(e) => setForm({ ...form, lot_size: e.target.value })} placeholder="Lot Size (shares)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="number" step="any" value={form.issue_size_cr} onChange={(e) => setForm({ ...form, issue_size_cr: e.target.value })} placeholder="Issue Size (₹ Cr)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2" />
          <input type="url" value={form.rhp_url} onChange={(e) => setForm({ ...form, rhp_url: e.target.value })} placeholder="Official RHP URL (https://...)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 sm:col-span-2" />
          <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes (no GMP / no ratings)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 sm:col-span-3" />
          <div className="flex items-center gap-2 sm:col-span-3">
            <button type="submit" disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800">
              {editingId ? "Update IPO" : "Create IPO"}
            </button>
            <button type="button" onClick={() => { setShowForm(false); setEditingId(null); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-600">
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
        </form>
      )}

      <div className="mt-3 divide-y divide-slate-100 text-xs">
        {items.length === 0 ? (
          <p className="py-3 text-slate-500">No IPO records yet. Click &ldquo;Sync NSE/BSE&rdquo; or &ldquo;Add IPO&rdquo;.</p>
        ) : (
          items.map((it) => (
            <div key={it.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold text-slate-900">
                  {it.company_name} <span className="text-slate-500">({it.category} · {it.status})</span>
                </p>
                <p className="text-slate-500">
                  {it.open_date || "TBD"} → {it.close_date || "TBD"} · Source: {it.source}
                  {it.is_manual_override ? " (manual override)" : ""}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => openEdit(it)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 font-semibold text-slate-700 hover:bg-slate-50">
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <button type="button" onClick={() => void handleDelete(it.id, it.company_name)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-2.5 font-semibold text-red-700 hover:bg-red-50">
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
