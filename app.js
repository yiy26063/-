(() => {
  "use strict";

  const state = { headers: [], rows: [], originalRows: [], filename: "", generatedScaleGroups: new Set() };
  const rowsPerPage = 10;
  let dataPage = 1;
  let missingPage = 1;
  const testMethods = [
    { id: "one-sample-t", title: "單一樣本 t 檢定", category: "有母數・單一樣本", description: "比較樣本平均數與指定的假設平均數。", fields: [{ key: "x", label: "數值欄位", type: "numeric" }, { key: "mu", label: "假設平均數 μ₀", type: "number", value: "0" }] },
    { id: "student-t", title: "Student 獨立樣本 t 檢定", category: "有母數・兩獨立組", description: "兩組獨立樣本，假設變異數相等。", fields: [{ key: "x", label: "數值欄位", type: "numeric" }, { key: "group", label: "分組欄位", type: "categorical" }] },
    { id: "welch-t", title: "Welch t 檢定", category: "有母數・兩獨立組", description: "兩組獨立樣本，不假設變異數相等。", fields: [{ key: "x", label: "數值欄位", type: "numeric" }, { key: "group", label: "分組欄位", type: "categorical" }] },
    { id: "paired-t", title: "配對樣本 t 檢定", category: "有母數・配對樣本", description: "比較同一個案兩次測量的平均差；兩欄須依列一一配對。", fields: [{ key: "x", label: "測量欄位 1", type: "numeric" }, { key: "y", label: "測量欄位 2", type: "numeric" }] },
    { id: "one-way-anova", title: "單因子變異數分析（One-way ANOVA）", category: "有母數・多組獨立樣本", description: "比較兩組以上獨立樣本平均數；整體 F 檢定不指出哪些組別不同。", fields: [{ key: "x", label: "數值欄位", type: "numeric" }, { key: "group", label: "分組欄位", type: "categorical" }] },
    { id: "mann-whitney", title: "Mann–Whitney U 檢定", category: "無母數・兩獨立組", description: "兩組獨立樣本秩檢定；p 值採含 ties 校正的常態近似。", fields: [{ key: "x", label: "數值欄位", type: "numeric" }, { key: "group", label: "分組欄位", type: "categorical" }] },
    { id: "wilcoxon-signed-rank", title: "Wilcoxon 符號等級檢定", category: "無母數・配對樣本", description: "對配對差值執行符號等級檢定；零差值排除，p 值採含 ties 與連續性校正的常態近似。", fields: [{ key: "x", label: "測量欄位 1", type: "numeric" }, { key: "y", label: "測量欄位 2", type: "numeric" }] },
    { id: "kruskal-wallis", title: "Kruskal–Wallis 檢定", category: "無母數・多組獨立樣本", description: "兩組以上獨立樣本秩檢定；以卡方近似計算 p 值。", fields: [{ key: "x", label: "數值欄位", type: "numeric" }, { key: "group", label: "分組欄位", type: "categorical" }] },
    { id: "repeated-anova", title: "重複量數 ANOVA", category: "有母數・重複量測", description: "寬格式資料；每列為同一個案，選取的數值欄為重複條件，僅納入完整個案。", fields: [{ key: "columns", label: "重複測量欄位（至少 2 欄）", type: "multiple-numeric", preferred: ["Age", "Biomarker", "Follow-up"] }] },
    { id: "friedman", title: "Friedman 檢定", category: "無母數・重複量測", description: "寬格式配對資料的多條件秩檢定；以含 ties 校正的卡方近似計算 p 值。", fields: [{ key: "columns", label: "重複測量欄位（至少 3 欄）", type: "multiple-numeric", preferred: ["Age", "Biomarker", "Follow-up"] }] },
    { id: "pearson", title: "Pearson 積差相關", category: "相關分析・有母數", description: "線性相關；以 t 分布檢定相關係數。", fields: [{ key: "x", label: "數值欄位 X", type: "numeric" }, { key: "y", label: "數值欄位 Y", type: "numeric" }] },
    { id: "spearman", title: "Spearman 等級相關", category: "相關分析・無母數", description: "以平均秩計算等級相關；顯著性採 t 近似。", fields: [{ key: "x", label: "數值欄位 X", type: "numeric" }, { key: "y", label: "數值欄位 Y", type: "numeric" }] },
    { id: "kendall", title: "Kendall τ-b 等級相關", category: "相關分析・無母數", description: "適用含 ties 的等級資料；使用 τ-b 與 ties 校正的常態近似檢定。", fields: [{ key: "x", label: "數值欄位 X", type: "numeric" }, { key: "y", label: "數值欄位 Y", type: "numeric" }] },
    { id: "brown-forsythe", title: "Brown–Forsythe 變異數同質性檢定", category: "有母數假設檢查", description: "以各組中位數為中心的 Levene 型檢定；適用於檢查組間變異數同質性。", fields: [{ key: "x", label: "數值欄位", type: "numeric" }, { key: "group", label: "分組欄位", type: "categorical" }] },
    { id: "jarque-bera", title: "Jarque–Bera 常態性檢定", category: "常態性檢查・漸近法", description: "依偏態與超額峰度檢查常態性；卡方近似需較大樣本，至少 20 筆完整觀測值。", fields: [{ key: "x", label: "數值欄位", type: "numeric" }] }
  ];
  const renderedCharts = new Set();
  const renderedAnalyses = new Set();
  const plotTargets = ["research", "survival", "cox", "roc"];
  const defaultPlotSettings = () => ({
    title: "", xLabel: "", yLabel: "", font: "Arial", fontSize: "14", palette: "Set2",
    xMin: "", xMax: "", xStep: "", yMin: "", yMax: "", yStep: ""
  });
  const plotSettingsByTarget = Object.fromEntries(plotTargets.map((target) => [target, defaultPlotSettings()]));
  let activeSettingTarget = "research";
  const palettes = {
    Set2: ["#66c2a5", "#fc8d62", "#8da0cb", "#e78ac3", "#a6d854", "#ffd92f", "#e5c494"],
    Dark2: ["#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e", "#e6ab02"],
    Set1: ["#e41a1c", "#377eb8", "#4daf4a", "#984ea3", "#ff7f00", "#a65628"],
    Pastel1: ["#fbb4ae", "#b3cde3", "#ccebc5", "#decbe4", "#fed9a6", "#ffffcc"],
    Viridis: ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"],
    colorblind: ["#0072b2", "#e69f00", "#009e73", "#d55e00", "#cc79a7", "#56b4e9"]
  };
  const $ = (id) => document.getElementById(id);
  const j = window.jStat;

  function isMissing(value) {
    return value === null || value === undefined || (typeof value === "string" && ["", "na", "n/a", "nan", "null"].includes(value.trim().toLowerCase()));
  }
  function normalizeCell(value) { return isMissing(value) ? null : value; }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }
  function num(value) {
    if (isMissing(value)) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  function numbers(column, rows = state.rows) {
    return rows.map((row) => num(row[column])).filter((value) => value !== null);
  }
  function levels(column, rows = state.rows) {
    return [...new Set(rows.map((row) => row[column]).filter((value) => value !== null && value !== ""))]
      .sort((a, b) => String(a).localeCompare(String(b), "zh-Hant", { numeric: true }));
  }
  function numericColumns() {
    return state.headers.filter((header) => numbers(header).length >= 2 && new Set(numbers(header)).size > 1);
  }
  function categoricalColumns() {
    return state.headers.filter((header) => {
      const unique = levels(header).length;
      const maxLevels = Math.min(30, Math.max(10, Math.floor(state.rows.length * 0.5)));
      return unique >= 2 && unique <= maxLevels && (numbers(header).length < state.rows.length * 0.9 || unique <= 10);
    });
  }
  function fmt(value, digits = 5) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
    return Number(value).toLocaleString("zh-TW", { maximumSignificantDigits: digits });
  }
  function fmtP(value) {
    if (!Number.isFinite(Number(value))) return "—";
    if (Number(value) === 0) return "<1e-15";
    return Number(value) < 1e-5 ? Number(value).toExponential(3) : fmt(value);
  }
  function mean(values) { return values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN; }
  function variance(values) {
    if (values.length < 2) return NaN;
    const avg = mean(values);
    return values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1);
  }
  function quantile(values, q) {
    if (!values.length) return NaN;
    const sorted = [...values].sort((a, b) => a - b);
    const position = (sorted.length - 1) * q;
    const lower = Math.floor(position);
    const fraction = position - lower;
    return sorted[lower] + (sorted[Math.min(lower + 1, sorted.length - 1)] - sorted[lower]) * fraction;
  }
  function median(values) { return quantile(values, 0.5); }
  function pStudent(t, df) { return Math.min(1, Math.max(0, 2 * (1 - j.studentt.cdf(Math.abs(t), df)))); }
  function pChi(stat, df) { return Math.min(1, Math.max(0, 1 - j.chisquare.cdf(stat, df))); }
  function pF(stat, df1, df2) { return Math.min(1, Math.max(0, 1 - j.centralF.cdf(stat, df1, df2))); }
  function pNormal(z) { return Math.min(1, Math.max(0, 2 * (1 - j.normal.cdf(Math.abs(z), 0, 1)))); }
  function metricCards(items) {
    return `<div class="metrics">${items.map(([label, value]) => `<div class="metric"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join("")}</div>`;
  }
  function tableHtml(headers, rows) {
    if (!rows.length) return '<p class="muted">沒有可顯示的資料。</p>';
    return `<div class="table-wrap"><table><thead><tr>${headers.map((value) => `<th>${esc(value)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${esc(value)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  function outputError(id, message) { $(id).innerHTML = `<p class="status error">${esc(message)}</p>`; }
  function clearPlot(id, key) {
    if (window.Plotly) Plotly.purge(id);
    renderedCharts.delete(key);
  }
  function setStatus(message, error = false) {
    $("data-status").textContent = message;
    $("data-status").classList.toggle("error", error);
  }
  function populateSelect(id, options, { blank = false, preferred = [], multiple = false } = {}) {
    const select = $(id);
    const old = multiple ? [...select.selectedOptions].map((option) => option.value) : select.value;
    const optionValues = [...new Set(options.map((value) => String(value)))];
    select.multiple = multiple;
    select.replaceChildren();
    if (blank && !multiple) select.add(new Option("不分組", ""));
    optionValues.forEach((value) => select.add(new Option(value, value)));
    if (multiple) {
      const selected = old.filter((value) => optionValues.includes(value));
      const chosen = selected.length ? selected : optionValues.filter((value) => preferred.some((hint) => value.toLowerCase().includes(hint.toLowerCase())));
      [...select.options].forEach((option) => { option.selected = chosen.includes(option.value); });
    } else {
      const oldStillValid = optionValues.includes(old);
      const chosen = oldStillValid ? old : (optionValues.find((value) => preferred.some((hint) => value.toLowerCase().includes(hint.toLowerCase()))) || optionValues[0] || "");
      select.value = chosen;
    }
  }
  function chosenMultiple(id) { return [...$(id).selectedOptions].map((option) => option.value); }
  function chosenValues(id) { return [...$(id).selectedOptions].map((option) => option.value); }
  function renderTestBlocks() {
    $("test-method-cards").innerHTML = testMethods.map((method) => {
      const fields = method.fields.map((field) => {
        const id = `test-${method.id}-${field.key}`;
        if (field.type === "number") {
          return `<label>${esc(field.label)}<input id="${id}" type="number" step="any" value="${esc(field.value)}"></label>`;
        }
        const multiple = field.type === "multiple-numeric" ? " multiple" : "";
        return `<label>${esc(field.label)}<select id="${id}"${multiple}></select></label>`;
      }).join("");
      return `<details class="test-card"><summary><span>${esc(method.title)}</span><span class="test-category">${esc(method.category)}</span></summary><p class="muted">${esc(method.description)}</p><div class="grid">${fields}</div><button class="action" type="button" data-test-run="${method.id}" style="margin-top:10px">執行檢定</button><div id="test-output-${method.id}" class="output"></div></details>`;
    }).join("");
  }
  function refreshTestControls() {
    const nums = numericColumns();
    const cats = categoricalColumns();
    testMethods.forEach((method) => method.fields.forEach((field) => {
      if (field.type === "number") return;
      const multiple = field.type === "multiple-numeric";
      populateSelect(`test-${method.id}-${field.key}`, multiple ? nums : field.type === "categorical" ? cats : nums, {
        multiple,
        preferred: field.preferred || (field.type === "categorical" ? ["Treatment Group", "Group", "Sex"] : field.key === "y" ? ["Biomarker", "Follow-up"] : ["Age", "Biomarker"])
      });
    }));
  }
  function renderPagination(prefix, total, currentPage) {
    const pageCount = Math.max(1, Math.ceil(total / rowsPerPage));
    const page = Math.min(currentPage, pageCount);
    const first = total ? (page - 1) * rowsPerPage + 1 : 0;
    const last = Math.min(page * rowsPerPage, total);
    $(`${prefix}-page-info`).textContent = `第 ${page} / ${pageCount} 頁（${first}–${last}，共 ${total} 列）`;
    $(`${prefix}-prev-page`).disabled = page <= 1;
    $(`${prefix}-next-page`).disabled = page >= pageCount;
    return page;
  }
  function renderData() {
    $("restore-data").disabled = !state.originalRows.length;
    $("data-metrics").innerHTML = metricCards([
      ["資料列", state.rows.length],
      ["欄位", state.headers.length],
      ["缺失值總數", state.rows.reduce((sum, row) => sum + state.headers.filter((header) => isMissing(row[header])).length, 0)],
      ["含缺失值資料列", state.rows.filter((row) => state.headers.some((header) => isMissing(row[header]))).length]
    ]);
    const selected = chosenMultiple("missing-columns");
    const nMissing = selected.length
      ? state.rows.filter((row) => selected.some((column) => isMissing(row[column]))).length
      : 0;
    $("missing-summary").textContent = selected.length
      ? `依目前選取的 ${selected.length} 個欄位，將刪除 ${nMissing} 筆資料列。`
      : "請至少選擇一個欄位。";
    $("drop-missing").disabled = !selected.length || !nMissing;
    const missingRows = state.rows.map((row, index) => ({
      row,
      index,
      missingColumns: state.headers.filter((header) => isMissing(row[header]))
    })).filter((item) => item.missingColumns.length);
    $("missing-rows-count").textContent = missingRows.length.toLocaleString("zh-TW");
    missingPage = renderPagination("missing", missingRows.length, missingPage);
    const missingStart = (missingPage - 1) * rowsPerPage;
    const missingShown = missingRows.slice(missingStart, missingStart + rowsPerPage);
    $("missing-rows-table").innerHTML = tableHtml(
      ["資料列", "缺失欄位", ...state.headers],
      missingShown.map(({ row, index, missingColumns }) => [
        index + 1,
        missingColumns.join("、"),
        ...state.headers.map((header) => isMissing(row[header]) ? "NA" : row[header])
      ])
    );
    dataPage = renderPagination("data", state.rows.length, dataPage);
    const dataStart = (dataPage - 1) * rowsPerPage;
    const dataShown = state.rows.slice(dataStart, dataStart + rowsPerPage);
    $("data-table").innerHTML = tableHtml(
      ["資料列", ...state.headers],
      dataShown.map((row, index) => [
        dataStart + index + 1,
        ...state.headers.map((header) => isMissing(row[header]) ? "NA" : row[header])
      ])
    );
  }
  function groupRows(column) {
    const grouped = new Map();
    state.rows.forEach((row) => {
      const key = row[column];
      if (key === null || key === "") return;
      if (!grouped.has(String(key))) grouped.set(String(key), []);
      grouped.get(String(key)).push(row);
    });
    return grouped;
  }
  function rank(values) {
    const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
    const ranks = new Array(values.length);
    for (let i = 0; i < sorted.length;) {
      let end = i + 1;
      while (end < sorted.length && sorted[end].value === sorted[i].value) end++;
      const average = (i + 1 + end) / 2;
      for (let k = i; k < end; k++) ranks[sorted[k].index] = average;
      i = end;
    }
    return ranks;
  }
  function correlation(x, y) {
    if (x.length !== y.length || x.length < 3) throw new Error("成對有效資料至少需要 3 筆。");
    const mx = mean(x), my = mean(y);
    const sx = Math.sqrt(x.reduce((sum, v) => sum + (v - mx) ** 2, 0));
    const sy = Math.sqrt(y.reduce((sum, v) => sum + (v - my) ** 2, 0));
    if (!sx || !sy) throw new Error("欄位沒有變異，無法計算相關係數。");
    const r = x.reduce((sum, v, i) => sum + (v - mx) * (y[i] - my), 0) / (sx * sy);
    const t = r * Math.sqrt((x.length - 2) / Math.max(1e-15, 1 - r * r));
    return { r, t, df: x.length - 2, p: pStudent(t, x.length - 2) };
  }
  function completePairs(xColumn, yColumn) {
    const pairs = [];
    state.rows.forEach((row) => {
      const x = num(row[xColumn]), y = num(row[yColumn]);
      if (x !== null && y !== null) pairs.push([x, y]);
    });
    return pairs;
  }

  function parseCsvText(text) {
    const workbook = XLSX.read(text, { type: "string", raw: true });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new Error("檔案沒有可讀取的工作表。");
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
    if (grid.length < 2) throw new Error("檔案至少需要標題列和一筆資料。");
    const headers = grid[0].map((value, index) => String(value ?? "").trim() || `欄位 ${index + 1}`);
    const rows = grid.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => {
      let value = normalizeCell(cells[index] ?? null);
      if (typeof value === "number" && !Number.isFinite(value)) value = null;
      return [header, value];
    }))).filter((row) => headers.some((header) => row[header] !== null && row[header] !== ""));
    return { headers, rows };
  }
  async function importFile(file) {
    if (!window.XLSX) throw new Error("Excel/CSV 元件載入失敗，請確認網路連線並重新整理。");
    let workbook;
    if (file.name.toLowerCase().endsWith(".csv")) {
      workbook = XLSX.read(await file.text(), { type: "string", raw: true });
    } else {
      workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    }
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new Error("檔案沒有可讀取的工作表。");
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
    if (grid.length < 2) throw new Error("檔案至少需要標題列和一筆資料。");
    const headers = grid[0].map((value, index) => String(value ?? "").trim() || `欄位 ${index + 1}`);
    const rows = grid.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => [header, normalizeCell(cells[index] ?? null)])))
      .filter((row) => headers.some((header) => row[header] !== null && row[header] !== ""));
    if (!rows.length) throw new Error("找不到有效資料列。");
    return { headers: [...new Set(headers)], rows };
  }
  function setDataset(dataset, filename) {
    state.headers = dataset.headers;
    state.rows = dataset.rows;
    state.originalRows = dataset.rows.map((row) => ({ ...row }));
    state.filename = filename;
    state.generatedScaleGroups.clear();
    $("scale-group-name").value = "";
    $("scale-group-output").replaceChildren();
    $("scale-group-status").textContent = "";
    dataPage = 1;
    missingPage = 1;
    populateSelect("missing-columns", state.headers, { multiple: true });
    refreshAllControls();
    renderData();
    renderDescriptive();
    setStatus(`已載入「${filename}」：${state.rows.length.toLocaleString("zh-TW")} 筆、${state.headers.length} 欄。`);
    refreshRenderedAnalyses();
  }
  function refreshAllControls() {
    const nums = numericColumns();
    const cats = categoricalColumns();
    const events = cats.filter((column) => /status|event|vital/i.test(column)).concat(cats.filter((column) => !/status|event|vital/i.test(column)));
    populateSelect("desc-numeric", nums, { multiple: true, preferred: ["Age", "Biomarker", "Follow-up"] });
    populateSelect("desc-group", cats, { blank: true, preferred: ["Treatment Group", "Group", "Sex"] });
    populateSelect("scale-source", nums, { preferred: ["Age", "Biomarker"] });
    refreshTestControls();
    populateSelect("chi-row", cats, { preferred: ["Treatment Group", "Group", "Sex"] });
    populateSelect("chi-col", cats, { preferred: ["Event Status", "status"] });
    populateSelect("surv-time", nums, { preferred: ["Follow-up", "Survival", "Time"] });
    populateSelect("surv-event", events, { preferred: ["Event Status", "OS status", "event"] });
    populateSelect("surv-group", cats, { blank: true, preferred: ["Treatment Group", "Sex"] });
    populateSelect("cox-time", nums, { preferred: ["Follow-up", "Survival", "Time"] });
    populateSelect("cox-event", events, { preferred: ["Event Status", "OS status", "event"] });
    populateSelect("cox-covariates", [...nums, ...cats.filter((column) => !/status|event|vital/i.test(column))], { multiple: true, preferred: ["Age", "Treatment Group"] });
    refreshCoxReferenceControl();
    populateSelect("plot-x", $("plot-type").value === "scatter" ? nums : cats, {
      preferred: $("plot-type").value === "scatter" ? ["Age", "Biomarker"] : ["Treatment Group"]
    });
    populateSelect("plot-y", nums, { preferred: ["Biomarker", "Age"] });
    populateSelect("roc-target", events, { preferred: ["Event Status", "OS status", "event"] });
    populateSelect("roc-score", nums, { preferred: ["Biomarker", "TMB"] });
    refreshEventValues("surv-event", "surv-event-value");
    refreshEventValues("cox-event", "cox-event-value");
    refreshEventValues("roc-target", "roc-positive");
    updateAutomaticScaleCutpoint();
  }
  function updateScaleGroupMethod() {
    const custom = $("scale-group-method").value === "custom";
    $("scale-cutpoints-control").hidden = !custom;
    $("scale-bin-count-control").hidden = custom;
  }
  function updateAutomaticScaleCutpoint() {
    if ($("scale-group-method").value !== "custom") return;
    const source = $("scale-source").value;
    if (!source) return;
    const values = numbers(source);
    if (values.length) $("scale-cutpoints").value = String(quantile(values, 0.5));
  }
  function setScaleGroupStatus(message, error = false) {
    $("scale-group-status").textContent = message;
    $("scale-group-status").classList.toggle("error", error);
  }
  function createScaleGroups() {
    try {
      const source = $("scale-source").value;
      if (!source) throw new Error("請先選擇尺度變數。");
      const values = numbers(source);
      if (!values.length) throw new Error("選取的尺度變數沒有有效數值。");
      const method = $("scale-group-method").value;
      let cuts;
      let requestedBins = null;
      if (method === "custom") {
        const rawCutpoints = $("scale-cutpoints").value.trim();
        if (!rawCutpoints) {
          const median = quantile(values, 0.5);
          if (!Number.isFinite(median)) throw new Error("無法計算尺度變數的中位數切點。");
          $("scale-cutpoints").value = String(median);
        }
        const parts = $("scale-cutpoints").value.split(",").map((part) => part.trim());
        if (!parts.length || parts.some((part) => !part)) throw new Error("請以逗號輸入一個以上的數值切點。");
        cuts = parts.map(Number);
        if (cuts.some((cut) => !Number.isFinite(cut))) throw new Error("自訂切點必須全部為有效數值。");
        cuts.sort((a, b) => a - b);
        if (new Set(cuts).size !== cuts.length) throw new Error("自訂切點不可重複。");
      } else {
        const binCount = Number($("scale-bin-count").value);
        if (!Number.isInteger(binCount) || binCount < 2 || binCount > 20) throw new Error("組數請設定為 2 到 20 的整數。");
        requestedBins = binCount;
        const min = values.reduce((current, value) => Math.min(current, value), Infinity);
        const max = values.reduce((current, value) => Math.max(current, value), -Infinity);
        if (min === max) throw new Error("尺度變數沒有範圍，無法分組。");
        if (method === "equal-width") {
          cuts = Array.from({ length: binCount - 1 }, (_, index) => min + (max - min) * (index + 1) / binCount);
        } else {
          cuts = [...new Set(Array.from({ length: binCount - 1 }, (_, index) => quantile(values, (index + 1) / binCount))
            .filter((cut) => cut > min && cut < max))];
          if (!cuts.length) throw new Error("資料值重複過多，所選組數無法產生有效分位數切點。");
        }
      }

      const groupName = $("scale-group-name").value.trim() || `${source} 分組`;
      if (groupName.length > 80) throw new Error("分組欄位名稱不可超過 80 個字元。");
      if (groupName === source) throw new Error("新分組欄位名稱不可與來源尺度變數相同。");
      if (state.headers.includes(groupName) && !state.generatedScaleGroups.has(groupName)) {
        throw new Error("此欄位名稱已存在，請輸入新的分組欄位名稱。");
      }

      const cutLabel = (cut) => Number(cut).toLocaleString("zh-TW", { maximumSignificantDigits: 10 });
      const labels = [
        `≤ ${cutLabel(cuts[0])}`,
        ...cuts.slice(1).map((cut, index) => `(${cutLabel(cuts[index])}, ${cutLabel(cut)}]`),
        `> ${cutLabel(cuts.at(-1))}`
      ];
      const categorize = (row) => {
        const value = num(row[source]);
        if (value === null) return null;
        const index = cuts.findIndex((cut) => value <= cut);
        return labels[index < 0 ? labels.length - 1 : index];
      };
      const applyGrouping = (rows) => rows.map((row) => ({ ...row, [groupName]: categorize(row) }));
      if (!state.headers.includes(groupName)) state.headers.push(groupName);
      state.rows = applyGrouping(state.rows);
      state.originalRows = applyGrouping(state.originalRows);
      state.generatedScaleGroups.add(groupName);

      refreshAllControls();
      const coxOptions = [...$("cox-covariates").options];
      coxOptions.forEach((option) => {
        option.selected = option.value === groupName || (option.value !== source && option.selected);
      });
      renderData();
      refreshRenderedAnalyses();
      const counts = labels.map((label) => [label, state.rows.filter((row) => row[groupName] === label).length]);
      const binSummary = requestedBins === null ? "" : `（設定 ${requestedBins} 組，實際 ${labels.length} 組）`;
      $("scale-group-output").innerHTML = `<p class="muted">已建立「${esc(groupName)}」，分組規則為 ${method === "custom" ? "自訂切點" : method === "equal-width" ? "等距區間" : "分位數"}${binSummary}；使用切點：${esc(cuts.map(cutLabel).join(", "))}。</p>${tableHtml(["分組區間", "資料列數"], counts)}`;
      setScaleGroupStatus(`已建立尺度分組「${groupName}」，可在資料明細、分組分析與繪圖中使用。`);
    } catch (error) {
      setScaleGroupStatus(error.message, true);
    }
  }
  function refreshEventValues(sourceId, targetId) {
    const col = $(sourceId).value;
    const vals = col ? levels(col) : [];
    populateSelect(targetId, vals, { preferred: ["Event", "Deceased", "Death", "1"] });
  }
  function refreshCoxReferenceControl() {
    const columnSelect = $("cox-reference-column");
    const levelSelect = $("cox-reference-level");
    const oldColumn = columnSelect.value;
    const oldLevel = levelSelect.value;
    const chosen = chosenMultiple("cox-covariates");
    const categorical = chosen.filter((column) => {
      const complete = state.rows.filter((row) => row[column] !== null && row[column] !== "");
      const numeric = numbers(column, complete);
      return numeric.length !== complete.length || new Set(numeric).size <= 5;
    });
    columnSelect.replaceChildren(new Option("不指定（使用欄位預設參考組）", ""));
    categorical.forEach((column) => columnSelect.add(new Option(column, column)));
    columnSelect.value = categorical.includes(oldColumn) ? oldColumn : "";
    refreshCoxReferenceLevels();
    if ([...levelSelect.options].some((option) => option.value === oldLevel)) levelSelect.value = oldLevel;
  }
  function refreshCoxReferenceLevels() {
    const column = $("cox-reference-column").value;
    const levelSelect = $("cox-reference-level");
    levelSelect.replaceChildren();
    if (!column) {
      levelSelect.add(new Option("請先選擇參考組欄位", ""));
      levelSelect.disabled = true;
      return;
    }
    levelSelect.disabled = false;
    let vals = levels(column);
    if (state.generatedScaleGroups.has(column)) {
      const low = vals.find((value) => /^≤ /.test(String(value)));
      if (low) vals = [low, ...vals.filter((value) => value !== low)];
    }
    vals.forEach((value) => levelSelect.add(new Option(String(value), String(value))));
  }

  function renderDescriptive() {
    const selected = chosenMultiple("desc-numeric");
    const grouping = $("desc-group").value;
    const rows = [];
    selected.forEach((column) => {
      const subsets = grouping ? [...groupRows(grouping).entries()] : [["整體", state.rows]];
      subsets.forEach(([group, subset]) => {
        const values = numbers(column, subset).sort((a, b) => a - b);
        if (!values.length) return;
        const avg = mean(values), sd = Math.sqrt(variance(values));
        const skew = values.length > 2 && sd ? values.reduce((sum, value) => sum + ((value - avg) / sd) ** 3, 0) * values.length / ((values.length - 1) * (values.length - 2)) : NaN;
        const kurt = values.length > 3 && sd ? values.reduce((sum, value) => sum + ((value - avg) / sd) ** 4, 0) * values.length * (values.length + 1) / ((values.length - 1) * (values.length - 2) * (values.length - 3)) - 3 * (values.length - 1) ** 2 / ((values.length - 2) * (values.length - 3)) : NaN;
        rows.push([column, group, values.length, fmt(avg), fmt(sd), fmt(median(values)), fmt(quantile(values, .25)), fmt(quantile(values, .75)), fmt(values[0]), fmt(values.at(-1)), fmt(skew), fmt(kurt)]);
      });
    });
    $("desc-output").innerHTML = tableHtml(["數值欄位", grouping || "分組", "n", "平均", "標準差", "中位數", "Q1", "Q3", "最小值", "最大值", "偏態", "Fisher 超額峰度"], rows);
    renderedAnalyses.add("descriptive");
  }
  function renderTest(testId) {
    const method = testMethods.find((item) => item.id === testId);
    if (!method) return;
    const value = (key) => $(`test-${testId}-${key}`).value;
    const outputId = `test-output-${testId}`;
    const groupSamples = (minN = 1) => {
      const groups = [...groupRows(value("group")).entries()]
        .map(([name, subset]) => [name, numbers(value("x"), subset)])
        .filter(([, observations]) => observations.length >= minN);
      if (groups.length < 2) throw new Error("至少需要兩組符合樣本數要求的有效資料。");
      return groups;
    };
    const anova = (groups) => {
      const all = groups.flatMap(([, observations]) => observations);
      const df1 = groups.length - 1, df2 = all.length - groups.length;
      if (df1 < 1 || df2 < 1) throw new Error("此分析需要至少兩組且有組內自由度。");
      const grand = mean(all);
      const ssBetween = groups.reduce((sum, [, observations]) => sum + observations.length * (mean(observations) - grand) ** 2, 0);
      const ssWithin = groups.reduce((sum, [, observations]) => sum + observations.reduce((subtotal, x) => subtotal + (x - mean(observations)) ** 2, 0), 0);
      if (!ssWithin) throw new Error("組內沒有變異，無法計算 F 統計量。");
      const f = (ssBetween / df1) / (ssWithin / df2);
      return { f, df1, df2, p: pF(f, df1, df2), ssBetween, ssWithin, all };
    };
    const completeRepeated = (columns) => state.rows
      .map((row) => columns.map((column) => num(row[column])))
      .filter((observations) => observations.every((observation) => observation !== null));
    try {
      let cards = [], details = "";
      if (testId === "one-sample-t") {
        const observations = numbers(value("x"));
        if (observations.length < 2) throw new Error("單一樣本 t 檢定至少需要 2 筆有效資料。");
        const sd = Math.sqrt(variance(observations));
        if (!sd) throw new Error("樣本沒有變異，無法計算 t 統計量。");
        const muText = value("mu");
        const mu = Number(muText);
        if (!muText.trim() || !Number.isFinite(mu)) throw new Error("請輸入有效的假設平均數 μ₀。");
        const t = (mean(observations) - mu) / (sd / Math.sqrt(observations.length));
        const df = observations.length - 1;
        cards = [["t 統計量", fmt(t)], ["自由度", df], ["雙尾 p 值", fmtP(pStudent(t, df))], ["樣本平均", fmt(mean(observations))]];
        details = `n=${observations.length}；假設平均數 μ₀=${fmt(mu)}。`;
      } else if (testId === "jarque-bera") {
        const observations = numbers(value("x"));
        if (observations.length < 20) throw new Error("Jarque–Bera 卡方近似至少需要 20 筆完整觀測值。");
        const center = mean(observations);
        const moments = [2, 3, 4].map((power) => mean(observations.map((observation) => (observation - center) ** power)));
        if (!(moments[0] > 0)) throw new Error("樣本沒有變異，無法檢定常態性。");
        const skewness = moments[1] / moments[0] ** 1.5;
        const excessKurtosis = moments[2] / moments[0] ** 2 - 3;
        const jb = observations.length / 6 * (skewness ** 2 + excessKurtosis ** 2 / 4);
        cards = [["JB 統計量", fmt(jb)], ["自由度", 2], ["p 值（卡方近似）", fmtP(pChi(jb, 2))], ["偏態／超額峰度", `${fmt(skewness)} / ${fmt(excessKurtosis)}`]];
        details = `有效樣本數：${observations.length}；小樣本下漸近 p 值可能不準確。`;
      } else if (testId === "student-t" || testId === "welch-t" || testId === "mann-whitney" || testId === "one-way-anova" || testId === "kruskal-wallis" || testId === "brown-forsythe") {
        const valid = groupSamples(testId === "brown-forsythe" ? 2 : 1);
        if (testId === "student-t" || testId === "welch-t" || testId === "mann-whitney") {
          if (valid.length !== 2) throw new Error("此方法要求分組欄位恰有兩組有效資料。");
          const [aName, a] = valid[0], [bName, b] = valid[1];
          if (a.length < 2 || b.length < 2) throw new Error("兩組皆至少需要 2 筆有效資料。");
          if (testId === "student-t" || testId === "welch-t") {
            const va = variance(a), vb = variance(b);
            let t, df;
            if (testId === "student-t") {
              const pooled = ((a.length - 1) * va + (b.length - 1) * vb) / (a.length + b.length - 2);
              if (!pooled) throw new Error("兩組資料皆無變異，無法計算 t 檢定。");
              t = (mean(a) - mean(b)) / Math.sqrt(pooled * (1 / a.length + 1 / b.length));
              df = a.length + b.length - 2;
            } else {
              const se2 = va / a.length + vb / b.length;
              if (!se2) throw new Error("兩組資料皆無變異，無法計算 Welch t 檢定。");
              t = (mean(a) - mean(b)) / Math.sqrt(se2);
              df = se2 ** 2 / ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
            }
            cards = [["t 統計量", fmt(t)], ["自由度", fmt(df)], ["雙尾 p 值", fmtP(pStudent(t, df))], ["平均差", fmt(mean(a) - mean(b))]];
            details = `${aName}: n=${a.length}, 平均=${fmt(mean(a))}; ${bName}: n=${b.length}, 平均=${fmt(mean(b))}.`;
          } else {
            const combined = [...a, ...b], ranks = rank(combined), n1 = a.length, n2 = b.length;
            const u = ranks.slice(0, n1).reduce((sum, current) => sum + current, 0) - n1 * (n1 + 1) / 2;
            const ties = [...new Set(combined)].map((item) => combined.filter((current) => current === item).length).filter((count) => count > 1);
            const tieTerm = ties.reduce((sum, count) => sum + count ** 3 - count, 0);
            const sd = Math.sqrt(n1 * n2 / 12 * ((n1 + n2 + 1) - tieTerm / ((n1 + n2) * (n1 + n2 - 1))));
            if (!sd) throw new Error("資料全部相同，無法計算 Mann–Whitney U 檢定。");
            const z = Math.sign(u - n1 * n2 / 2) * Math.max(0, Math.abs(u - n1 * n2 / 2) - .5) / sd;
            cards = [["U 統計量", fmt(u)], ["z 統計量", fmt(z)], ["雙尾 p 值（常態近似）", fmtP(pNormal(z))], ["樣本數", `${n1}, ${n2}`]];
            details = `${aName} 對 ${bName}；使用含 ties 與連續性校正的常態近似。`;
          }
        } else if (testId === "one-way-anova") {
          const result = anova(valid);
          cards = [["F 統計量", fmt(result.f)], ["自由度", `${result.df1}, ${result.df2}`], ["p 值", fmtP(result.p)], ["η²", fmt(result.ssBetween / (result.ssBetween + result.ssWithin))]];
          details = `有效組別數：${valid.length}；總樣本數：${result.all.length}。`;
        } else if (testId === "brown-forsythe") {
          const deviations = valid.map(([name, observations]) => [name, observations.map((observation) => Math.abs(observation - median(observations)))]);
          const result = anova(deviations);
          cards = [["Brown–Forsythe F", fmt(result.f)], ["自由度", `${result.df1}, ${result.df2}`], ["p 值", fmtP(result.p)], ["組別數", valid.length]];
          details = "以各組中位數為中心檢查變異數同質性。";
        } else {
          const all = valid.flatMap(([, observations]) => observations);
          const ranks = rank(all), rankSums = [];
          let offset = 0;
          valid.forEach(([name, observations]) => {
            rankSums.push([name, observations.length, ranks.slice(offset, offset + observations.length).reduce((sum, current) => sum + current, 0)]);
            offset += observations.length;
          });
          let h = 12 / (all.length * (all.length + 1)) * rankSums.reduce((sum, [, n, rankSum]) => sum + rankSum ** 2 / n, 0) - 3 * (all.length + 1);
          const ties = [...new Set(all)].map((item) => all.filter((current) => current === item).length).filter((count) => count > 1);
          const correction = 1 - ties.reduce((sum, count) => sum + count ** 3 - count, 0) / (all.length ** 3 - all.length);
          if (!correction) throw new Error("所有觀測值相同，無法計算 Kruskal–Wallis 檢定。");
          h = Math.max(0, h / correction);
          cards = [["H 統計量", fmt(h)], ["自由度", valid.length - 1], ["p 值（卡方近似）", fmtP(pChi(h, valid.length - 1))], ["ε²", fmt(Math.max(0, (h - valid.length + 1) / (all.length - valid.length)))]];
          details = `有效組別數：${valid.length}；ties 已校正。`;
        }
      } else if (testId === "paired-t" || testId === "wilcoxon-signed-rank") {
        const pairs = completePairs(value("x"), value("y"));
        const differences = pairs.map(([x, y]) => x - y);
        if (testId === "paired-t") {
          if (differences.length < 2) throw new Error("配對 t 檢定至少需要 2 對完整觀測值。");
          const sd = Math.sqrt(variance(differences));
          if (!sd) throw new Error("配對差值沒有變異，無法計算 t 統計量。");
          const t = mean(differences) / (sd / Math.sqrt(differences.length));
          const df = differences.length - 1;
          cards = [["t 統計量", fmt(t)], ["自由度", df], ["雙尾 p 值", fmtP(pStudent(t, df))], ["平均配對差", fmt(mean(differences))]];
          details = `完整配對數：${differences.length}；差值定義為欄位 1 − 欄位 2。`;
        } else {
          const nonzero = differences.filter((difference) => difference !== 0);
          if (nonzero.length < 2) throw new Error("Wilcoxon 符號等級檢定至少需要 2 個非零配對差值。");
          const absRanks = rank(nonzero.map(Math.abs));
          const wPlus = nonzero.reduce((sum, difference, index) => sum + (difference > 0 ? absRanks[index] : 0), 0);
          const ties = [...new Set(nonzero.map(Math.abs))].map((item) => nonzero.filter((difference) => Math.abs(difference) === item).length).filter((count) => count > 1);
          const n = nonzero.length;
          const varianceW = (n * (n + 1) * (2 * n + 1)) / 24 - ties.reduce((sum, count) => sum + count ** 3 - count, 0) / 48;
          if (!(varianceW > 0)) throw new Error("無法估計 Wilcoxon 檢定變異數。");
          const z = Math.sign(wPlus - n * (n + 1) / 4) * Math.max(0, Math.abs(wPlus - n * (n + 1) / 4) - .5) / Math.sqrt(varianceW);
          cards = [["正秩和 W⁺", fmt(wPlus)], ["z 統計量", fmt(z)], ["雙尾 p 值（常態近似）", fmtP(pNormal(z))], ["非零配對數", n]];
          details = `完整配對數：${pairs.length}；零差值排除。`;
        }
      } else if (testId === "repeated-anova" || testId === "friedman") {
        const columns = chosenMultiple(`test-${testId}-columns`);
        if (columns.length < (testId === "friedman" ? 3 : 2)) throw new Error(testId === "friedman" ? "Friedman 檢定至少選擇 3 個重複測量欄位。" : "重複量數 ANOVA 至少選擇 2 個測量欄位。");
        const matrix = completeRepeated(columns);
        const n = matrix.length, k = columns.length;
        if (n < 2) throw new Error("至少需要 2 個完整個案。");
        if (testId === "repeated-anova") {
          const grand = mean(matrix.flat());
          const subjectMeans = matrix.map(mean);
          const conditionMeans = columns.map((_, column) => mean(matrix.map((row) => row[column])));
          const ssTotal = matrix.reduce((sum, row) => sum + row.reduce((subtotal, item) => subtotal + (item - grand) ** 2, 0), 0);
          const ssSubjects = k * subjectMeans.reduce((sum, item) => sum + (item - grand) ** 2, 0);
          const ssConditions = n * conditionMeans.reduce((sum, item) => sum + (item - grand) ** 2, 0);
          const ssError = ssTotal - ssSubjects - ssConditions;
          const df1 = k - 1, df2 = (n - 1) * (k - 1);
          if (!(ssError > 0)) throw new Error("誤差變異為零，無法計算重複量數 ANOVA。");
          const f = (ssConditions / df1) / (ssError / df2);
          cards = [["F 統計量", fmt(f)], ["自由度", `${df1}, ${df2}`], ["p 值", fmtP(pF(f, df1, df2))], ["部分 η²", fmt(ssConditions / (ssConditions + ssError))]];
          details = `完整個案數：${n}；測量條件數：${k}。此為單因子重複量數 ANOVA，未套用球形度校正。`;
        } else {
          const rankSums = new Array(k).fill(0);
          let tieTerm = 0;
          matrix.forEach((row) => {
            const ranks = rank(row);
            ranks.forEach((rankValue, index) => { rankSums[index] += rankValue; });
            [...new Set(row)].forEach((item) => {
              const count = row.filter((current) => current === item).length;
              if (count > 1) tieTerm += count ** 3 - count;
            });
          });
          const correction = 1 - tieTerm / (n * (k ** 3 - k));
          if (!(correction > 0)) throw new Error("所有重複測量值相同，無法計算 Friedman 檢定。");
          const q = Math.max(0, (12 / (n * k * (k + 1)) * rankSums.reduce((sum, rankSum) => sum + rankSum ** 2, 0) - 3 * n * (k + 1)) / correction);
          cards = [["χ² 統計量", fmt(q)], ["自由度", k - 1], ["p 值（卡方近似）", fmtP(pChi(q, k - 1))], ["Kendall’s W", fmt(q / (n * (k - 1)))]];
          details = `完整個案數：${n}；測量條件數：${k}；ties 已校正。`;
        }
      } else {
        const pairs = completePairs(value("x"), value("y"));
        const x = pairs.map(([a]) => a), y = pairs.map(([, b]) => b);
        if (testId === "pearson" || testId === "spearman") {
          const result = testId === "pearson" ? correlation(x, y) : correlation(rank(x), rank(y));
          cards = [[testId === "pearson" ? "Pearson r" : "Spearman ρ", fmt(result.r)], ["t 統計量", fmt(result.t)], ["自由度", result.df], ["雙尾 p 值", fmtP(result.p)]];
          details = `成對有效樣本數：${pairs.length}。`;
        } else {
          const n = pairs.length;
          if (n < 3) throw new Error("Kendall τ-b 至少需要 3 對完整觀測值。");
          let concordant = 0, discordant = 0, tiesX = 0, tiesY = 0;
          for (let i = 0; i < n; i++) for (let jIndex = i + 1; jIndex < n; jIndex++) {
            const dx = x[i] - x[jIndex], dy = y[i] - y[jIndex];
            if (dx === 0) tiesX++;
            if (dy === 0) tiesY++;
            if (dx * dy > 0) concordant++;
            else if (dx * dy < 0) discordant++;
          }
          const denominator = Math.sqrt((n * (n - 1) / 2 - tiesX) * (n * (n - 1) / 2 - tiesY));
          if (!denominator) throw new Error("資料沒有足夠的非 tied 配對，無法計算 Kendall τ-b。");
          const s = concordant - discordant, tau = s / denominator;
          const tieGroups = (values) => [...new Set(values)].map((item) => values.filter((current) => current === item).length).filter((count) => count > 1);
          const tx = tieGroups(x), ty = tieGroups(y);
          const t1 = tx.reduce((sum, count) => sum + count * (count - 1) * (2 * count + 5), 0);
          const t2 = ty.reduce((sum, count) => sum + count * (count - 1) * (2 * count + 5), 0);
          const t3x = tx.reduce((sum, count) => sum + count * (count - 1), 0);
          const t3y = ty.reduce((sum, count) => sum + count * (count - 1), 0);
          const t4x = tx.reduce((sum, count) => sum + count * (count - 1) * (count - 2), 0);
          const t4y = ty.reduce((sum, count) => sum + count * (count - 1) * (count - 2), 0);
          const varianceS = (n * (n - 1) * (2 * n + 5) - t1 - t2) / 18
            + t3x * t3y / (2 * n * (n - 1))
            + t4x * t4y / (9 * n * (n - 1) * (n - 2));
          if (!(varianceS > 0)) throw new Error("無法估計 Kendall 檢定變異數。");
          const z = s / Math.sqrt(varianceS);
          cards = [["Kendall τ-b", fmt(tau)], ["z 統計量", fmt(z)], ["雙尾 p 值（常態近似）", fmtP(pNormal(z))], ["成對樣本數", n]];
          details = `成對有效樣本數：${n}；使用 ties 校正。`;
        }
      }
      $(outputId).innerHTML = metricCards(cards) + `<p class="muted">${esc(details)}</p>`;
      renderedAnalyses.add(`test:${testId}`);
    } catch (error) { outputError(outputId, error.message); }
  }

  function logChoose(n, k) {
    if (k < 0 || k > n) return -Infinity;
    let result = 0;
    for (let i = 1; i <= Math.min(k, n - k); i++) result += Math.log(n - Math.min(k, n - k) + i) - Math.log(i);
    return result;
  }
  function fisherExact(table) {
    const [[a, b], [c, d]] = table;
    const row1 = a + b, row2 = c + d, col1 = a + c, n = row1 + row2;
    const lo = Math.max(0, row1 - (n - col1)), hi = Math.min(row1, col1);
    const prob = (x) => Math.exp(logChoose(col1, x) + logChoose(n - col1, row1 - x) - logChoose(n, row1));
    const observed = prob(a);
    let p = 0;
    for (let x = lo; x <= hi; x++) if (prob(x) <= observed + 1e-12) p += prob(x);
    return { odds: b * c === 0 ? (a * d === 0 ? NaN : Infinity) : a * d / (b * c), p: Math.min(1, p), n: row1 + row2 };
  }
  function renderChi() {
    const rowCol = $("chi-row").value, colCol = $("chi-col").value;
    try {
      if (!rowCol || !colCol || rowCol === colCol) throw new Error("請選擇兩個不同的類別欄位。");
      const rowLevels = levels(rowCol), colLevels = levels(colCol);
      const table = rowLevels.map((r) => colLevels.map((c) => state.rows.filter((row) => String(row[rowCol]) === String(r) && String(row[colCol]) === String(c)).length));
      const rowTotals = table.map((r) => r.reduce((a, b) => a + b, 0));
      const colTotals = colLevels.map((_, j) => table.reduce((s, r) => s + r[j], 0));
      const n = rowTotals.reduce((a, b) => a + b, 0);
      if (!n || rowLevels.length < 2 || colLevels.length < 2) throw new Error("列聯表需要兩個以上有效類別。");
      if ($("chi-method").value === "fisher") {
        if (table.length !== 2 || table[0].length !== 2) throw new Error("Fisher 精確檢定僅適用 2×2 列聯表。");
        const result = fisherExact(table);
        $("chi-output").innerHTML = metricCards([["勝算比", fmt(result.odds)], ["雙尾 exact p 值", fmt(result.p)], ["有效樣本數", n]]) + tableHtml(["", ...colLevels], rowLevels.map((level, i) => [level, ...table[i]]));
      } else {
        const expected = table.map((r, i) => r.map((_, k) => rowTotals[i] * colTotals[k] / n));
        const chi = table.reduce((sum, row, i) => sum + row.reduce((s, value, k) => s + (value - expected[i][k]) ** 2 / expected[i][k], 0), 0);
        const df = (rowLevels.length - 1) * (colLevels.length - 1);
        const small = expected.flat().filter((value) => value < 5).length;
        $("chi-output").innerHTML = metricCards([["Pearson χ²", fmt(chi)], ["自由度", df], ["p 值", fmt(pChi(chi, df))], ["有效樣本數", n]]) +
          (small ? `<p class="muted">注意：${small} 個儲格預期次數小於 5；請依研究設計考慮精確方法或合併類別。</p>` : "") +
          `<h3>觀察次數</h3>${tableHtml(["", ...colLevels], rowLevels.map((level, i) => [level, ...table[i]]))}<h3>預期次數</h3>${tableHtml(["", ...colLevels], rowLevels.map((level, i) => [level, ...expected[i].map((value) => fmt(value))]))}`;
      }
      renderedAnalyses.add("chi");
    } catch (error) { outputError("chi-output", error.message); }
  }

  function eventIs(row, column, value) { return String(row[column]) === String(value); }
  function survivalRows(timeCol, eventCol, eventValue, groupCol = "") {
    return state.rows.map((row) => ({ time: num(row[timeCol]), event: eventIs(row, eventCol, eventValue), group: groupCol ? String(row[groupCol]) : "整體", row }))
      .filter((item) => item.time !== null && item.time >= 0 && item.row[eventCol] !== null && item.row[eventCol] !== "");
  }
  function kmCurve(items) {
    const events = [...new Set(items.filter((item) => item.event).map((item) => item.time))].sort((a, b) => a - b);
    let survival = 1, greenwood = 0;
    const curve = [{ x: 0, y: 1, low: 1, high: 1, atRisk: items.length, events: 0 }];
    events.forEach((time) => {
      const atRisk = items.filter((item) => item.time >= time).length;
      const deaths = items.filter((item) => item.time === time && item.event).length;
      survival *= 1 - deaths / atRisk;
      if (atRisk > deaths) greenwood += deaths / (atRisk * (atRisk - deaths));
      let low = survival, high = survival;
      if (survival > 0 && survival < 1) {
        const logLog = Math.log(-Math.log(survival));
        const seLogLog = Math.sqrt(greenwood) / Math.abs(Math.log(survival));
        low = Math.exp(-Math.exp(logLog + 1.96 * seLogLog));
        high = Math.exp(-Math.exp(logLog - 1.96 * seLogLog));
      }
      curve.push({ x: time, y: survival, low, high, atRisk, events: deaths });
    });
    const medianTime = curve.find((point) => point.y <= .5)?.x ?? null;
    return { curve, median: medianTime };
  }
  function logRank(groups) {
    const times = [...new Set(groups.flatMap((items) => items.filter((item) => item.event).map((item) => item.time)))].sort((a, b) => a - b);
    const k = groups.length, score = new Array(k).fill(0), covariance = Array.from({ length: k }, () => new Array(k).fill(0));
    times.forEach((time) => {
      const risk = groups.map((items) => items.filter((item) => item.time >= time).length);
      const deaths = groups.map((items) => items.filter((item) => item.time === time && item.event).length);
      const n = risk.reduce((a, b) => a + b, 0), d = deaths.reduce((a, b) => a + b, 0);
      if (n <= 1 || d === 0) return;
      for (let i = 0; i < k; i++) {
        score[i] += deaths[i] - d * risk[i] / n;
        for (let q = 0; q < k; q++) {
          const factor = d * (n - d) / (n * n * (n - 1));
          covariance[i][q] += factor * (i === q ? risk[i] * (n - risk[i]) : -risk[i] * risk[q]);
        }
      }
    });
    const dim = k - 1, reduced = covariance.slice(0, dim).map((row) => row.slice(0, dim));
    const inv = inverse(reduced);
    if (!inv) throw new Error("Log-rank 共變異矩陣無法反矩陣。");
    let chi = 0;
    for (let i = 0; i < dim; i++) for (let q = 0; q < dim; q++) chi += score[i] * inv[i][q] * score[q];
    return { chi, df: dim, p: pChi(Math.max(0, chi), dim) };
  }
  function fitWeibull(items) {
    const times = items.map((item) => item.time).filter((value) => value > 0);
    if (times.length < 2) throw new Error("Weibull 模型需要至少兩筆正追蹤時間。");
    const observed = items.filter((item) => item.time > 0);
    const logLikelihood = (u, v) => {
      const shape = Math.exp(u), scale = Math.exp(v);
      if (shape > 100 || shape < .05 || scale <= 0) return -Infinity;
      return observed.reduce((sum, item) => {
        const logt = Math.log(item.time);
        const hazard = Math.exp(Math.min(700, shape * (logt - v)));
        return sum + (item.event ? Math.log(shape) - shape * v + (shape - 1) * logt : 0) - hazard;
      }, 0);
    };
    let point = [0, Math.log(median(times))], step = .35;
    for (let iteration = 0; iteration < 120; iteration++) {
      let improved = false;
      const baseline = logLikelihood(...point);
      for (const [du, dv] of [[step, 0], [-step, 0], [0, step], [0, -step], [step, step], [step, -step], [-step, step], [-step, -step]]) {
        const candidate = [point[0] + du, point[1] + dv];
        if (logLikelihood(...candidate) > baseline) { point = candidate; improved = true; break; }
      }
      if (!improved) step *= .65;
      if (step < 1e-5) break;
    }
    return { shape: Math.exp(point[0]), scale: Math.exp(point[1]), logLik: logLikelihood(...point) };
  }
  function renderSurvival() {
    const timeCol = $("surv-time").value, eventCol = $("surv-event").value;
    try {
      if (!timeCol || !eventCol) throw new Error("請選擇追蹤時間與事件狀態欄位。");
      const eventValue = $("surv-event-value").value, groupCol = $("surv-group").value;
      const rows = survivalRows(timeCol, eventCol, eventValue, groupCol);
      if (!rows.length) throw new Error("找不到有效的追蹤時間與事件狀態資料。");
      const grouped = new Map();
      rows.forEach((item) => { if (!grouped.has(item.group)) grouped.set(item.group, []); grouped.get(item.group).push(item); });
      if (grouped.size > 10) throw new Error("分層類別超過 10 組，請先合併類別。");
      const method = $("surv-method").value;
      if (method === "weibull" && !rows.some((item) => item.event)) throw new Error("Weibull 模型至少需要一筆事件觀測。");
      const showCi = $("surv-ci").checked;
      const colorList = selectedPalette("survival");
      const traces = [], resultRows = [];
      [...grouped.entries()].forEach(([name, items], index) => {
        const color = colorList[index % colorList.length];
        if (method === "km") {
          const result = kmCurve(items);
          if (showCi) {
            traces.push({ x: result.curve.map((p) => p.x), y: result.curve.map((p) => p.high), mode: "lines", line: { width: 0 }, hoverinfo: "skip", showlegend: false });
            traces.push({ x: result.curve.map((p) => p.x), y: result.curve.map((p) => p.low), mode: "lines", line: { width: 0 }, fill: "tonexty", fillcolor: `${color}22`, hoverinfo: "skip", showlegend: false });
          }
          traces.push({ x: result.curve.map((p) => p.x), y: result.curve.map((p) => p.y), mode: "lines+markers", line: { shape: "hv", color }, marker: { size: 5 }, name, hovertemplate: "時間=%{x}<br>存活率=%{y:.3f}<extra></extra>" });
          resultRows.push([name, items.length, items.filter((item) => item.event).length, items.length - items.filter((item) => item.event).length, result.median === null ? "未達" : fmt(result.median)]);
        } else {
          const fit = fitWeibull(items);
          const maxTime = Math.max(...items.map((item) => item.time));
          const xs = Array.from({ length: 60 }, (_, i) => maxTime * i / 59);
          traces.push({ x: xs, y: xs.map((t) => Math.exp(-((Math.max(t, 1e-9) / fit.scale) ** fit.shape))), mode: "lines", line: { color }, name });
          resultRows.push([name, items.length, items.filter((item) => item.event).length, items.length - items.filter((item) => item.event).length, fmt(fit.scale * Math.pow(Math.log(2), 1 / fit.shape)), fmt(fit.shape), fmt(fit.scale), fmt(-2 * fit.logLik + 4)]);
        }
      });
      $("surv-output").innerHTML = metricCards([["納入樣本", rows.length], ["事件數", rows.filter((item) => item.event).length], ["設限數", rows.filter((item) => !item.event).length]]) +
        tableHtml(method === "km" ? ["組別", "n", "事件", "設限", "中位存活時間"] : ["組別", "n", "事件", "設限", "中位時間", "Weibull shape", "Weibull scale", "AIC"], resultRows) +
        (method === "weibull" ? `<p class="muted">Weibull 參數以含設限觀測的最大概似法估計；此圖不提供參數信賴帶。</p>` : "");
      if (grouped.size > 1) {
        const lr = logRank([...grouped.values()]);
        $("surv-output").insertAdjacentHTML("beforeend", `<h3>組間 Log-rank 檢定</h3>${metricCards([["χ²", fmt(lr.chi)], ["df", lr.df], ["p 值", fmt(lr.p)]])}`);
      }
      const text = chartText(`Overall survival：${method === "km" ? "Kaplan–Meier" : "Weibull"}`, `追蹤時間（${timeCol}）`, "存活機率", "survival");
      const layout = plotLayout(text.title, text.x, text.y, { yaxis: { range: [0, 1.02] } }, "survival");
      applyAxisControls(layout, traces.flatMap((trace) => trace.x || []), traces.flatMap((trace) => trace.y || []), "survival");
      Plotly.newPlot("surv-plot", traces, layout, { responsive: true, displaylogo: false });
      renderedCharts.add("survival");
      renderedAnalyses.add("survival");
    } catch (error) { clearPlot("surv-plot", "survival"); outputError("surv-output", error.message); }
  }

  function solve(matrix, vector) {
    const n = vector.length;
    const a = matrix.map((row, i) => [...row, vector[i]]);
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
      if (Math.abs(a[pivot][col]) < 1e-12) return null;
      [a[col], a[pivot]] = [a[pivot], a[col]];
      const divisor = a[col][col];
      for (let k = col; k <= n; k++) a[col][k] /= divisor;
      for (let row = 0; row < n; row++) if (row !== col) {
        const factor = a[row][col];
        for (let k = col; k <= n; k++) a[row][k] -= factor * a[col][k];
      }
    }
    return a.map((row) => row[n]);
  }
  function inverse(matrix) {
    const n = matrix.length, result = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let column = 0; column < n; column++) {
      const unit = new Array(n).fill(0); unit[column] = 1;
      const solved = solve(matrix, unit);
      if (!solved) return null;
      solved.forEach((value, row) => { result[row][column] = value; });
    }
    return result;
  }
  function coxDesign(rows, columns, manualReferences = {}) {
    const complete = rows.filter((item) => columns.every((column) => item.row[column] !== null && item.row[column] !== ""));
    const matrix = [], names = [];
    columns.forEach((column) => {
      const numeric = numbers(column, complete.map((item) => item.row));
      const isNum = numeric.length === complete.length && new Set(numeric).size > 5;
      if (isNum) {
        const avg = mean(numeric), sd = Math.sqrt(variance(numeric));
        if (sd > 0) {
          names.push(`${column}（每 SD）`);
          complete.forEach((item, i) => { if (!matrix[i]) matrix[i] = []; matrix[i].push((numeric[i] - avg) / sd); });
        }
      } else {
        let vals = levels(column, complete.map((item) => item.row));
        if (manualReferences[column]) {
          vals = [manualReferences[column], ...vals.filter((value) => String(value) !== String(manualReferences[column]))];
        } else if (state.generatedScaleGroups.has(column)) {
          const lowLevel = vals.find((value) => /^≤ /.test(String(value)));
          const remaining = vals
            .filter((value) => value !== lowLevel)
            .sort((a, b) => String(a).localeCompare(String(b), "zh-Hant", { numeric: true }));
          vals = lowLevel ? [lowLevel, ...remaining] : vals;
        }
        vals.slice(1).forEach((level) => {
          names.push(`${column}=${level}`);
          complete.forEach((item, i) => { if (!matrix[i]) matrix[i] = []; matrix[i].push(String(item.row[column]) === String(level) ? 1 : 0); });
        });
      }
    });
    return { complete, matrix, names };
  }
  function coxFit(items, X, penalizer) {
    const p = X[0]?.length ?? 0;
    if (!p) throw new Error("請至少選擇一個有變異的共變數。");
    const times = [...new Set(items.filter((item) => item.event).map((item) => item.time))].sort((a, b) => a - b);
    const beta = new Array(p).fill(0);
    let information;
    const evaluate = (b, withInfo) => {
      const gradient = new Array(p).fill(0), info = Array.from({ length: p }, () => new Array(p).fill(0));
      let loglik = 0;
      times.forEach((time) => {
        const eventIndices = items.map((item, i) => item.event && item.time === time ? i : -1).filter((i) => i >= 0);
        const riskIndices = items.map((item, i) => item.time >= time ? i : -1).filter((i) => i >= 0);
        if (!eventIndices.length || !riskIndices.length) return;
        const scores = riskIndices.map((i) => X[i].reduce((s, x, k) => s + x * b[k], 0));
        const maxScore = Math.max(...scores), weights = scores.map((score) => Math.exp(score - maxScore));
        const totalW = weights.reduce((s, w) => s + w, 0);
        const avg = new Array(p).fill(0);
        riskIndices.forEach((index, i) => X[index].forEach((value, k) => { avg[k] += weights[i] * value / totalW; }));
        const deaths = eventIndices.length;
        eventIndices.forEach((index) => { X[index].forEach((value, k) => { gradient[k] += value; }); });
        for (let k = 0; k < p; k++) {
          gradient[k] -= deaths * avg[k];
          for (let q = 0; q < p; q++) {
            let second = 0;
            riskIndices.forEach((index, i) => { second += weights[i] * X[index][k] * X[index][q] / totalW; });
            info[k][q] += deaths * (second - avg[k] * avg[q]);
          }
        }
        loglik += eventIndices.reduce((s, index) => s + X[index].reduce((a, x, k) => a + x * b[k], 0), 0) - deaths * (maxScore + Math.log(totalW));
      });
      for (let k = 0; k < p; k++) {
        gradient[k] -= penalizer * b[k];
        info[k][k] += penalizer;
        loglik -= .5 * penalizer * b[k] ** 2;
      }
      return { gradient, info, loglik };
    };
    for (let iteration = 0; iteration < 80; iteration++) {
      const result = evaluate(beta, true);
      const step = solve(result.info, result.gradient);
      if (!step || step.some((value) => !Number.isFinite(value))) throw new Error("Cox 模型無法收斂；請檢查共線性、資料稀疏或增加 penalizer。");
      let scale = 1;
      const oldLik = result.loglik;
      let candidate = beta.map((value, i) => value + step[i] * scale);
      while (scale > 1 / 64 && evaluate(candidate, false).loglik < oldLik) {
        scale /= 2;
        candidate = beta.map((value, i) => value + step[i] * scale);
      }
      const change = Math.max(...candidate.map((value, i) => Math.abs(value - beta[i])));
      candidate.forEach((value, i) => { beta[i] = value; });
      if (change < 1e-7) break;
      if (iteration === 79) throw new Error("Cox 模型在迭代次數上限內未收斂。");
    }
    information = evaluate(beta, true).info;
    const cov = inverse(information);
    if (!cov) throw new Error("Cox 共變異矩陣無法反矩陣。");
    return { beta, cov, logLik: evaluate(beta, false).loglik };
  }
  function coxNullLogLik(items) {
    const times = [...new Set(items.filter((item) => item.event).map((item) => item.time))];
    return times.reduce((sum, time) => {
      const events = items.filter((item) => item.event && item.time === time).length;
      const atRisk = items.filter((item) => item.time >= time).length;
      return sum - events * Math.log(atRisk);
    }, 0);
  }
  function phDiagnostics(items, X, names, beta) {
    const eventRows = items.map((item, index) => ({ item, index }))
      .filter(({ item }) => item.event)
      .sort((a, b) => a.item.time - b.item.time);
    if (eventRows.length < 4) return [];
    const timeRanks = rank(eventRows.map(({ item }) => item.time));
    return names.map((name, column) => {
      const residuals = eventRows.map(({ item, index }) => {
        const risk = items.map((candidate, i) => candidate.time >= item.time ? i : -1).filter((i) => i >= 0);
        const scores = risk.map((i) => X[i].reduce((sum, value, k) => sum + value * beta[k], 0));
        const maxScore = Math.max(...scores);
        const weights = scores.map((score) => Math.exp(score - maxScore));
        const denominator = weights.reduce((sum, value) => sum + value, 0);
        const expected = risk.reduce((sum, i, position) => sum + weights[position] * X[i][column] / denominator, 0);
        return X[index][column] - expected;
      });
      let corr;
      try { corr = correlation(residuals, timeRanks).r; } catch { corr = 0; }
      const test = Math.max(0, (eventRows.length - 1) * corr * corr);
      return [name, fmt(test), fmt(pChi(test, 1))];
    });
  }
  function renderCox() {
    const timeCol = $("cox-time").value, eventCol = $("cox-event").value, eventValue = $("cox-event-value").value;
    try {
      const chosen = chosenMultiple("cox-covariates");
      if (!chosen.length) throw new Error("請至少選擇一個 Cox 解釋變數。");
      const manualReferences = {};
      const referenceColumn = $("cox-reference-column").value;
      const referenceLevel = $("cox-reference-level").value;
      if (referenceColumn && referenceLevel) manualReferences[referenceColumn] = referenceLevel;
      const survival = survivalRows(timeCol, eventCol, eventValue);
      const design = coxDesign(survival, chosen, manualReferences);
      const items = design.complete;
      if (items.length < design.names.length + 3 || items.filter((item) => item.event).length < 2) throw new Error("完整案例或事件數不足，無法估計 Cox 模型。");
      const penalizer = Math.max(0, Number($("cox-penalizer").value) || 0);
      const fit = coxFit(items, design.matrix, penalizer);
      let lrFit = fit, lrNote = "";
      if (penalizer > 0) {
        try {
          lrFit = coxFit(items, design.matrix, 0);
          lrNote = "整體 LR 檢定以額外估計的未懲罰 Cox 模型計算；係數表仍依所選 L2 penalizer。";
        } catch {
          lrFit = null;
          lrNote = "未懲罰 Cox 模型無法收斂，因此不提供標準整體 LR 檢定；係數表使用所選 L2 penalizer。";
        }
      }
      const globalLr = lrFit ? Math.max(0, 2 * (lrFit.logLik - coxNullLogLik(items))) : NaN;
      const globalP = lrFit ? pChi(globalLr, design.names.length) : NaN;
      const rows = design.names.map((name, i) => {
        const se = Math.sqrt(fit.cov[i][i]), z = fit.beta[i] / se;
        return [name, fmt(fit.beta[i]), fmt(se), fmt(z), fmt(pNormal(z)), fmt(Math.exp(fit.beta[i])), fmt(Math.exp(fit.beta[i] - 1.96 * se)), fmt(Math.exp(fit.beta[i] + 1.96 * se))];
      });
      let concordant = 0, comparable = 0;
      const riskScores = design.matrix.map((x) => x.reduce((sum, value, i) => sum + value * fit.beta[i], 0));
      for (let i = 0; i < items.length; i++) for (let k = 0; k < items.length; k++) {
        if (items[i].event && items[i].time < items[k].time) {
          comparable++;
          if (riskScores[i] > riskScores[k]) concordant++;
          else if (riskScores[i] === riskScores[k]) concordant += .5;
        }
      }
      $("cox-output").innerHTML = metricCards([["完整案例 N", items.length], ["事件數", items.filter((item) => item.event).length], ["Concordance index", fmt(comparable ? concordant / comparable : NaN)], [penalizer ? "懲罰後 log-likelihood" : "部分 log-likelihood", fmt(fit.logLik)]]) +
        metricCards([["整體 LR χ²", fmt(globalLr)], ["整體 LR df", design.names.length], ["整體 LR p 值", fmt(globalP)], ["模型參數數", design.names.length]]) +
        tableHtml(["變數", "β", "SE", "z", "p 值", "Hazard Ratio", "HR 95% CI 下限", "HR 95% CI 上限"], rows) +
        `<p class="muted">${referenceColumn && referenceLevel ? `手動參考組：${esc(referenceColumn)}＝${esc(referenceLevel)}。` : ""}類別變數採 reference coding；數值變數以每 1 SD 表示。模型使用 Breslow ties 與指定 L2 penalizer。${esc(lrNote)}</p>`;
      const phRows = phDiagnostics(items, design.matrix, design.names, fit.beta);
      if (phRows.length) $("cox-output").insertAdjacentHTML("beforeend", `<h3>比例風險假設近似診斷（Schoenfeld 殘差與 rank 時間）</h3>${tableHtml(["變數", "χ² 統計量", "p 值"], phRows)}<p class="muted">此瀏覽器端診斷為殘差與時間秩的近似相關檢定，應搭配研究設計審慎解讀。</p>`);
      const hr = fit.beta.map((value) => Math.exp(value));
      const color = selectedPalette("cox")[0];
      const text = chartText("Cox 模型 Hazard Ratio 與 95% CI", "Hazard Ratio", "解釋變數", "cox");
      const traces = [{ x: hr, y: design.names, mode: "markers", type: "scatter", error_x: { type: "data", symmetric: false, array: rows.map((row) => Number(row[7]) - Number(row[5])), arrayminus: rows.map((row) => Number(row[5]) - Number(row[6])), color }, marker: { color, size: 9 }, orientation: "h", name: "HR" }];
      const layout = plotLayout(text.title, text.x, text.y, { xaxis: { type: "log" }, shapes: [{ type: "line", x0: 1, x1: 1, y0: 0, y1: 1, yref: "paper", line: { dash: "dash", color: "#777" } }] }, "cox");
      applyAxisControls(layout, hr, [], "cox", { logX: true, categoricalY: true });
      Plotly.newPlot("cox-plot", traces, layout, { responsive: true, displaylogo: false });
      renderedCharts.add("cox");
      renderedAnalyses.add("cox");
    } catch (error) { clearPlot("cox-plot", "cox"); outputError("cox-output", error.message); }
  }

  function readPlotSettings() {
    return {
      title: $("plot-title").value,
      xLabel: $("plot-x-label").value,
      yLabel: $("plot-y-label").value,
      font: $("plot-font").value,
      fontSize: $("plot-font-size").value,
      palette: $("plot-palette").value,
      xMin: $("plot-x-min").value,
      xMax: $("plot-x-max").value,
      xStep: $("plot-x-step").value,
      yMin: $("plot-y-min").value,
      yMax: $("plot-y-max").value,
      yStep: $("plot-y-step").value
    };
  }
  function savePlotSettings(target) { plotSettingsByTarget[target] = readPlotSettings(); }
  function loadPlotSettings(target) {
    const settings = plotSettingsByTarget[target];
    $("plot-title").value = settings.title;
    $("plot-x-label").value = settings.xLabel;
    $("plot-y-label").value = settings.yLabel;
    $("plot-font").value = settings.font;
    $("plot-font-size").value = settings.fontSize;
    $("plot-palette").value = settings.palette;
    $("plot-x-min").value = settings.xMin;
    $("plot-x-max").value = settings.xMax;
    $("plot-x-step").value = settings.xStep;
    $("plot-y-min").value = settings.yMin;
    $("plot-y-max").value = settings.yMax;
    $("plot-y-step").value = settings.yStep;
  }
  function getPlotSettings(target) {
    if (activeSettingTarget === target) savePlotSettings(target);
    return plotSettingsByTarget[target];
  }
  function plotLayout(title, xTitle, yTitle, extra = {}, target = "research") {
    const settings = getPlotSettings(target);
    const font = settings.font || "Arial";
    const size = Number(settings.fontSize) || 14;
    const layout = {
      title: { text: title, font: { family: font, size: size + 2, color: "#26382e" } },
      font: { family: font, size, color: "#4b5c51" },
      paper_bgcolor: "#fff", plot_bgcolor: "#fff",
      margin: { l: 70, r: 25, t: 60, b: 65 },
      xaxis: { title: xTitle, showline: true, linecolor: "#89978e", gridcolor: "#edf0eb", zeroline: false },
      yaxis: { title: yTitle, showline: true, linecolor: "#89978e", gridcolor: "#edf0eb", zeroline: false },
      legend: { orientation: "h", y: -0.22 }
    };
    Object.entries(extra).forEach(([key, value]) => {
      if (key === "xaxis" || key === "yaxis") layout[key] = { ...layout[key], ...value };
      else if (key === "shapes") layout.shapes = value;
      else layout[key] = value;
    });
    return layout;
  }
  function chartText(title, xLabel, yLabel, target) {
    const settings = getPlotSettings(target);
    return {
      title: settings.title.trim() || title,
      x: settings.xLabel.trim() || xLabel,
      y: settings.yLabel.trim() || yLabel
    };
  }
  function selectedPalette(target) {
    return palettes[getPlotSettings(target).palette] || palettes.Set2;
  }
  function axisFromInputs(axis, dataValues = [], target) {
    const settings = getPlotSettings(target);
    const values = {};
    for (const suffix of ["min", "max", "step"]) {
      const raw = settings[`${axis}${suffix[0].toUpperCase()}${suffix.slice(1)}`];
      if (raw !== "") values[suffix] = Number(raw);
    }
    if (values.step !== undefined && values.step <= 0) throw new Error(`${axis.toUpperCase()} 軸刻度間距需大於 0。`);
    const validData = dataValues.filter(Number.isFinite);
    const dataMin = validData.reduce((minimum, value) => Math.min(minimum, value), Infinity);
    const dataMax = validData.reduce((maximum, value) => Math.max(maximum, value), -Infinity);
    const range = values.min !== undefined || values.max !== undefined
      ? [values.min ?? dataMin, values.max ?? dataMax]
      : undefined;
    if (range && (!range.every(Number.isFinite) || range[0] >= range[1])) throw new Error(`${axis.toUpperCase()} 軸範圍無效；請輸入比資料範圍更完整的最小值與最大值。`);
    return { ...(range ? { range } : {}), ...(values.step !== undefined ? { dtick: values.step } : {}) };
  }
  function applyAxisControls(layout, xValues, yValues, target, { logX = false, categoricalX = false, categoricalY = false } = {}) {
    if (!categoricalX) {
      const xAxis = axisFromInputs("x", xValues, target);
      if (logX && xAxis.range) {
        if (xAxis.range.some((value) => value <= 0)) throw new Error("對數 X 軸範圍必須大於 0。");
        xAxis.range = xAxis.range.map((value) => Math.log10(value));
      }
      layout.xaxis = { ...layout.xaxis, ...xAxis };
    }
    if (!categoricalY) layout.yaxis = { ...layout.yaxis, ...axisFromInputs("y", yValues, target) };
    return layout;
  }
  function renderPlot() {
    try {
      const type = $("plot-type").value, xCol = $("plot-x").value, yCol = $("plot-y").value;
      if (!xCol || !yCol) throw new Error("請選擇 X 與 Y 欄位。");
      const colorList = selectedPalette("research");
      const categories = levels(xCol), traces = [];
      if (type === "scatter") {
        const points = state.rows.map((row) => ({ x: num(row[xCol]), y: num(row[yCol]) })).filter((p) => p.x !== null && p.y !== null);
        traces.push({ x: points.map((p) => p.x), y: points.map((p) => p.y), mode: "markers", type: "scatter", marker: { color: colorList[0], size: 8, opacity: .8 }, name: "觀測值" });
      } else if (type === "box") {
        categories.forEach((group, i) => {
          const vals = state.rows.filter((row) => String(row[xCol]) === String(group)).map((row) => num(row[yCol])).filter((v) => v !== null);
          if (vals.length) traces.push({ y: vals, type: "box", name: String(group), boxpoints: "outliers", marker: { color: colorList[i % colorList.length] } });
        });
      } else {
        const rows = categories.map((group) => {
          const vals = state.rows.filter((row) => String(row[xCol]) === String(group)).map((row) => num(row[yCol])).filter((v) => v !== null);
          const avg = mean(vals), sd = Math.sqrt(variance(vals)), ci = vals.length > 1 ? j.studentt.inv(.975, vals.length - 1) * sd / Math.sqrt(vals.length) : 0;
          return { group, avg, ci, n: vals.length };
        }).filter((row) => row.n);
        traces.push({ x: rows.map((r) => String(r.group)), y: rows.map((r) => r.avg), type: "bar", marker: { color: rows.map((_, i) => colorList[i % colorList.length]) }, error_y: { type: "data", array: rows.map((r) => r.ci), visible: true }, name: "平均值 ± 95% CI" });
      }
      const text = chartText("研究結果圖", xCol, yCol, "research");
      const layout = plotLayout(text.title, text.x, text.y);
      const xValues = traces.flatMap((trace) => trace.x || []);
      const yValues = traces.flatMap((trace) => trace.y || []);
      applyAxisControls(layout, xValues, yValues, "research", { categoricalX: type !== "scatter" });
      if (type === "box" || type === "bar") layout.xaxis.type = "category";
      Plotly.newPlot("research-plot", traces, layout, { responsive: true, displaylogo: false, toImageButtonOptions: { format: "png", width: 1800, height: 1200, scale: 2 } });
      renderedCharts.add("research");
      renderedAnalyses.add("research");
      $("plot-output").innerHTML = `<p class="muted">完整觀測值繪圖；長條圖為平均值及 t 分布 95% 信賴區間，n 依類別完整觀測值計算。</p>`;
    } catch (error) { clearPlot("research-plot", "research"); outputError("plot-output", error.message); }
  }
  function rocPoints(labels, scores) {
    const pairs = labels.map((label, index) => ({ label, score: scores[index] })).sort((a, b) => b.score - a.score);
    const positives = labels.filter(Boolean).length, negatives = labels.length - positives;
    let tp = 0, fp = 0;
    const points = [{ fpr: 0, tpr: 0, threshold: Infinity }];
    for (let i = 0; i < pairs.length;) {
      const threshold = pairs[i].score;
      while (i < pairs.length && pairs[i].score === threshold) {
        if (pairs[i].label) tp++; else fp++;
        i++;
      }
      points.push({ fpr: fp / negatives, tpr: tp / positives, threshold });
    }
    let area = 0;
    for (let i = 1; i < points.length; i++) area += (points[i].fpr - points[i - 1].fpr) * (points[i].tpr + points[i - 1].tpr) / 2;
    return { points, auc: area };
  }
  function renderRoc() {
    try {
      const target = $("roc-target").value, scoreColumn = $("roc-score").value, positive = $("roc-positive").value;
      const valid = state.rows.map((row) => ({ outcome: row[target], label: String(row[target]) === String(positive), score: num(row[scoreColumn]) }))
        .filter((item) => item.outcome !== null && item.outcome !== "" && item.score !== null);
      const positives = valid.filter((item) => item.label), negatives = valid.filter((item) => !item.label);
      if (positives.length < 2 || negatives.length < 2) throw new Error("ROC 需要至少 2 筆陽性與 2 筆陰性觀測。");
      const low = $("roc-direction").value === "low";
      const labels = valid.map((item) => item.label), scores = valid.map((item) => low ? -item.score : item.score);
      const result = rocPoints(labels, scores);
      const best = result.points.slice(1).reduce((winner, point) => point.tpr - point.fpr > winner.tpr - winner.fpr ? point : winner, result.points[1]);
      const B = Math.max(200, Math.min(3000, Number($("roc-bootstrap").value) || 1000));
      let seed = 2026;
      const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const aucs = [];
      for (let b = 0; b < B; b++) {
        const sample = [...positives.map(() => positives[Math.floor(random() * positives.length)]), ...negatives.map(() => negatives[Math.floor(random() * negatives.length)])];
        aucs.push(rocPoints(sample.map((p) => p.label), sample.map((p) => low ? -p.score : p.score)).auc);
      }
      const sorted = aucs.sort((a, b) => a - b);
      const ciLo = quantile(sorted, .025), ciHi = quantile(sorted, .975);
      const threshold = low ? -best.threshold : best.threshold;
      $("roc-output").innerHTML = metricCards([["AUC", fmt(result.auc)], ["AUC 95% 分層 bootstrap CI", `[${fmt(ciLo)}, ${fmt(ciHi)}]`], ["樣本數（陽性／陰性）", `${valid.length}（${positives.length}／${negatives.length}）`], ["Youden 閾值", fmt(threshold)]]) +
        `<p class="muted">Youden sensitivity=${fmt(best.tpr)}；specificity=${fmt(1 - best.fpr)}。此 bootstrap CI 未校正 optimism。</p>`;
      const color = selectedPalette("roc")[0];
      const text = chartText("ROC 曲線", "1 − 特異度（False Positive Rate）", "敏感度（True Positive Rate）", "roc");
      const layout = plotLayout(text.title, text.x, text.y, { xaxis: { range: [0, 1] }, yaxis: { range: [0, 1] } }, "roc");
      applyAxisControls(layout, result.points.map((point) => point.fpr), result.points.map((point) => point.tpr), "roc");
      Plotly.newPlot("roc-plot", [
        { x: result.points.map((p) => p.fpr), y: result.points.map((p) => p.tpr), mode: "lines", type: "scatter", name: `ROC (AUC=${result.auc.toFixed(3)})`, line: { color, width: 3 } },
        { x: [0, 1], y: [0, 1], mode: "lines", type: "scatter", name: "隨機分類", line: { color: "#999", dash: "dash" } }
      ], layout, { responsive: true, displaylogo: false });
      renderedCharts.add("roc");
      renderedAnalyses.add("roc");
    } catch (error) { clearPlot("roc-plot", "roc"); outputError("roc-output", error.message); }
  }
  function downloadPlot(id, format) {
    if (!window.Plotly || !$(id).data) return;
    Plotly.toImage($(id), { format, width: 1800, height: 1200, scale: format === "png" ? 2 : 1 })
      .then((url) => {
        const link = document.createElement("a");
        link.href = url;
        link.download = `${id}.${format}`;
        document.body.append(link);
        link.click();
        link.remove();
        setStatus(`已準備下載 ${id}.${format}。`);
      })
      .catch((error) => setStatus(`無法匯出圖表：${error.message}`, true));
  }
  function setTab(tab) {
    document.querySelectorAll(".tab").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".panel").forEach((panel) => panel.classList.toggle("active", panel.id === `panel-${tab}`));
  }
  function refreshRenderedAnalyses() {
    if (renderedAnalyses.has("descriptive")) renderDescriptive();
    testMethods.forEach(({ id }) => { if (renderedAnalyses.has(`test:${id}`)) renderTest(id); });
    if (renderedAnalyses.has("chi")) renderChi();
    if (renderedAnalyses.has("survival")) renderSurvival();
    if (renderedAnalyses.has("cox")) renderCox();
    if (renderedAnalyses.has("research")) renderPlot();
    if (renderedAnalyses.has("roc")) renderRoc();
  }
  function bindEvents() {
    document.querySelectorAll(".tab").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
    $("file-input").addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try { setDataset(await importFile(file), file.name); }
      catch (error) { setStatus(error.message, true); }
      finally { event.target.value = ""; }
    });
    $("scale-group-method").addEventListener("change", () => {
      updateScaleGroupMethod();
      updateAutomaticScaleCutpoint();
    });
    $("scale-source").addEventListener("change", updateAutomaticScaleCutpoint);
    $("create-scale-groups").addEventListener("click", createScaleGroups);
    $("missing-columns").addEventListener("change", renderData);
    $("data-prev-page").addEventListener("click", () => { dataPage--; renderData(); });
    $("data-next-page").addEventListener("click", () => { dataPage++; renderData(); });
    $("missing-prev-page").addEventListener("click", () => { missingPage--; renderData(); });
    $("missing-next-page").addEventListener("click", () => { missingPage++; renderData(); });
    $("drop-missing").addEventListener("click", () => {
      const selected = chosenMultiple("missing-columns");
      if (!selected.length) return;
      const before = state.rows.length;
      state.rows = state.rows.filter((row) => !selected.some((column) => isMissing(row[column])));
      dataPage = 1;
      missingPage = 1;
      setStatus(`依選取欄位刪除 ${before - state.rows.length} 筆缺失資料列；分析將使用更新後資料。`);
      refreshAllControls(); renderData(); refreshRenderedAnalyses();
    });
    $("restore-data").addEventListener("click", () => {
      state.rows = state.originalRows.map((row) => ({ ...row }));
      dataPage = 1;
      missingPage = 1;
      setStatus(`已還原「${state.filename}」原始資料，共 ${state.rows.length} 筆。`);
      refreshAllControls(); renderData(); refreshRenderedAnalyses();
    });
    $("desc-numeric").addEventListener("change", renderDescriptive);
    $("desc-group").addEventListener("change", renderDescriptive);
    $("plot-type").addEventListener("change", () => {
      const options = $("plot-type").value === "scatter" ? numericColumns() : categoricalColumns();
      populateSelect("plot-x", options, { preferred: $("plot-type").value === "scatter" ? ["Age", "Biomarker"] : ["Treatment Group"] });
    });
    document.querySelectorAll("[data-test-run]").forEach((button) => {
      button.addEventListener("click", () => renderTest(button.dataset.testRun));
    });
    $("run-chi").addEventListener("click", renderChi);
    ["surv-event", "cox-event", "roc-target"].forEach((id) => $(id).addEventListener("change", () => {
      const target = id === "surv-event" ? "surv-event-value" : id === "cox-event" ? "cox-event-value" : "roc-positive";
      refreshEventValues(id, target);
    }));
    $("run-survival").addEventListener("click", renderSurvival);
    $("surv-method").addEventListener("change", () => { $("surv-ci").disabled = $("surv-method").value !== "km"; });
    $("run-cox").addEventListener("click", renderCox);
    $("cox-covariates").addEventListener("change", refreshCoxReferenceControl);
    $("cox-reference-column").addEventListener("change", refreshCoxReferenceLevels);
    $("draw-plot").addEventListener("click", renderPlot);
    $("run-roc").addEventListener("click", renderRoc);
    document.querySelectorAll("[data-download]").forEach((button) => button.addEventListener("click", () => downloadPlot(button.dataset.download, button.dataset.format)));
    loadPlotSettings(activeSettingTarget);
    $("plot-target").addEventListener("change", () => {
      savePlotSettings(activeSettingTarget);
      activeSettingTarget = $("plot-target").value;
      loadPlotSettings(activeSettingTarget);
    });
    const refreshSelectedChart = () => {
      const target = activeSettingTarget;
      savePlotSettings(target);
      if (!renderedCharts.has(target)) return;
      if (target === "research") renderPlot();
      else if (target === "survival") renderSurvival();
      else if (target === "cox") renderCox();
      else if (target === "roc") renderRoc();
    };
    ["plot-title", "plot-x-label", "plot-y-label", "plot-font", "plot-font-size", "plot-palette",
      "plot-x-min", "plot-x-max", "plot-x-step", "plot-y-min", "plot-y-max", "plot-y-step"]
      .forEach((id) => $(id).addEventListener("change", refreshSelectedChart));
  }

  renderTestBlocks();
  updateScaleGroupMethod();
  bindEvents();
  try {
    if (!j || !window.Plotly || !window.XLSX) throw new Error("必要分析元件無法載入，請確認網路連線並重新整理。");
    populateSelect("missing-columns", state.headers, { multiple: true });
    refreshAllControls();
    renderData();
    renderDescriptive();
    setStatus("尚未匯入資料，請上傳 CSV 或 Excel 檔案開始分析。");
  } catch (error) {
    setStatus(error.message, true);
  }
})();
