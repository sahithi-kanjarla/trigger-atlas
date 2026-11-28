// "Add policy" form. Sends POST /policies; the backend re-checks everything (Pydantic),
// so the checks here are only for quick feedback. Server errors are shown as they come.

import { useState, type FormEvent } from "react";
import { api, type Pincode, type Policy, type Product } from "../api";
import { tierText } from "../lib/policy";

const ROLES = ["delivery rider", "street vendor", "auto driver", "cab driver", "construction worker", "domestic worker", "home tutor"];

const isoDay = (d: Date) => d.toLocaleDateString("en-CA"); // "2026-11-28" in local time

interface Props {
  pincodes: Pincode[];
  products: Product[];
  onCreated: (policy: Policy) => void;
  onCancel: () => void;
}

export default function PolicyForm({ pincodes, products, onCreated, onCancel }: Props) {
  const today = new Date();
  const yearLater = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate() - 1);
  const [form, setForm] = useState({
    holder_name: "",
    role: ROLES[0],
    pincode: "500081",
    product_id: String(products.at(-1)?.id ?? ""),
    start_date: isoDay(today),
    end_date: isoDay(yearLater),
    premium: "699",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const policy = await api.createPolicy({ ...form, holder_name: form.holder_name.trim(), product_id: Number(form.product_id) });
      onCreated(policy);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const product = products.find((p) => String(p.id) === form.product_id);
  const input = "mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";
  const label = "block text-xs font-medium text-slate-600";

  return (
    <form onSubmit={submit} className="rounded-xl border border-brand/20 bg-brand/[0.03] p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={label}>
          Policyholder name (fictional)
          <input required maxLength={100} value={form.holder_name} onChange={set("holder_name")} placeholder="e.g. Meena" className={input} />
        </label>
        <label className={label}>
          Work
          <select value={form.role} onChange={set("role")} className={input}>
            {ROLES.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className={label}>
          PIN code
          <select value={form.pincode} onChange={set("pincode")} className={input}>
            {pincodes.map((p) => <option key={p.pincode} value={p.pincode}>{p.pincode} · {p.area}</option>)}
          </select>
        </label>
        <label className={label}>
          Product
          <select value={form.product_id} onChange={set("product_id")} className={input}>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name.replace("Heavy Rain Cover - ", "").replace("Tiered", "Stepped")}</option>)}
          </select>
        </label>
        <label className={label}>
          Cover starts
          <input type="date" required value={form.start_date} onChange={set("start_date")} className={input} />
        </label>
        <label className={label}>
          Cover ends
          <input type="date" required min={form.start_date} value={form.end_date} onChange={set("end_date")} className={input} />
        </label>
        <label className={label}>
          Price per year (₹)
          <input type="number" required min={1} step={1} value={form.premium} onChange={set("premium")} className={input} />
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" disabled={saving} className="h-10 flex-1 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
            {saving ? "Saving…" : "Add policy"}
          </button>
          <button type="button" onClick={onCancel} className="h-10 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>
        </div>
      </div>
      {product && <p className="mt-3 text-xs text-slate-500">Pays {tierText(product.tiers)} of IMD rain in one day, at most once per day.</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-white px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200">Couldn't save: {error}</p>}
    </form>
  );
}
