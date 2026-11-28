// Number and date formatting shared by all pages (Indian style: ₹1,00,000 and "14 October 2020").

export const rupees = (n: number | string) => `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;

export const longDate = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

export const shortDate = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
