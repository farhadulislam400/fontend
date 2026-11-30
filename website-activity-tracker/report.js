const COLORS = ["#38bdf8", "#4ade80", "#facc15", "#f472b6", "#a78bfa", "#fb923c"];
let allLogs = [];

function renderBars(containerId, items, unit = "") {
  const container = document.getElementById(containerId);
  container.innerHTML = "";
  if (!items.length) {
    container.innerHTML = `<div style="color:#64748b;font-size:13px;">No data available yet.</div>`;
    return;
  }

  const maxVal = Math.max(...items.map((i) => i.value), 1);
  items.forEach((item, idx) => {
    const pct = Math.round((item.value / maxVal) * 100);
    const color = COLORS[idx % COLORS.length];
    const row = document.createElement("div");
    row.className = "bar-row";
    row.innerHTML = `
      <div class="bar-meta">
        <span>${item.label}</span>
        <strong>${item.value}${unit}</strong>
      </div>
      <div class="bar-track">
        <div class="bar-fill" style="width:${pct}%; background:${color};"></div>
      </div>
    `;
    container.appendChild(row);
  });
}

function buildDashboard(logs) {
  document.getElementById("totalEvents").textContent = logs.length;

  const domains = new Set();
  const actionCounts = {};
  const domainCounts = {};
  const holdItems = [];
  let totalHoldSec = 0;

  logs.forEach((log) => {
    actionCounts[log.action] = (actionCounts[log.action] || 0) + 1;

    let host = "Unknown";
    try {
      host = new URL(log.url).hostname || log.url;
    } catch (e) {
      host = log.url;
    }
    domains.add(host);
    domainCounts[host] = (domainCounts[host] || 0) + 1;

    if (log.duration && log.duration !== "-") {
      const sec = parseFloat(log.duration);
      if (!isNaN(sec)) {
        totalHoldSec += sec;
        holdItems.push({
          label: `${log.details.slice(0, 55)} (${host})`,
          value: sec
        });
      }
    }
  });

  document.getElementById("uniqueDomains").textContent = domains.size;
  document.getElementById("totalHoldTime").textContent = `${totalHoldSec.toFixed(1)}s`;
  document.getElementById("primaryUser").textContent =
    logs.length > 0 ? logs[logs.length - 1].userName : "No User Recorded";

  const actionArray = Object.entries(actionCounts)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  renderBars("actionChart", actionArray);

  const domainArray = Object.entries(domainCounts)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  renderBars("domainChart", domainArray);

  const topHolds = holdItems.sort((a, b) => b.value - a.value).slice(0, 6);
  renderBars("holdChart", topHolds, "s");

  const tbody = document.getElementById("logTableBody");
  tbody.innerHTML = "";
  [...logs].reverse().slice(0, 100).forEach((row) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${row.userName}</td>
      <td><span class="tag">${row.action}</span></td>
      <td>${row.details}</td>
      <td>${row.duration}</td>
      <td style="max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${row.url}">${row.url}</td>
      <td>${row.timestamp}</td>
    `;
    tbody.appendChild(tr);
  });
}

chrome.storage.local.get({ logs: [] }, (data) => {
  allLogs = data.logs;
  buildDashboard(allLogs);
});

document.getElementById("actionFilter").addEventListener("change", (e) => {
  const val = e.target.value;
  if (val === "ALL") {
    buildDashboard(allLogs);
  } else {
    buildDashboard(allLogs.filter((l) => l.action === val));
  }
});

document.getElementById("printPdfBtn").addEventListener("click", () => {
  window.print();
});

document.getElementById("exportCsvBtn").addEventListener("click", () => {
  if (!allLogs.length) return alert("No logs to export!");
  const headers = ["User Name / Email", "Website URL", "Action Type", "Details", "Hold Duration", "Timestamp"];
  const csvRows = [headers.join(",")];
  allLogs.forEach((row) => {
    const values = [row.userName, row.url, row.action, row.details, row.duration, row.timestamp].map(
      (v) => `"${String(v).replace(/"/g, '""')}"`
    );
    csvRows.push(values.join(","));
  });
  const blob = new Blob(["\uFEFF" + csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `activity_report_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});
