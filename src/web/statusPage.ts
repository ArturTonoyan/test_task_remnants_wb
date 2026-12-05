export function renderStatusPage(): string {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>WB Stocks Sync</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #f4f5f7;
      --panel: #ffffff;
      --ink: #1c1e24;
      --muted: #6b7280;
      --muted-2: #9ca3af;
      --line: #e5e7eb;
      --line-soft: #eef0f3;
      --accent: #6d5efc;
      --accent-soft: #f0eeff;
      --ok: #374151;
      --ok-soft: #f3f4f6;
      --warn: #b45309;
      --warn-soft: #fff7ed;
      --bad: #b91c1c;
      --bad-soft: #fef2f2;
      --blue: #4b5563;
      --radius: 10px;
      --shadow: 0 1px 2px rgba(16, 24, 40, 0.04);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      color: var(--ink);
      font-family: Inter, "Segoe UI", sans-serif;
      background: var(--bg);
    }
    .app {
      max-width: 1080px;
      margin: 0 auto;
      padding: 20px 16px 40px;
    }
    .shell {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 12px;
      box-shadow: var(--shadow);
      overflow: hidden;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      border-bottom: 1px solid var(--line);
      background: #fbfbfc;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .logo {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: var(--accent);
      color: #fff;
      display: grid;
      place-items: center;
      font-size: .75rem;
      font-weight: 700;
      flex: 0 0 auto;
    }
    .brand h1 {
      margin: 0;
      font-size: 0.98rem;
      font-weight: 650;
      letter-spacing: -0.01em;
    }
    .brand p {
      margin: 2px 0 0;
      color: var(--muted);
      font-size: .78rem;
    }
    .top-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--line);
      background: #fff;
      font-size: .8rem;
      font-weight: 600;
      color: var(--muted);
    }
    .chip .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--muted-2);
    }
    .chip.ok { color: var(--ink); background: #fff; border-color: var(--line); }
    .chip.ok .dot { background: #9ca3af; }
    .chip.bad { color: var(--bad); background: var(--bad-soft); border-color: #fecaca; }
    .chip.bad .dot { background: var(--bad); }
    .chip.run { color: var(--accent); background: var(--accent-soft); border-color: #ddd8ff; }
    .chip.run .dot { background: var(--accent); animation: pulse 1s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: .35; } }
    .clock {
      font-family: "IBM Plex Mono", monospace;
      font-size: .72rem;
      color: var(--muted);
      text-align: right;
      line-height: 1.35;
    }

    .subheader {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 18px;
      border-bottom: 1px solid var(--line);
    }
    .tabs {
      display: inline-flex;
      gap: 4px;
      padding: 3px;
      background: #eef0f3;
      border-radius: 9px;
    }
    .tab {
      border: 0;
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: .84rem;
      font-weight: 600;
      padding: 7px 12px;
      border-radius: 7px;
      cursor: pointer;
    }
    .tab.active {
      background: #fff;
      color: var(--ink);
      box-shadow: var(--shadow);
    }
    .tab .count {
      margin-left: 6px;
      padding: 1px 6px;
      border-radius: 999px;
      background: #e5e7eb;
      color: var(--muted);
      font-size: .72rem;
    }
    .tab.active .count { background: var(--accent-soft); color: var(--accent); }

    .content { padding: 16px 18px 20px; }
    .panel { display: none; }
    .panel.active { display: block; }

    .steps {
      display: grid;
      gap: 10px;
    }
    .step {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: #fff;
      padding: 14px;
    }
    .step-head {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-start;
      margin-bottom: 12px;
    }
    .step-title {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      min-width: 0;
    }
    .n {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      display: grid;
      place-items: center;
      font-size: .78rem;
      font-weight: 700;
      background: #f3f4f6;
      color: var(--muted);
      flex: 0 0 auto;
    }
    .n.run { background: var(--accent-soft); color: var(--accent); }
    .n.ok { background: #f3f4f6; color: #4b5563; }
    .n.error { background: var(--bad-soft); color: var(--bad); }
    h2 {
      margin: 0;
      font-size: .95rem;
      font-weight: 650;
      letter-spacing: -0.01em;
    }
    .desc {
      margin: 3px 0 0;
      color: var(--muted);
      font-size: .8rem;
      line-height: 1.4;
    }
    .status-inline {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: .78rem;
      font-weight: 600;
      color: var(--muted);
      white-space: nowrap;
      padding-top: 4px;
    }
    .status-inline.ok { color: #6b7280; }
    .status-inline.error { color: var(--bad); }
    .status-inline.run { color: var(--accent); }
    .ico {
      width: 14px;
      height: 14px;
      display: inline-block;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 800px) {
      .grid { grid-template-columns: repeat(2, 1fr); }
      .topbar, .subheader { flex-direction: column; align-items: flex-start; }
      .clock { text-align: left; }
    }
    .cell {
      background: #f8f9fb;
      border: 1px solid var(--line-soft);
      border-radius: 8px;
      padding: 10px 11px;
    }
    .cell .label {
      color: var(--muted-2);
      font-size: .7rem;
      font-weight: 600;
      letter-spacing: .02em;
    }
    .cell .value {
      margin-top: 6px;
      font-family: "IBM Plex Mono", monospace;
      font-size: 1.15rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .ok { color: var(--ink); }
    .bad { color: var(--bad); }
    .warn { color: var(--warn); }
    .note {
      margin-top: 10px;
      color: var(--muted);
      font-size: .8rem;
      line-height: 1.45;
    }
    .mono {
      font-family: "IBM Plex Mono", monospace;
      font-size: .74rem;
      color: #4b5563;
      word-break: break-all;
    }
    .samples {
      margin-top: 10px;
      border: 1px solid var(--line-soft);
      border-radius: 8px;
      overflow: auto;
      max-height: 150px;
      background: #fafbfc;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 10px;
      border-bottom: 1px solid var(--line-soft);
      font-size: .8rem;
    }
    .row:last-child { border-bottom: 0; }

    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 10px;
    }
    .search {
      flex: 1 1 240px;
      display: flex;
      align-items: center;
      gap: 8px;
      border: 1px solid var(--line);
      background: #f8f9fb;
      border-radius: 8px;
      padding: 0 10px;
    }
    .search input {
      border: 0;
      background: transparent;
      outline: none;
      width: 100%;
      padding: 9px 0;
      font: inherit;
      font-size: .86rem;
      color: var(--ink);
    }
    .toolbar select {
      border: 1px solid var(--line);
      background: #fff;
      border-radius: 8px;
      padding: 9px 36px 9px 12px;
      font: inherit;
      font-size: .84rem;
      color: var(--ink);
      appearance: none;
      -webkit-appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%239ca3af' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 12px center;
      background-size: 12px;
    }
    .table-card {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      overflow: hidden;
      background: #fff;
    }
    .table-wrap {
      overflow: auto;
      max-height: 62vh;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: .84rem;
    }
    th, td {
      padding: 11px 12px;
      text-align: left;
      vertical-align: middle;
      border-bottom: 1px solid var(--line-soft);
    }
    thead th {
      position: sticky;
      top: 0;
      z-index: 3;
      background: #f8f9fb;
      color: var(--muted-2);
      font-size: .72rem;
      font-weight: 600;
      letter-spacing: .02em;
      text-transform: uppercase;
      cursor: pointer;
      user-select: none;
      box-shadow: inset 0 -1px 0 var(--line-soft);
    }
    thead th:hover { color: var(--ink); }
    tr:hover td { background: #fbfbfd; }
    .st {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: .8rem;
      font-weight: 600;
    }
    .st.sent, .st.ready { color: #4b5563; }
    .st.rounded { color: var(--warn); }
    .st.unmapped { color: #6b7280; }
    .st.broken, .st.failed { color: var(--bad); }
    .dot-st {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
      opacity: .9;
      flex: 0 0 auto;
      position: relative;
      z-index: 0;
    }
    .meta {
      margin: 0 0 10px;
      color: var(--muted);
      font-size: .8rem;
    }
    .foot {
      margin-top: 10px;
      color: var(--muted-2);
      font-size: .75rem;
    }
    .dash {
      display: grid;
      gap: 10px;
    }
    .dash-kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    .dash-kpi {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: #fff;
      padding: 12px 14px;
    }
    .dash-kpi .label { font-size: .72rem; color: var(--muted); font-weight: 600; }
    .dash-kpi .value {
      margin-top: 6px;
      font-family: "IBM Plex Mono", monospace;
      font-size: 1.35rem;
      font-weight: 650;
      letter-spacing: -0.02em;
      line-height: 1.1;
    }
    .dash-kpi .hint {
      margin-top: 4px;
      font-size: .72rem;
      color: var(--muted-2);
    }
    .dash-kpi.warn .value { color: var(--warn); }
    .dash-kpi.bad .value { color: var(--bad); }
    .dash-kpi.ok .value { color: var(--ink); }
    .dash-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .dash-row-3 {
      display: grid;
      grid-template-columns: 1.1fr 1fr 1fr;
      gap: 10px;
    }
    @media (max-width: 900px) {
      .dash-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .dash-row, .dash-row-3 { grid-template-columns: 1fr; }
    }
    .analytics-card {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: #fff;
      padding: 14px;
    }
    .analytics-card h3 {
      margin: 0 0 4px;
      font-size: .9rem;
      font-weight: 650;
    }
    .analytics-card .sub {
      margin: 0 0 14px;
      font-size: .75rem;
      color: var(--muted);
    }
    .chart-split {
      display: grid;
      grid-template-columns: 150px 1fr;
      gap: 14px;
      align-items: center;
    }
    @media (max-width: 520px) {
      .chart-split { grid-template-columns: 1fr; justify-items: center; }
    }
    .donut-wrap { position: relative; width: 140px; height: 140px; }
    .donut-wrap svg { width: 140px; height: 140px; display: block; }
    .donut-center {
      position: absolute;
      inset: 0;
      display: grid;
      place-content: center;
      text-align: center;
      pointer-events: none;
    }
    .donut-center .big {
      font-family: "IBM Plex Mono", monospace;
      font-size: 1.25rem;
      font-weight: 650;
      line-height: 1;
    }
    .donut-center .small {
      margin-top: 4px;
      font-size: .7rem;
      color: var(--muted);
    }
    .legend { display: flex; flex-direction: column; gap: 8px; width: 100%; }
    .legend-row {
      display: grid;
      grid-template-columns: 10px 1fr auto auto;
      gap: 8px;
      align-items: center;
      font-size: .78rem;
    }
    .legend-swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
    .legend-name { color: var(--muted); }
    .legend-val {
      font-family: "IBM Plex Mono", monospace;
      font-weight: 600;
      font-size: .75rem;
    }
    .legend-pct {
      color: var(--muted-2);
      font-family: "IBM Plex Mono", monospace;
      font-size: .72rem;
      min-width: 36px;
      text-align: right;
    }
    .funnel { display: flex; flex-direction: column; gap: 6px; }
    .funnel-step {
      display: grid;
      grid-template-columns: 88px 1fr 52px;
      gap: 8px;
      align-items: center;
    }
    .funnel-label { font-size: .75rem; color: var(--muted); }
    .funnel-track {
      height: 22px;
      background: #eef0f3;
      border-radius: 6px;
      overflow: hidden;
      position: relative;
    }
    .funnel-fill {
      height: 100%;
      border-radius: 6px;
      min-width: 2px;
      transition: width .25s ease;
    }
    .funnel-fill.csv { background: #c7c9d1; }
    .funnel-fill.valid { background: #9ca3af; }
    .funnel-fill.map { background: #7c85f5; }
    .funnel-fill.sent { background: var(--accent); }
    .funnel-val {
      font-family: "IBM Plex Mono", monospace;
      font-size: .75rem;
      font-weight: 600;
      text-align: right;
    }
    .spark-wrap { height: 120px; }
    .spark-wrap svg { width: 100%; height: 120px; display: block; }
    .spark-legend {
      display: flex;
      gap: 14px;
      margin-top: 8px;
      font-size: .72rem;
      color: var(--muted);
    }
    .spark-legend i {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 2px;
      margin-right: 5px;
      vertical-align: -1px;
    }
    .hist-mini {
      display: flex;
      flex-direction: column;
      gap: 0;
      max-height: 168px;
      overflow: auto;
      border: 1px solid var(--line-soft);
      border-radius: 8px;
      margin-top: 10px;
    }
    .hist-row {
      display: grid;
      grid-template-columns: 44px 1fr auto;
      gap: 8px;
      padding: 7px 10px;
      border-bottom: 1px solid var(--line-soft);
      font-size: .76rem;
    }
    .hist-row:last-child { border-bottom: 0; }
    .hist-ok { color: #4b5563; font-weight: 650; }
    .hist-bad { color: var(--bad); font-weight: 650; }
    .gauge-note {
      margin-top: 10px;
      font-size: .75rem;
      color: var(--muted);
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="app">
    <div class="shell">
      <div class="topbar">
        <div class="brand">
          <div class="logo">WB</div>
          <div>
            <h1>Stocks Sync</h1>
            <p>Остатки склада → Wildberries</p>
          </div>
        </div>
        <div class="top-actions">
          <div id="badge" class="chip"><span class="dot"></span><span id="badgeText">…</span></div>
          <div class="clock" id="clock">—</div>
        </div>
      </div>

      <div class="subheader">
        <div class="tabs">
          <button class="tab active" data-tab="pipeline" type="button">Пайплайн</button>
          <button class="tab" data-tab="stocks" type="button">Остатки <span class="count" id="stocksCount">0</span></button>
          <button class="tab" data-tab="analytics" type="button">Аналитика</button>
        </div>
      </div>

      <div class="content">
        <div id="panel-pipeline" class="panel active">
          <div class="steps">
            <section class="step" id="step1"></section>
            <section class="step" id="step2"></section>
            <section class="step" id="step3"></section>
            <section class="step" id="step4"></section>
          </div>
        </div>

        <div id="panel-analytics" class="panel">
          <div class="dash">
            <div class="dash-kpis" id="dashKpis"></div>
            <div class="dash-row-3">
              <section class="analytics-card">
                <h3>Воронка: файл → WB</h3>
                <p class="sub">Сколько позиций на каждом этапе</p>
                <div id="funnelChart"></div>
              </section>
              <section class="analytics-card">
                <h3>Состав остатков</h3>
                <p class="sub">По статусу после последнего прохода</p>
                <div id="statusDonut"></div>
              </section>
              <section class="analytics-card">
                <h3>HTTP к WB</h3>
                <p class="sub">Успех / ошибки / лимиты</p>
                <div id="httpDonut"></div>
              </section>
            </div>
            <div class="dash-row">
              <section class="analytics-card">
                <h3>История проходов</h3>
                <p class="sub">Сколько позиций ушло в WB за последние проходы</p>
                <div id="histChart"></div>
              </section>
              <section class="analytics-card">
                <h3>Длительность проходов</h3>
                <p class="sub">Время каждого прохода, мс</p>
                <div id="durationChart"></div>
              </section>
            </div>
          </div>
        </div>

        <div id="panel-stocks" class="panel">
          <p class="meta" id="stocksMeta">—</p>
          <div class="toolbar">
            <label class="search">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3-3"/></svg>
              <input id="q" type="search" placeholder="Найти баркод или причину" />
            </label>
            <select id="statusFilter">
              <option value="all">Все статусы</option>
              <option value="sent">Отправлено</option>
              <option value="ready">Готово</option>
              <option value="rounded">Округлено</option>
              <option value="unmapped">Без chrtId</option>
              <option value="broken">Битые</option>
              <option value="failed">Ошибка WB</option>
            </select>
            <select id="sortBy">
              <option value="barcode">Сорт: баркод</option>
              <option value="amount">Сорт: остаток</option>
              <option value="status">Сорт: статус</option>
            </select>
          </div>
          <div class="table-card">
            <div class="table-wrap" id="tableWrap">
              <table>
                <thead>
                  <tr>
                    <th data-sort="barcode">Баркод</th>
                    <th data-sort="warehouse">Склад</th>
                    <th data-sort="amount">Остаток</th>
                    <th data-sort="status">Статус</th>
                    <th>Детали</th>
                  </tr>
                </thead>
                <tbody id="stocksBody"></tbody>
              </table>
            </div>
          </div>
        </div>

        <p class="foot">Обновление каждые 2 сек</p>
      </div>
    </div>
  </div>

  <script>
    const el = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    const n = (v) => Number(v || 0);
    const statusLabel = { pending: "ожидание", running: "в работе", ok: "готово", error: "ошибка", skip: "особо" };
    const modeRu = { normal: "обычный", stale: "устарел", missing: "нет файла" };
    const stockStatusRu = {
      sent: "Отправлено", ready: "Готово", rounded: "Округлено",
      unmapped: "Без chrtId", broken: "Битый", failed: "Ошибка WB",
    };

    const ui = {
      tab: "pipeline",
      q: "",
      statusFilter: "all",
      sortBy: "barcode",
      sortDir: 1,
      tableScroll: 0,
      stockItems: [],
      history: [],
      httpStats: { total: 0, ok: 0, fail: 0, rateLimited: 0 },
      last: null,
    };

    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.tab = btn.dataset.tab;
        document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === ui.tab));
        document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + ui.tab));
      });
    });
    el("q").addEventListener("input", (e) => { ui.q = e.target.value; renderStocksTable(); });
    el("statusFilter").addEventListener("change", (e) => { ui.statusFilter = e.target.value; renderStocksTable(); });
    el("sortBy").addEventListener("change", (e) => { ui.sortBy = e.target.value; renderStocksTable(); });
    document.querySelectorAll("th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.dataset.sort;
        if (ui.sortBy === key) ui.sortDir *= -1;
        else { ui.sortBy = key; ui.sortDir = 1; el("sortBy").value = key; }
        renderStocksTable();
      });
    });
    el("tableWrap").addEventListener("scroll", () => { ui.tableScroll = el("tableWrap").scrollTop; });

    function icon(status) {
      if (status === "ok") return "✓";
      if (status === "error") return "!";
      if (status === "running") return "…";
      return "·";
    }

    function cells(items) {
      return \`<div class="grid">\${items.map((c) => \`
        <div class="cell">
          <div class="label">\${esc(c.label)}</div>
          <div class="value \${c.cls || ""}">\${esc(c.value)}</div>
        </div>\`).join("")}</div>\`;
    }

    function stepCard({ num, title, desc, status, body, note, samples }) {
      return \`
        <div class="step-head">
          <div class="step-title">
            <div class="n \${esc(status)}">\${num}</div>
            <div>
              <h2>\${esc(title)}</h2>
              <p class="desc">\${esc(desc)}</p>
            </div>
          </div>
          <div class="status-inline \${esc(status)}"><span>\${icon(status)}</span>\${esc(statusLabel[status] || status)}</div>
        </div>
        \${body}
        \${note ? \`<div class="note">\${note}</div>\` : ""}
        \${samples || ""}\`;
    }

    function countdown(nextRunAt, nowIso) {
      if (!nextRunAt) return "сейчас";
      const ms = new Date(nextRunAt).getTime() - new Date(nowIso || Date.now()).getTime();
      if (ms <= 0) return "сейчас";
      const sec = Math.ceil(ms / 1000);
      return sec >= 60 ? \`через \${Math.floor(sec / 60)}м \${sec % 60}с\` : \`через \${sec}с\`;
    }

    function rememberScroll(rootId, selector) {
      const root = el(rootId);
      if (!root) return 0;
      return selector ? (root.querySelector(selector)?.scrollTop ?? 0) : (root.scrollTop ?? 0);
    }
    function restoreScroll(rootId, selector, top) {
      const root = el(rootId);
      if (!root) return;
      const node = selector ? root.querySelector(selector) : root;
      if (node) node.scrollTop = top;
    }

    function renderPipeline(d) {
      const csv = d.csvStep || {};
      const norm = d.normalizeStep || {};
      const send = d.sendStep || {};
      const y = window.scrollY;
      const s1 = rememberScroll("step1", ".samples");
      const s2 = rememberScroll("step2", ".samples");
      const s3 = rememberScroll("step3", ".samples");

      el("step1").innerHTML = stepCard({
        num: 1,
        title: "Чтение CSV",
        desc: "Файл обмена читается раз в минуту после прошлого прохода",
        status: csv.status || "pending",
        body: cells([
          { label: "Когда", value: csv.at ? csv.at.slice(11, 19) : "—" },
          { label: "Строк", value: n(csv.rawLines) },
          { label: "Баркодов", value: n(csv.uniqueBarcodes) },
          { label: "Режим", value: modeRu[csv.mode] || csv.mode || "—" },
        ]),
        note: \`Файл: <span class="mono">\${esc(csv.path || d.csvPath || "—")}</span>\${csv.error ? " · " + esc(csv.error) : ""} · следующее чтение: <strong>\${esc(countdown(d.nextRunAt, d.now))}</strong>\`,
      });

      const broken = norm.brokenSamples || [];
      const unmapped = d.unmappedBarcodes || [];
      el("step2").innerHTML = stepCard({
        num: 2,
        title: "Нормализация",
        desc: "Битые строки и маппинг barcode → chrtId; 12,5 округляем до целого",
        status: norm.status || "pending",
        body: cells([
          { label: "Валидных", value: n(norm.validRows), cls: "ok" },
          { label: "Битых", value: n(norm.brokenRows), cls: n(norm.brokenRows) ? "warn" : "ok" },
          { label: "Без chrtId", value: n(norm.unmapped), cls: n(norm.unmapped) ? "warn" : "ok" },
          { label: "К отправке", value: n(norm.readyToSend), cls: n(norm.readyToSend) ? "ok" : "bad" },
        ]),
        note: \`Сумма остатков: <strong>\${esc(n(norm.stockSum))}</strong> шт.\`,
        samples: (broken.length || unmapped.length) ? \`<div class="samples">
          \${broken.slice(0, 8).map((b) => \`<div class="row"><span>стр. \${esc(b.line)} · \${esc(b.raw)}</span><span class="mono">\${esc(b.reason)}</span></div>\`).join("")}
          \${unmapped.slice(0, 8).map((b) => \`<div class="row"><span>\${esc(b)}</span><span class="mono">нет chrtId</span></div>\`).join("")}
        </div>\` : "",
      });

      const failed = (d.failed || []).filter((f) => /Пакет|лимит|HTTP|batch|склад/i.test(f.reason || ""));
      const whIds = (d.warehouseIds && d.warehouseIds.length) ? d.warehouseIds.join(", ") : (send.warehouseId ?? "—");
      const whNote = (d.warehouseResults || []).map((r) =>
        \`\${esc(r.warehouse)} #\${esc(r.warehouseId)}: \${r.ok ? "OK " + n(r.updated) : "FAIL"}\`
      ).join(" · ");
      el("step3").innerHTML = stepCard({
        num: 3,
        title: "Отправка в Wildberries",
        desc: "Батчи по складам; при ошибке WB — весь набор склада заново",
        status: send.status || "pending",
        body: cells([
          { label: "Ушло в WB", value: n(send.updated), cls: send.status === "ok" ? "ok" : "" },
          { label: "Склады", value: whIds },
          { label: "Retry", value: n(send.retries), cls: n(send.retries) ? "warn" : "" },
          { label: "Итог", value: send.status === "ok" ? "OK" : send.status === "error" ? "FAIL" : "—", cls: send.status === "ok" ? "ok" : send.status === "error" ? "bad" : "" },
        ]),
        note: send.at
          ? \`Отправка: <span class="mono">\${esc(send.at.slice(11, 19))}</span>\${whNote ? " · " + whNote : ""}\${send.error ? " · " + esc(String(send.error).slice(0, 140)) : ""}\`
          : "Ещё не отправляли",
        samples: failed.length ? \`<div class="samples">\${failed.slice(0, 8).map((f) => \`<div class="row"><span>WB</span><span class="mono">\${esc((f.reason || "").slice(0, 110))}</span></div>\`).join("")}</div>\` : "",
      });

      const mark = d.marking || {};
      const markStatus = mark.success === true ? "ok" : mark.success === false ? "error" : mark.startedAt ? "running" : "pending";
      const markResults = mark.results || [];
      el("step4").innerHTML = stepCard({
        num: 4,
        title: "Маркировка (Честный знак)",
        desc: "TS-0195 / TS-0250 → поставка + sgtin",
        status: markStatus,
        body: cells([
          { label: "New orders", value: n(mark.ordersSeen) },
          { label: "Целевых", value: n(mark.ordersTarget), cls: n(mark.ordersTarget) ? "ok" : "" },
          { label: "Закреплено", value: n(mark.attached), cls: n(mark.attached) ? "ok" : "" },
          { label: "Кодов осталось", value: n(mark.codesLeft), cls: n(mark.codesLeft) ? "" : "warn" },
        ]),
        note: mark.message
          ? \`\${esc(mark.message)}\${(mark.supplies || []).length ? " · поставки: " + esc((mark.supplies || []).join(", ")) : ""}\`
          : "Ещё не запускали",
        samples: markResults.length ? \`<div class="samples">\${markResults.slice(0, 12).map((r) => \`<div class="row"><span>#\${esc(r.orderId)} · \${esc(r.article)}</span><span class="mono">\${esc(r.sgtinAttached ? "sgtin OK" : (r.error || "—"))}</span></div>\`).join("")}</div>\` : "",
      });

      restoreScroll("step1", ".samples", s1);
      restoreScroll("step2", ".samples", s2);
      restoreScroll("step3", ".samples", s3);
      window.scrollTo(0, y);
    }

    function renderStocksTable() {
      const wrap = el("tableWrap");
      const keep = wrap.scrollTop || ui.tableScroll;
      let rows = [...ui.stockItems];
      const q = ui.q.trim().toLowerCase();
      if (ui.statusFilter !== "all") rows = rows.filter((r) => r.status === ui.statusFilter);
      if (q) rows = rows.filter((r) =>
        String(r.barcode).includes(q) ||
        String(r.warehouse || "").toLowerCase().includes(q) ||
        String(r.reason || "").toLowerCase().includes(q)
      );
      rows.sort((a, b) => {
        const av = a[ui.sortBy], bv = b[ui.sortBy];
        if (typeof av === "number" && typeof bv === "number") return (av - bv) * ui.sortDir;
        return String(av ?? "").localeCompare(String(bv ?? ""), "ru") * ui.sortDir;
      });
      el("stocksMeta").textContent = \`Показано \${rows.length} из \${ui.stockItems.length}\`;
      el("stocksCount").textContent = String(ui.stockItems.length);
      el("stocksBody").innerHTML = rows.length
        ? rows.map((r) => \`
            <tr>
              <td class="mono">\${esc(r.barcode)}</td>
              <td>\${esc(r.warehouse || "—")}</td>
              <td>\${esc(r.amount)}</td>
              <td><span class="st \${esc(r.status)}"><span class="dot-st"></span>\${esc(stockStatusRu[r.status] || r.status)}</span></td>
              <td>\${esc(r.reason || (r.chrtId ? "chrtId " + r.chrtId : "—"))}</td>
            </tr>\`).join("")
        : \`<tr><td colspan="5" class="note">Нет строк по фильтру</td></tr>\`;
      wrap.scrollTop = keep;
      ui.tableScroll = keep;
    }

    function pct(part, whole) {
      if (!whole) return 0;
      return Math.round((part / whole) * 100);
    }

    function donut(segments, centerBig, centerSmall) {
      const size = 140, stroke = 18, r = (size - stroke) / 2, c = 2 * Math.PI * r;
      const total = segments.reduce((s, x) => s + x.value, 0) || 1;
      let offset = 0;
      const rings = segments.map((seg) => {
        const len = (seg.value / total) * c;
        const dash = \`\${len} \${Math.max(0, c - len)}\`;
        const elSvg = \`<circle cx="\${size/2}" cy="\${size/2}" r="\${r}" fill="none" stroke="\${seg.color}" stroke-width="\${stroke}" stroke-dasharray="\${dash}" stroke-dashoffset="\${-offset}" stroke-linecap="butt" />\`;
        offset += len;
        return elSvg;
      }).join("");
      const legend = segments.map((seg) => \`
        <div class="legend-row">
          <span class="legend-swatch" style="background:\${seg.color}"></span>
          <span class="legend-name">\${esc(seg.label)}</span>
          <span class="legend-val">\${esc(seg.value)}</span>
          <span class="legend-pct">\${pct(seg.value, total)}%</span>
        </div>\`).join("");
      return \`<div class="chart-split">
        <div class="donut-wrap">
          <svg viewBox="0 0 \${size} \${size}" aria-hidden="true">
            <circle cx="\${size/2}" cy="\${size/2}" r="\${r}" fill="none" stroke="#eef0f3" stroke-width="\${stroke}" />
            <g transform="rotate(-90 \${size/2} \${size/2})">\${rings}</g>
          </svg>
          <div class="donut-center"><div class="big">\${esc(centerBig)}</div><div class="small">\${esc(centerSmall)}</div></div>
        </div>
        <div class="legend">\${legend}</div>
      </div>\`;
    }

    function funnel(steps) {
      const max = Math.max(...steps.map((s) => s.value), 1);
      return \`<div class="funnel">\${steps.map((s) => \`
        <div class="funnel-step">
          <div class="funnel-label">\${esc(s.label)}</div>
          <div class="funnel-track"><div class="funnel-fill \${esc(s.cls)}" style="width:\${Math.max(2, Math.round(s.value / max * 100))}%"></div></div>
          <div class="funnel-val">\${esc(s.value)}</div>
        </div>\`).join("")}</div>\`;
    }

    function histBars(hist, key, colorOk, colorBad, withList) {
      const rows = [...hist].slice(0, 12).reverse();
      if (!rows.length) {
        return \`<div class="gauge-note">Пока нет проходов — график появится после синка</div>\`;
      }
      const vals = rows.map((h) => n(h[key]));
      const max = Math.max(...vals, 1);
      const W = 420, H = 120, pad = 8, gap = 4;
      const barW = Math.max(8, (W - pad * 2 - gap * (rows.length - 1)) / rows.length);
      const unit = key === "durationMs" ? " мс" : "";
      const bars = rows.map((h, i) => {
        const v = n(h[key]);
        const bh = Math.max(v > 0 ? 3 : 0, Math.round((v / max) * (H - 28)));
        const x = pad + i * (barW + gap);
        const y = H - 18 - bh;
        const fill = h.success === false ? colorBad : colorOk;
        const label = (h.finishedAt || "").slice(11, 16) || "—";
        return \`
          <rect x="\${x}" y="\${y}" width="\${barW}" height="\${bh}" rx="3" fill="\${fill}">
            <title>\${esc(label)}: \${esc(v)}\${unit} · \${h.success === false ? "FAIL" : "OK"}</title>
          </rect>
          <text x="\${x + barW / 2}" y="\${H - 4}" text-anchor="middle" fill="#9ca3af" font-size="9" font-family="IBM Plex Mono, monospace">\${esc(label)}</text>\`;
      }).join("");
      const list = withList ? \`<div class="hist-mini">\${[...hist].slice(0, 8).map((h) => \`
        <div class="hist-row">
          <span class="\${h.success ? "hist-ok" : "hist-bad"}">\${h.success ? "OK" : "FAIL"}</span>
          <span>\${esc(modeRu[h.mode] || h.mode || "—")} · \${esc(n(h.updatedCount))} шт · retry \${esc(n(h.retries))}</span>
          <span class="mono">\${esc((h.finishedAt || "").slice(11, 19) || "—")} · \${esc(n(h.durationMs))}мс</span>
        </div>\`).join("")}</div>\` : "";
      return \`<div class="spark-wrap"><svg viewBox="0 0 \${W} \${H}" preserveAspectRatio="none">\${bars}</svg></div>
        <div class="spark-legend"><span><i style="background:\${colorOk}"></i>OK</span><span><i style="background:\${colorBad}"></i>ошибка</span></div>
        \${list}\`;
    }

    function renderAnalytics() {
      const items = ui.stockItems || [];
      const counts = { sent: 0, ready: 0, rounded: 0, unmapped: 0, broken: 0, failed: 0 };
      let stockSum = 0;
      for (const it of items) {
        if (counts[it.status] !== undefined) counts[it.status] += 1;
        stockSum += n(it.amount);
      }
      const d = ui.last || {};
      const hs = ui.httpStats || {};
      const hist = ui.history || [];
      const okRuns = hist.filter((h) => h.success).length;
      const failRuns = hist.filter((h) => h.success === false).length;
      const csvRows = n(d.csvStep?.uniqueBarcodes ?? d.csvRows);
      const broken = n(d.invalidRows ?? counts.broken);
      const unmapped = n(d.unmappedBarcodes?.length ?? counts.unmapped);
      const updated = n(d.updatedCount);
      const readyPool = counts.sent + counts.ready + counts.rounded;
      const httpTotal = n(hs.total);
      const httpOkPct = httpTotal ? pct(n(hs.ok), httpTotal) : 0;

      el("dashKpis").innerHTML = [
        { label: "В файле", value: csvRows, hint: "уникальных баркодов", cls: "" },
        { label: "Ушло в WB", value: updated, hint: csvRows ? pct(updated, csvRows) + "% от файла" : "позиций", cls: "ok" },
        { label: "Проблемы", value: broken + unmapped + counts.failed, hint: "битые + без chrtId + ошибки", cls: (broken + unmapped + counts.failed) ? "warn" : "ok" },
        { label: "Сумма остатков", value: stockSum, hint: "штук к отправке/отправлено", cls: "" },
      ].map((k) => \`
        <div class="dash-kpi \${esc(k.cls)}">
          <div class="label">\${esc(k.label)}</div>
          <div class="value">\${esc(k.value)}</div>
          <div class="hint">\${esc(k.hint)}</div>
        </div>\`).join("");

      el("funnelChart").innerHTML = funnel([
        { label: "В CSV", value: csvRows, cls: "csv" },
        { label: "Валидных", value: Math.max(0, csvRows - broken), cls: "valid" },
        { label: "С chrtId", value: Math.max(0, csvRows - broken - unmapped), cls: "map" },
        { label: "В WB", value: updated || readyPool, cls: "sent" },
      ]);

      const statusSegs = [
        { label: "Отправлено", value: counts.sent, color: "#6d5efc" },
        { label: "Готово", value: counts.ready, color: "#9ca3af" },
        { label: "Округлено", value: counts.rounded, color: "#d97706" },
        { label: "Без chrtId", value: counts.unmapped, color: "#f59e0b" },
        { label: "Битые", value: counts.broken, color: "#b91c1c" },
        { label: "Ошибка WB", value: counts.failed, color: "#ef4444" },
      ].filter((s) => s.value > 0);
      el("statusDonut").innerHTML = statusSegs.length
        ? donut(statusSegs, String(items.length), "позиций")
        : \`<div class="gauge-note">Нет данных по остаткам</div>\`;

      const httpSegs = [
        { label: "OK", value: n(hs.ok), color: "#6d5efc" },
        { label: "Ошибки", value: n(hs.fail), color: "#b91c1c" },
        { label: "429 лимит", value: n(hs.rateLimited), color: "#d97706" },
      ].filter((s) => s.value > 0);
      el("httpDonut").innerHTML = httpSegs.length
        ? donut(httpSegs, httpOkPct + "%", "успех") + \`<div class="gauge-note">всего запросов: \${esc(httpTotal)} · retry: \${esc(n(d.retries))} · проходов OK/FAIL: \${esc(okRuns)}/\${esc(failRuns)}</div>\`
        : \`<div class="gauge-note">HTTP-запросов ещё не было</div>\`;

      el("histChart").innerHTML = histBars(hist, "updatedCount", "#6d5efc", "#b91c1c", true);
      el("durationChart").innerHTML = histBars(hist, "durationMs", "#9ca3af", "#b91c1c", false);
    }

    function render(d) {
      const running = !!d.running;
      const badge = el("badge");
      badge.className = "chip " + (running ? "run" : d.success ? "ok" : d.success === false ? "bad" : "");
      el("badgeText").textContent = running
        ? "Идёт проход"
        : d.success === true
          ? "Последний проход OK"
          : d.success === false
            ? "Есть ошибки"
            : "Ожидание";
      el("clock").innerHTML = \`сейчас \${esc((d.now || "").slice(11, 19) || "—")}<br>чтение CSV: \${esc(countdown(d.nextRunAt, d.now))}\`;

      ui.stockItems = d.stockItems || [];
      ui.history = d.history || [];
      ui.httpStats = d.httpStats || { total: 0, ok: 0, fail: 0, rateLimited: 0 };
      ui.last = d;
      renderPipeline(d);
      renderStocksTable();
      renderAnalytics();
    }

    async function tick() {
      const y = window.scrollY;
      try {
        render(await (await fetch("/api/status")).json());
      } catch {
        el("badgeText").textContent = "Нет связи";
      }
      window.scrollTo(0, y);
    }
    tick();
    setInterval(tick, 2000);
  </script>
</body>
</html>`;
}
