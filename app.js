// small helpers
const $ = (sel) => document.querySelector(sel);
const fmt = (n) => (Number.isFinite(n) ? n.toFixed(1) : "");

let lastResults = [];

function normalizeRow(row) {
  // make keys lowercase & trimmed
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    out[String(k).trim().toLowerCase()] = typeof v === "string" ? v.trim() : v;
  }
  // coerce numbers if they came as strings
  const num = (x) => (x === "" || x == null ? null : Number(String(x).replace(/[%\s]/g, "")));
  out.obesity_rate = num(out.obesity_rate);
  out.mammography_rate = num(out.mammography_rate);
  return out;
}

function validateColumns(rows) {
  const needed = ["county", "state", "obesity_rate", "mammography_rate"];
  const have = Object.keys(rows[0] || {}).map((k) => k.toLowerCase());
  const missing = needed.filter((c) => !have.includes(c));
  return { ok: missing.length === 0, missing };
}

function renderTable(rows) {
  const container = $("#results");
  if (!rows.length) {
    container.innerHTML = "<p>No rows matched your criteria.</p>";
    return;
  }

  const headers = [
    { key: "county", label: "County" },
    { key: "state", label: "State" },
    { key: "obesity_rate", label: "Obesity % (↑)" },
    { key: "mammography_rate", label: "Mammography % (↓)" },
    { key: "gap_score", label: "Gap Score (Obesity - Mammography)" }
  ];

  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  headers.forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h.label;
    th.addEventListener("click", () => {
      const asc = th.dataset.asc !== "true";
      th.dataset.asc = String(asc);
      rows.sort((a, b) => {
        const va = a[h.key] ?? "";
        const vb = b[h.key] ?? "";
        if (typeof va === "number" && typeof vb === "number") {
          return asc ? va - vb : vb - va;
        }
        return asc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
      });
      renderTable(rows); // re-render
    });
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  rows.forEach((r) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${r.county || ""}</td>
      <td>${r.state || ""}</td>
      <td>${fmt(r.obesity_rate)}</td>
      <td>${fmt(r.mammography_rate)}</td>
      <td>${fmt(r.gap_score)}</td>
    `;
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);

  container.innerHTML = "";
  container.appendChild(table);
}

function downloadCSV(rows) {
  const header = ["county","state","obesity_rate","mammography_rate","gap_score"];
  const lines = [header.join(",")];
  rows.forEach(r => {
    lines.push([
      r.county ?? "",
      r.state ?? "",
      r.obesity_rate ?? "",
      r.mammography_rate ?? "",
      r.gap_score ?? ""
    ].join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "county_screening_results.csv";
  a.click();
  URL.revokeObjectURL(url);
}

$("#analyzeBtn").addEventListener("click", () => {
  const file = $("#csvFile").files[0];
  if (!file) { alert("Please choose a CSV file first."); return; }

  const obesityMin = Number($("#obesityMin").value);
  const mammMax = Number($("#mammMax").value);

  Papa.parse(file, {
    header: true,
    skipEmptyLines: true,
    complete: ({ data, errors }) => {
      if (errors?.length) {
        console.warn("CSV parse errors:", errors.slice(0,3));
      }
      const normalized = data.map(normalizeRow);

      const colCheck = validateColumns(normalized);
      if (!colCheck.ok) {
        alert("Missing columns: " + colCheck.missing.join(", ") +
              "\nMake sure your header row includes: county, state, obesity_rate, mammography_rate");
        return;
      }

      const filtered = normalized
        .filter(r =>
          Number.isFinite(r.obesity_rate) &&
          Number.isFinite(r.mammography_rate) &&
          r.obesity_rate >= obesityMin &&
          r.mammography_rate <= mammMax
        )
        .map(r => ({ ...r, gap_score: r.obesity_rate - r.mammography_rate }))
        .sort((a,b) => {
          // primary sort: obesity desc, secondary: mammography asc
          if (b.obesity_rate !== a.obesity_rate) return b.obesity_rate - a.obesity_rate;
          return a.mammography_rate - b.mammography_rate;
        });

      lastResults = filtered;
      $("#summary").textContent =
        `Matched ${filtered.length} counties (Obesity ≥ ${obesityMin}%, Mammography ≤ ${mammMax}%).`;
      $("#downloadBtn").disabled = filtered.length === 0;
      renderTable(filtered);
    }
  });
});

$("#downloadBtn").addEventListener("click", () => {
  if (!lastResults.length) return;
  downloadCSV(lastResults);
});
