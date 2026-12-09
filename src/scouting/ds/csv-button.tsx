"use client";
export function CsvButton({ name, rows }: { name: string; rows: (string | number)[][] }) {
  return (
    <button type="button" className="tool no-print" onClick={() => {
      const csv = rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = `${name}.csv`; a.click();
    }}>CSV</button>
  );
}
