const STORAGE_KEY = "otk-dxf-app-v1";
const NAV = [
  ["dashboard", "Проекты"],
  ["template", "Шаблон контроля"],
  ["measurements", "Измерения"],
  ["analytics", "Аналитика"],
  ["reports", "Отчеты"],
  ["history", "История изменений"],
  ["settings", "Настройки"],
];
const TYPE_OPTIONS = ["Линейный", "Диаметр", "Радиус", "Угол", "Ширина", "Высота", "Паз", "Резьба"];
const POINT_FLAG_OPTIONS = [
  { id: "radius", label: "Радиус", short: "R" },
  { id: "hole", label: "Отверстие", short: "Отв." },
];
const DEFAULT_MARKER_SIZE = 34;
const MIN_MARKER_SIZE = 20;
const MAX_MARKER_SIZE = 72;
const DEFAULT_LABEL_SIZE = 12;
const MIN_LABEL_SIZE = 10;
const MAX_LABEL_SIZE = 22;
const DEFAULT_CUSTOM_FLAG_COLOR = "#a855f7";

const app = document.getElementById("app");

let state = createState();
let restoringFocusPointId = null;
let overlayDrag = null;
let lastDragEndedAt = 0;
boot();

function boot() {
  try {
    if (!app) throw new Error('Контейнер "#app" не найден в index.html.');
    state = loadState();
    render();
  } catch (error) {
    console.error(error);
    showFatalError(error);
  }
}

function showFatalError(error) {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error && error.stack ? error.stack : "";
  const target = app || document.body;
  if (!target) return;
  target.innerHTML = `
    <div class="fatal-screen">
      <div class="fatal-card">
        <div class="fatal-kicker">Ошибка запуска</div>
        <h1>Приложение не смогло отрисоваться</h1>
        <p>Белый экран обычно означает падение JavaScript на старте. Я вывожу причину прямо на экран, чтобы ее можно было быстро добить.</p>
        <div class="fatal-message">${escapeHtml(message)}</div>
        ${stack ? `<pre class="fatal-stack">${escapeHtml(stack)}</pre>` : ""}
        <div class="fatal-actions">
          <button class="button button-primary" type="button" onclick="window.location.reload()">Перезагрузить</button>
          <button class="button button-secondary" type="button" onclick="window.localStorage.removeItem('${STORAGE_KEY}'); window.location.reload()">Сбросить локальные данные</button>
        </div>
      </div>
    </div>
  `;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createState();
    const parsed = JSON.parse(raw);
    if (!parsed.projects?.length) return createState();
    return normalizeState(parsed);
  } catch {
    return createState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function createState() {
  const projects = [
    makeProject("Корпус 12А", "korpus_12a.dxf", "10.03.2026", [
      makePoint(1, "Диаметр D1", "Диаметр", 25, 0.02, -0.01, 25.012),
      makePoint(2, "Длина L2", "Линейный", 84.5, 0.05, -0.05, 84.471),
      makePoint(3, "Отверстие H3", "Диаметр", 8.2, 0.015, -0.015, 8.214),
      makePoint(4, "Радиус R4", "Радиус", 3, 0.01, -0.01, 3.019),
    ]),
    makeProject("Втулка B7", "vtulka_b7.dxf", "09.03.2026", [
      makePoint(1, "Наружный диаметр", "Диаметр", 60, 0.03, -0.03, 59.991),
      makePoint(2, "Внутренний диаметр", "Диаметр", 28, 0.02, -0.02, 28.008),
      makePoint(3, "Общая длина", "Линейный", 44.2, 0.04, -0.04, 44.182),
    ]),
    makeProject("Фланец F19", "flanec_f19.dxf", "11.03.2026", [
      makePoint(1, "Ø болтовой окружности", "Диаметр", 72, 0.04, -0.04, 72.018),
      makePoint(2, "Толщина", "Линейный", 12, 0.03, -0.03, 11.989),
      makePoint(3, "Центральное отверстие", "Диаметр", 40, 0.02, -0.02, 40.006),
      makePoint(4, "Симметрия", "Угол", 120, 0.2, -0.2, 119.86),
    ]),
  ];
  return {
    view: "dashboard",
    activeProjectId: projects[0].id,
    activePartId: projects[0].parts[0]?.id || null,
    activePointId: projects[0].points[0]?.id || null,
    openLabelPointId: null,
    measurementDrafts: {},
    settings: {
      operator: "sadasd",
      department: "ОТК",
      shift: "Смена 1",
      station: "Windows-приложение для производственного контроля",
    },
    history: [
      entry("Сформирован отчет", "Экспортирована карточка контроля по фланцу F19.", projects[2].id),
      entry("Сохранены измерения", "Зафиксирована последняя сессия по корпусу 12А.", projects[0].id),
      entry("Обновлен шаблон", "Добавлены допуски по втулке B7.", projects[1].id),
    ],
    projects,
  };
}

function makeProject(name, dxf, last, points) {
  const initialMeasurements = Object.fromEntries(points.map((point) => [point.id, point.measured ?? null]));
  const parts = [makeProjectPart("Деталь 1", points)];
  parts[0].measurements = { ...initialMeasurements };
  return {
    id: uid("project"),
    name,
    dxf,
    last,
    points,
    parts,
    pointPositions: {},
    pointTargets: {},
    sessions: [
      {
        id: uid("session"),
        at: new Date().toISOString(),
        note: "Стартовая сессия",
        points: points.map((point) => ({ ...point })),
      },
    ],
    dxfMeta: {
      version: "AC1032",
      entities: { LINE: 14, CIRCLE: 6, ARC: 2, LWPOLYLINE: 1 },
      total: 23,
      unsupported: {},
      bounds: samplePreviewBounds(name),
      preview: samplePreview(name),
    },
  };
}

function makePoint(id, name, type, nominal, upperTol, lowerTol, measured = null, flags = null, markerSize = DEFAULT_MARKER_SIZE, labelSize = DEFAULT_LABEL_SIZE) {
  return {
    id: uid(`pt${id}`),
    order: id,
    name,
    type,
    nominal,
    upperTol,
    lowerTol,
    measured,
    flags: normalizePointFlags(flags, name, type),
    markerSize: normalizeMarkerSize(markerSize),
    labelSize: normalizeLabelSize(labelSize),
  };
}

function entry(title, description, projectId = "") {
  return { id: uid("hist"), title, description, projectId, at: new Date().toISOString() };
}

function normalizeState(parsed) {
  const projects = parsed.projects.map(normalizeProject);
  const fallbackProject = projects[0];
  const activeProject = projects.find((project) => project.id === parsed.activeProjectId) || fallbackProject;
  const activePartExists = activeProject?.parts?.some((part) => part.id === parsed.activePartId);
  const activePointExists = activeProject?.points?.some((point) => point.id === parsed.activePointId);
  const openLabelExists = activeProject?.points?.some((point) => point.id === parsed.openLabelPointId);
  return {
    view: parsed.view || "dashboard",
    activeProjectId: activeProject?.id || null,
    activePartId: activePartExists ? parsed.activePartId : activeProject?.parts?.[0]?.id || null,
    activePointId: activePointExists ? parsed.activePointId : activeProject?.points?.[0]?.id || null,
    openLabelPointId: openLabelExists ? parsed.openLabelPointId : null,
    measurementDrafts: typeof parsed.measurementDrafts === "object" && parsed.measurementDrafts ? parsed.measurementDrafts : {},
    settings: {
      operator: parsed.settings?.operator || "sadasd",
      department: parsed.settings?.department || "ОТК",
      shift: parsed.settings?.shift || "Смена 1",
      station: parsed.settings?.station || "Windows-приложение для производственного контроля",
    },
    history: Array.isArray(parsed.history) ? parsed.history : [],
    projects,
  };
}

function normalizeProject(project) {
  const name = project.name || "Новый проект";
  const fallbackPreview = shouldUseSamplePreview(project) ? samplePreview(name) : { paths: [] };
  const reparsed = !project.dxfMeta?.preview?.paths?.length && project.dxfSource ? parseDxf(project.dxfSource) : null;
  const preview = reparsed?.preview || project.dxfMeta?.preview || fallbackPreview;
  const bounds = reparsed?.bounds || project.dxfMeta?.bounds || calculateBoundsFromPreview(preview) || (shouldUseSamplePreview(project) ? samplePreviewBounds(name) : null);
  const points = Array.isArray(project.points) ? project.points.map((point, index) => ({
    ...point,
    order: point.order || index + 1,
    upperTol: Number(point.upperTol ?? 0),
    lowerTol: Number(point.lowerTol ?? 0),
    nominal: Number(point.nominal ?? 0),
    measured: point.measured === null || point.measured === "" || point.measured === undefined ? null : Number(point.measured),
    flags: normalizePointFlags(point.flags, point.name, point.type),
    markerSize: normalizeMarkerSize(point.markerSize),
    labelSize: normalizeLabelSize(point.labelSize),
  })) : [];
  const parts = normalizeProjectParts(project.parts, points);
  return {
    ...project,
    points,
    parts,
    pointPositions: normalizePointPositions(project.pointPositions, points),
    pointTargets: normalizePointPositions(project.pointTargets, points),
    sessions: Array.isArray(project.sessions) ? project.sessions : [],
    dxfMeta: {
      version: reparsed?.version || project.dxfMeta?.version || "Не определена",
      entities: reparsed?.entities || project.dxfMeta?.entities || {},
      total: reparsed?.total || project.dxfMeta?.total || 0,
      unsupported: reparsed?.unsupported || project.dxfMeta?.unsupported || {},
      bounds,
      preview,
    },
  };
}

function normalizePointPositions(pointPositions, points) {
  const source = typeof pointPositions === "object" && pointPositions ? pointPositions : {};
  const allowed = new Set(points.map((point) => point.id));
  return Object.fromEntries(
    Object.entries(source)
      .filter(([pointId, position]) => allowed.has(pointId) && position)
      .map(([pointId, position]) => [pointId, {
        left: clamp(Number(position.left), 4, 96),
        top: clamp(Number(position.top), 4, 96),
      }])
      .filter(([, position]) => Number.isFinite(position.left) && Number.isFinite(position.top))
  );
}

function makeProjectPart(name, points, measurements = null) {
  return {
    id: uid("part"),
    name,
    createdAt: new Date().toISOString(),
    measurements: normalizePartMeasurements(measurements, points),
  };
}

function normalizeProjectParts(parts, points) {
  if (!Array.isArray(parts) || !parts.length) {
    return [makeProjectPart("Деталь 1", points, Object.fromEntries(points.map((point) => [point.id, point.measured ?? null])))];
  }

  return parts.map((part, index) => ({
    id: part.id || uid("part"),
    name: String(part.name || `Деталь ${index + 1}`),
    createdAt: part.createdAt || new Date().toISOString(),
    measurements: normalizePartMeasurements(part.measurements, points),
  }));
}

function normalizePartMeasurements(measurements, points) {
  const source = typeof measurements === "object" && measurements ? measurements : {};
  return Object.fromEntries(points.map((point) => {
    const raw = source[point.id];
    const numeric = Number(raw);
    return [point.id, raw === "" || raw === undefined || raw === null || !Number.isFinite(numeric) ? null : numeric];
  }));
}

function normalizeMarkerSize(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_MARKER_SIZE;
  return clamp(Math.round(numeric), MIN_MARKER_SIZE, MAX_MARKER_SIZE);
}

function normalizeLabelSize(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_LABEL_SIZE;
  return clamp(Math.round(numeric), MIN_LABEL_SIZE, MAX_LABEL_SIZE);
}

function normalizeFlagColor(value) {
  const color = String(value ?? "").trim();
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color) ? color : DEFAULT_CUSTOM_FLAG_COLOR;
}

function normalizeCustomFlagEntry(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const label = String(value.label ?? "").trim().slice(0, 32);
    if (!label) return null;
    return { label, color: normalizeFlagColor(value.color) };
  }

  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const match = raw.match(/^(.*?)(?:\s*[:|]\s*(#[0-9a-fA-F]{3,6}))?$/);
  const label = String(match?.[1] ?? raw).trim().slice(0, 32);
  if (!label) return null;
  return {
    label,
    color: normalizeFlagColor(match?.[2]),
  };
}

function parseCustomFlags(value) {
  const source = Array.isArray(value)
    ? value
    : String(value ?? "")
      .split(/[,\n;]+/)
      .map((item) => item.trim())
      .filter(Boolean);

  const map = new Map();
  source.forEach((item) => {
    const entry = normalizeCustomFlagEntry(item);
    if (!entry) return;
    map.set(entry.label.toLowerCase(), entry);
  });
  return Array.from(map.values());
}

function normalizeCustomFlags(value) {
  return parseCustomFlags(value);
}

function formatCustomFlagsInputValue(value) {
  return normalizeCustomFlags(value)
    .map((entry) => `${entry.label}:${entry.color}`)
    .join(", ");
}

function inferPointFlags(name, type) {
  const normalizedName = String(name || "").toLowerCase();
  const normalizedType = String(type || "").toLowerCase();
  return {
    radius: normalizedType === "радиус" || /радиус|\br\d+/i.test(String(name || "")),
    hole: /отверст|hole/i.test(normalizedName),
  };
}

function normalizePointFlags(flags, name, type) {
  const inferred = inferPointFlags(name, type);
  const source = typeof flags === "object" && flags ? flags : {};
  return {
    ...Object.fromEntries(
      POINT_FLAG_OPTIONS.map((option) => [option.id, Boolean(source[option.id] ?? inferred[option.id])])
    ),
    custom: normalizeCustomFlags(source.custom),
  };
}

function readPointFlagsFromForm(data, name, type) {
  return normalizePointFlags(
    {
      ...Object.fromEntries(POINT_FLAG_OPTIONS.map((option) => [option.id, data.get(`flag_${option.id}`) === "on"])),
      custom: data.get("customFlags"),
    },
    name,
    type
  );
}

function getPointFlagEntries(point) {
  const builtIn = POINT_FLAG_OPTIONS
    .filter((option) => point?.flags?.[option.id])
    .map((option) => ({ ...option, kind: "built-in" }));
  const custom = normalizeCustomFlags(point?.flags?.custom).map((label) => ({
    id: `custom-${slug(label.label)}`,
    label: label.label,
    short: label.label,
    color: label.color,
    kind: "custom",
  }));
  return [...builtIn, ...custom];
}

function pointFlagsSummary(point) {
  const entries = getPointFlagEntries(point);
  return entries.length ? entries.map((entry) => entry.label).join(", ") : "Нет";
}

function renderPointFlags(point, variant = "inline") {
  const entries = getPointFlagEntries(point);
  if (!entries.length) return "";
  return `
    <div class="flag-cloud is-${variant}">
      ${entries.map((entry) => `<span class="flag-chip is-${entry.kind === "custom" ? "custom" : entry.id}" ${entry.kind === "custom" ? `style="background:${entry.color}"` : ""}>${escapeHtml(entry.short)}</span>`).join("")}
    </div>
  `;
}

function renderEditableCustomFlagList(flags) {
  const entries = normalizeCustomFlags(flags);
  if (!entries.length) {
    return `<div class="flag-empty">Пользовательские флаги пока не добавлены.</div>`;
  }

  return `
    <div class="flag-edit-list">
      ${entries.map((entry) => `
        <button
          type="button"
          class="flag-edit-chip"
          data-remove-custom-flag="${escapeHtml(entry.label)}"
          title="Удалить флаг ${escapeHtml(entry.label)}"
        >
          <span class="flag-chip is-custom" style="background:${entry.color}">${escapeHtml(entry.label)}</span>
          <span class="flag-remove">&times;</span>
        </button>
      `).join("")}
    </div>
  `;
}

function renderFlagControls(flags) {
  return `
    <div class="flag-controls">
      <div class="flag-selector">
        ${POINT_FLAG_OPTIONS.map((option) => `
          <label class="flag-toggle">
            <input type="checkbox" name="flag_${option.id}" ${flags?.[option.id] ? "checked" : ""} />
            <span class="flag-toggle-mark is-${option.id}">${escapeHtml(option.short)}</span>
            <span>${escapeHtml(option.label)}</span>
          </label>
        `).join("")}
      </div>
      <input type="hidden" name="customFlags" value="${escapeHtml(formatCustomFlagsInputValue(flags?.custom))}" />
      <div class="flag-custom-field">
        <span>Свои флаги</span>
        <div class="flag-custom-adder">
          <input
            class="text-input"
            data-custom-flag-name
            placeholder="Название флага"
          />
          <input
            class="flag-color-input"
            data-custom-flag-color
            type="color"
            value="${DEFAULT_CUSTOM_FLAG_COLOR}"
          />
          <button class="button button-secondary" type="button" data-add-custom-flag>Добавить</button>
        </div>
        <div data-custom-flags-list>${renderEditableCustomFlagList(flags?.custom)}</div>
        <small>Выберите цвет в палитре и добавьте флаг кнопкой.</small>
      </div>
    </div>
  `;
}

function shouldUseSamplePreview(project) {
  return ["korpus_12a.dxf", "vtulka_b7.dxf", "flanec_f19.dxf", "new_project.dxf"].includes(project.dxf);
}

function getProject() {
  return state.projects.find((project) => project.id === state.activeProjectId) || state.projects[0];
}

function getProjectParts(project) {
  return Array.isArray(project?.parts) ? project.parts : [];
}

function getActivePart(project = getProject()) {
  const parts = getProjectParts(project);
  return parts.find((part) => part.id === state.activePartId) || parts[0] || null;
}

function getSelectedPoint(project) {
  if (!project?.points?.length) return null;
  return project.points.find((point) => point.id === state.activePointId) || project.points[0];
}

function ensureProjectSelection(project) {
  if (!project) return;
  if (!getProjectParts(project).some((part) => part.id === state.activePartId)) {
    state.activePartId = project.parts[0]?.id || null;
  }
  if (!project.points.some((point) => point.id === state.activePointId)) {
    state.activePointId = project.points[0]?.id || null;
  }
  if (!project.points.some((point) => point.id === state.openLabelPointId)) {
    state.openLabelPointId = null;
  }
}

function summarizeProject(project) {
  const points = project.points.map(decoratePoint);
  const measured = points.filter((point) => point.measured !== null);
  const ok = points.filter((point) => point.status === "Норма").length;
  const warn = points.filter((point) => point.status === "Внимание").length;
  const bad = points.filter((point) => point.status === "Брак").length;
  return {
    total: points.length,
    measured: measured.length,
    ok,
    warn,
    bad,
    conformance: measured.length ? Math.round(((ok + warn) / measured.length) * 100) : 0,
  };
}

function decoratePoint(point) {
  const resolved = resolveMeasuredState(point);
  const measured = resolved.measured;
  const deviation = measured === null ? null : round(measured - point.nominal);
  let status = "Норма";
  if (resolved.pending) status = "Черновик";
  else if (measured === null) status = "Нет данных";
  else if (deviation > point.upperTol || deviation < point.lowerTol) status = "Брак";
  else if (Math.abs(deviation) >= Math.max(Math.abs(point.upperTol), Math.abs(point.lowerTol)) * 0.75) status = "Внимание";
  return { ...point, measured, deviation, status, rawMeasured: resolved.raw, pendingInput: resolved.pending };
}

function resolveMeasuredState(point) {
  const draft = state.measurementDrafts?.[point.id];
  if (draft === undefined) {
    return {
      measured: point.measured === "" || point.measured === undefined ? null : point.measured,
      raw: point.measured === null || point.measured === undefined ? "" : formatEditableNumber(point.measured),
      pending: false,
    };
  }

  const normalized = String(draft);
  if (normalized.trim() === "") {
    return { measured: null, raw: normalized, pending: false };
  }

  if (isCompleteNumber(normalized)) {
    return { measured: parseNum(normalized), raw: normalized, pending: false };
  }

  return {
    measured: point.measured === "" || point.measured === undefined ? null : point.measured,
    raw: normalized,
    pending: true,
  };
}

function getMeasurementDraftKey(partId, pointId) {
  return `${partId || "default"}::${pointId}`;
}

function getPartMeasurement(part, pointId) {
  if (!part) return null;
  const value = part.measurements?.[pointId];
  return value === "" || value === undefined || value === null ? null : Number(value);
}

function setPartMeasurement(part, pointId, rawValue) {
  if (!part) return;
  if (!part.measurements) part.measurements = {};
  const numeric = Number(rawValue);
  part.measurements[pointId] = rawValue === "" || rawValue === undefined || rawValue === null || !Number.isFinite(numeric) ? null : numeric;
}

function summarizeProject(project, options = {}) {
  const points = project.points.map((point) => decoratePoint(point, { project, ...options }));
  return summarizeDecoratedPoints(points);
}

function summarizeDecoratedPoints(points) {
  const measured = points.filter((point) => point.measured !== null);
  const ok = points.filter((point) => point.status === "РќРѕСЂРјР°").length;
  const warn = points.filter((point) => point.status === "Р’РЅРёРјР°РЅРёРµ").length;
  const bad = points.filter((point) => point.status === "Р‘СЂР°Рє").length;
  return {
    total: points.length,
    measured: measured.length,
    ok,
    warn,
    bad,
    conformance: measured.length ? Math.round(((ok + warn) / measured.length) * 100) : 0,
  };
}

function summarizeBatch(project) {
  const parts = getProjectParts(project);
  if (!parts.length) {
    return { total: 0, measured: 0, ok: 0, warn: 0, bad: 0, conformance: 0, parts: 0, completedParts: 0, rejectedParts: 0 };
  }

  const summaries = parts.map((part) => summarizeProject(project, { part, useDrafts: part.id === state.activePartId }));
  const total = summaries.reduce((sum, item) => sum + item.total, 0);
  const measured = summaries.reduce((sum, item) => sum + item.measured, 0);
  const ok = summaries.reduce((sum, item) => sum + item.ok, 0);
  const warn = summaries.reduce((sum, item) => sum + item.warn, 0);
  const bad = summaries.reduce((sum, item) => sum + item.bad, 0);
  return {
    total,
    measured,
    ok,
    warn,
    bad,
    conformance: measured ? Math.round(((ok + warn) / measured) * 100) : 0,
    parts: parts.length,
    completedParts: summaries.filter((item) => item.measured === item.total).length,
    rejectedParts: summaries.filter((item) => item.bad > 0).length,
  };
}

function decoratePoint(point, options = {}) {
  const resolved = resolveMeasuredState(point, options);
  const measured = resolved.measured;
  const deviation = measured === null ? null : round(measured - point.nominal);
  let status = "РќРѕСЂРјР°";
  if (resolved.pending) status = "Р§РµСЂРЅРѕРІРёРє";
  else if (measured === null) status = "РќРµС‚ РґР°РЅРЅС‹С…";
  else if (deviation > point.upperTol || deviation < point.lowerTol) status = "Р‘СЂР°Рє";
  else if (Math.abs(deviation) >= Math.max(Math.abs(point.upperTol), Math.abs(point.lowerTol)) * 0.75) status = "Р’РЅРёРјР°РЅРёРµ";
  return { ...point, measured, deviation, status, rawMeasured: resolved.raw, pendingInput: resolved.pending };
}

function resolveMeasuredState(point, options = {}) {
  const project = options.project || getProject();
  const part = options.part === undefined ? getActivePart(project) : options.part;
  const useDrafts = options.useDrafts !== false;
  const primaryDraftKey = getMeasurementDraftKey(part?.id, point.id);
  const draft = useDrafts
    ? (state.measurementDrafts?.[primaryDraftKey] ?? state.measurementDrafts?.[point.id])
    : undefined;
  const storedValue = part ? getPartMeasurement(part, point.id) : (point.measured === "" || point.measured === undefined ? null : point.measured);

  if (draft === undefined) {
    return {
      measured: storedValue,
      raw: storedValue === null ? "" : formatEditableNumber(storedValue),
      pending: false,
    };
  }

  const normalized = String(draft);
  if (normalized.trim() === "") {
    return { measured: null, raw: normalized, pending: false };
  }

  if (isCompleteNumber(normalized)) {
    return { measured: parseNum(normalized), raw: normalized, pending: false };
  }

  return {
    measured: storedValue,
    raw: normalized,
    pending: true,
  };
}

function render() {
  const project = getProject();
  ensureProjectSelection(project);
  const activePart = getActivePart(project);
  const activeSummary = summarizeProject(project);
  const batchSummary = summarizeBatch(project);
  const showBatchSummary = ["measurements", "analytics", "reports"].includes(state.view);
  const summary = showBatchSummary ? batchSummary : activeSummary;
  const sessionLabel = showBatchSummary ? "Партия" : "Текущая сессия";
  const sessionNote = showBatchSummary
    ? `${batchSummary.parts} деталей в партии`
    : (activePart ? `для ${activePart.name}` : "для выбранного чертежа");
  const conformanceLabel = showBatchSummary ? "Статус партии" : "Статус детали";
  const conformanceNote = showBatchSummary
    ? "сводно по всем деталям партии"
    : "соответствие допуску";
  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-kicker">OTK Control</div>
          <div class="brand-title">DXF Inspector</div>
          <div class="brand-copy">Контроль деталей, измерения, отчеты и аналитика в одном рабочем окне.</div>
        </div>
        <div class="sidebar-nav">
          ${NAV.map(([id, label]) => `
            <button class="nav-button ${state.view === id ? "is-active" : ""}" data-nav="${id}">
              <span>${label}</span>
              <small>${id === "dashboard" ? "UI" : "Модуль"}</small>
            </button>
          `).join("")}
        </div>
        <div class="sidebar-card">
          <h3>Активный оператор</h3>
          <p>${escapeHtml(state.settings.department)} / ${escapeHtml(state.settings.shift)}</p>
          <p><strong>${escapeHtml(state.settings.operator)}</strong></p>
          <div class="sidebar-chip">${escapeHtml(state.settings.station)}</div>
        </div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div>
            <h1 class="topbar-title">Панель ОТК</h1>
            <p class="topbar-copy">Ваш UI превращен в офлайн-MVP: кликается, читает DXF, считает допуски, сохраняет сессии, формирует отчеты и строит графики.</p>
          </div>
          <div class="action-row">
            <button class="button button-secondary" data-action="import-dxf">Импорт DXF</button>
            <button class="button button-secondary" data-action="export-json">Скачать JSON</button>
            <button class="button button-primary" data-action="create-project">Новый проект</button>
            <button class="button button-danger" data-action="delete-project" data-point="${project.id}">Удалить проект</button>
          </div>
          <input id="dxf-input" class="sr-only" type="file" accept=".dxf,.txt" />
        </header>
        <section class="stats-grid">
          <article class="stat-card"><div class="stat-label">Проектов</div><div class="stat-value">${state.projects.length}</div><div class="stat-note">локальная база</div></article>
          <article class="stat-card"><div class="stat-label">Размеров в шаблоне</div><div class="stat-value">${activeSummary.total}</div><div class="stat-note">для выбранного чертежа</div></article>
          <article class="stat-card"><div class="stat-label">${sessionLabel}</div><div class="stat-value">${summary.measured} / ${summary.total}</div><div class="stat-note">${escapeHtml(sessionNote)}</div></article>
          <article class="stat-card"><div class="stat-label">${conformanceLabel}</div><div class="stat-value">${summary.conformance}%</div><div class="stat-note">${conformanceNote}</div></article>
        </section>
        <section class="workspace">${view(project)}</section>
      </main>
    </div>
  `;
  bind();
}

function view(project) {
  if (state.view === "template") return templateView(project);
  if (state.view === "measurements") return measurementsView(project);
  if (state.view === "analytics") return analyticsView(project);
  if (state.view === "reports") return reportsView(project);
  if (state.view === "history") return historyView(project);
  if (state.view === "settings") return settingsView();
  return dashboardView(project);
}

function dashboardView(project) {
  return `
    <div class="dashboard-grid">
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Проекты</h2><p class="card-subtitle">Выбор активной детали и DXF.</p></div><span class="badge badge-neutral">Последние</span></div>
        <div class="list">
          ${state.projects.map((item) => `
            <button class="project-item ${item.id === state.activeProjectId ? "is-active" : ""}" data-project="${item.id}">
              <div class="project-item-top"><p class="project-name">${escapeHtml(item.name)}</p><span class="badge badge-neutral">${item.points.length} точек</span></div>
              <div class="row-between"><small>${escapeHtml(item.dxf)}</small><small>${escapeHtml(item.last)}</small></div>
            </button>
          `).join("")}
        </div>
      </div>
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Редактор шаблона контроля</h2><p class="card-subtitle">DXF-сводка, разметка и быстрые действия.</p></div><span class="badge badge-accent">${escapeHtml(project.dxfMeta.version)}</span></div>
        <div class="blueprint-stage">
          <div class="blueprint-canvas" data-preview-surface>
            ${renderDxfPreview(project)}
          </div>
          <div class="entity-cloud">
            ${Object.entries(project.dxfMeta.entities).map(([key, value]) => `<span class="chip">${key} <strong>${value}</strong></span>`).join("")}
            ${Object.entries(project.dxfMeta.unsupported || {}).map(([key, value]) => `<span class="chip">${key} <strong>${value}</strong></span>`).join("")}
          </div>
        </div>
        <div class="action-row" style="margin-top:16px">
          <button class="button button-primary" data-nav="template">Добавить размер</button>
          <button class="button button-secondary" data-action="renumber">Перенумеровать</button>
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-header"><div><h2 class="card-title">Контрольные размеры</h2><p class="card-subtitle">Текущий шаблон измерений.</p></div></div>
          <div class="list">
            ${project.points.map((point) => {
              const row = decoratePoint(point);
              return `<button class="alert-item ${row.id === state.activePointId ? "is-active-point" : ""}" data-point-target="${row.id}"><div class="row-between"><strong>№${row.order} · ${escapeHtml(row.name)}</strong>${statusBadge(row.status)}</div><div class="muted-copy">${escapeHtml(row.type)} · Номинал ${num(row.nominal)} · Допуск ${tol(row)}</div>${renderPointFlags(row)}</button>`;
            }).join("")}
          </div>
        </div>
        ${selectedPointEditor(project, {
          title: "Редактирование выбранного размера",
          subtitle: "Этот редактор работает в листе Проекты и синхронно меняет те же данные на листе Измерения.",
        })}
      </div>
    </div>
  `;
}

function templateView(project) {
  return `
    <div class="stack">
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Шаблон контроля</h2><p class="card-subtitle">Редактирование точек, номиналов и допусков.</p></div><span class="badge badge-accent">${project.points.length} точек</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>№</th><th>Размер</th><th>Тип</th><th>Номинал</th><th>Допуск</th><th>Статус</th><th></th></tr></thead>
            <tbody>
              ${project.points.map((point) => {
                const row = decoratePoint(point);
                return `<tr class="${row.id === state.activePointId ? "is-active-table-row" : ""}" data-point-target="${row.id}"><td>${row.order}</td><td>${escapeHtml(row.name)}${renderPointFlags(row, "table")}</td><td>${escapeHtml(row.type)}</td><td>${num(row.nominal)}</td><td>${tol(row)}</td><td>${statusBadge(row.status)}</td><td><button class="button button-danger" data-action="delete-point" data-point="${row.id}">Удалить</button></td></tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Новая точка</h2><p class="card-subtitle">Добавляется сразу в измерения, отчеты и аналитику.</p></div></div>
        <form id="point-form" class="form-grid-three">
          <div class="field"><label>Название</label><input class="text-input" name="name" required /></div>
          <div class="field"><label>Тип</label><select class="select-input" name="type">${TYPE_OPTIONS.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join("")}</select></div>
          <div class="field"><label>Номинал</label><input class="number-input" name="nominal" step="0.001" required /></div>
          <div class="field"><label>Допуск +</label><input class="number-input" name="upperTol" step="0.001" value="0.020" required /></div>
          <div class="field"><label>Допуск -</label><input class="number-input" name="lowerTol" step="0.001" value="-0.020" required /></div>
          <div class="field"><label>Размер точки</label><input class="number-input" name="markerSize" type="number" min="${MIN_MARKER_SIZE}" max="${MAX_MARKER_SIZE}" step="1" value="${DEFAULT_MARKER_SIZE}" /></div>
          <div class="field"><label>Размер приписки</label><input class="number-input" name="labelSize" type="number" min="${MIN_LABEL_SIZE}" max="${MAX_LABEL_SIZE}" step="1" value="${DEFAULT_LABEL_SIZE}" /></div>
          <div class="field is-span-full"><label>Флаги размера</label>${renderFlagControls(null)}</div>
          <div class="field"><label>&nbsp;</label><button class="button button-primary" type="submit">Добавить точку</button></div>
        </form>
      </div>
      ${selectedPointEditor(project, {
        title: "Редактирование существующего размера",
        subtitle: "Выберите строку в таблице, измените параметры и сохраните. Обновление сразу отразится на чертеже и в измерениях.",
      })}
    </div>
  `;
}

function selectedPointEditor(project, { title, subtitle }) {
  const selectedPoint = getSelectedPoint(project);
  if (!selectedPoint) {
    return `
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">${escapeHtml(title)}</h2><p class="card-subtitle">${escapeHtml(subtitle)}</p></div></div>
        <div class="empty-state">Сначала добавьте хотя бы один размер, чтобы его можно было редактировать.</div>
      </div>
    `;
  }

  const selected = decoratePoint(selectedPoint);
  return `
    <div class="card">
      <div class="card-header"><div><h2 class="card-title">${escapeHtml(title)}</h2><p class="card-subtitle">${escapeHtml(subtitle)}</p></div><span class="badge badge-accent">№${selected.order}</span></div>
      <form id="point-edit-form" class="form-grid-three">
        <input type="hidden" name="pointId" value="${escapeHtml(selected.id)}" />
        <div class="field"><label>Название</label><input class="text-input" name="name" value="${escapeHtml(selected.name)}" required /></div>
        <div class="field"><label>Тип</label><select class="select-input" name="type">${TYPE_OPTIONS.map((item) => `<option value="${escapeHtml(item)}" ${selected.type === item ? "selected" : ""}>${escapeHtml(item)}</option>`).join("")}</select></div>
        <div class="field"><label>Номинал</label><input class="number-input" name="nominal" step="0.001" value="${escapeHtml(formatEditableNumber(selected.nominal))}" required /></div>
        <div class="field"><label>Допуск +</label><input class="number-input" name="upperTol" step="0.001" value="${escapeHtml(formatEditableNumber(selected.upperTol))}" required /></div>
        <div class="field"><label>Допуск -</label><input class="number-input" name="lowerTol" step="0.001" value="${escapeHtml(formatEditableNumber(selected.lowerTol))}" required /></div>
        <div class="field"><label>Размер точки</label><input class="number-input" name="markerSize" type="number" min="${MIN_MARKER_SIZE}" max="${MAX_MARKER_SIZE}" step="1" value="${selected.markerSize}" /></div>
        <div class="field"><label>Размер приписки</label><input class="number-input" name="labelSize" type="number" min="${MIN_LABEL_SIZE}" max="${MAX_LABEL_SIZE}" step="1" value="${selected.labelSize}" /></div>
        <div class="field"><label>Текущее измерение</label><input class="number-input" name="measured" step="0.001" value="${escapeHtml(selected.rawMeasured)}" placeholder="Можно оставить пустым" /></div>
        <div class="field is-span-full"><label>Флаги размера</label>${renderFlagControls(selected.flags)}</div>
        <div class="editor-note">Выделение, размер точки, размер приписки, положение метки и флаги синхронизируются между листами Проекты, Шаблон контроля и Измерения.</div>
        <div class="action-row editor-actions">
          <button class="button button-primary" type="submit">Сохранить размер</button>
          <button class="button button-secondary" type="button" data-action="reset-point-layout" data-point="${selected.id}">Сбросить метку</button>
        </div>
      </form>
    </div>
  `;
}

function measurementsView(project) {
  const summary = summarizeProject(project);
  const selected = getSelectedPoint(project) ? decoratePoint(getSelectedPoint(project)) : null;
  const remaining = Math.max(summary.total - summary.measured, 0);
  return `
    <div class="measurements-layout">
      <div class="card measurements-hero">
        <div class="card-header"><div><h2 class="card-title">Главный вид измерений</h2><p class="card-subtitle">Основной фокус на чертеже: выбирайте размер на схеме, вводите замер и при необходимости перетаскивайте метку в удобное место.</p></div><span class="badge badge-accent">Точки можно перетаскивать</span></div>
        <div class="measurements-main">
          <div class="measurements-drawing">
            <div class="blueprint-stage is-large">
              <div class="blueprint-canvas is-large" data-preview-surface>
                ${renderDxfPreview(project)}
              </div>
            </div>
            <div class="measurements-legend">
              <span class="legend-pill"><span class="legend-dot is-ok"></span>Норма</span>
              <span class="legend-pill"><span class="legend-dot is-warn"></span>Внимание</span>
              <span class="legend-pill"><span class="legend-dot is-bad"></span>Брак</span>
              <span class="legend-pill"><span class="legend-dot is-empty"></span>Нет данных</span>
              <span class="legend-note">Потяните точку мышью, чтобы поправить положение подписи прямо на чертеже.</span>
            </div>
          </div>
          <div class="measurements-side">
            <div class="meta-grid measurements-meta">
              ${[
                ["Активный размер", selected ? `№${selected.order} · ${selected.name}` : "—"],
                ["Тип", selected ? selected.type : "—"],
                ["Флаги", selected ? pointFlagsSummary(selected) : "—"],
                ["Размер точки", selected ? `${selected.markerSize}px` : "—"],
                ["Размер приписки", selected ? `${selected.labelSize}px` : "—"],
                ["Номинал", selected ? num(selected.nominal) : "—"],
                ["Введено", selected ? (selected.rawMeasured || "—") : "—"],
                ["Отклонение", selected ? (selected.pendingInput ? "Ввод..." : selected.deviation === null ? "—" : signed(selected.deviation)) : "—"],
                ["Статус", selected ? selected.status : "—"],
              ].map(([k, v]) => `<div class="meta-card ${k === "Активный размер" ? "is-accent-card" : ""}"><div class="meta-label">${escapeHtml(String(k))}</div><div class="meta-value">${escapeHtml(String(v))}</div></div>`).join("")}
            </div>
            <div class="measurements-summary">
              <div class="meta-card"><div class="meta-label">Заполнено</div><div class="meta-value">${summary.measured} / ${summary.total}</div></div>
              <div class="meta-card"><div class="meta-label">Норма</div><div class="meta-value">${summary.ok}</div></div>
              <div class="meta-card"><div class="meta-label">Внимание</div><div class="meta-value">${summary.warn}</div></div>
              <div class="meta-card"><div class="meta-label">Брак</div><div class="meta-value">${summary.bad}</div></div>
              <div class="meta-card"><div class="meta-label">Без замера</div><div class="meta-value">${remaining}</div></div>
              <div class="meta-card"><div class="meta-label">Соответствие</div><div class="meta-value">${summary.conformance}%</div></div>
            </div>
            <div class="action-row measurements-actions">
              <button class="button button-primary" data-action="save-session">Сохранить сессию</button>
              <button class="button button-secondary" data-action="print-report">Печать</button>
              <button class="button button-secondary" data-action="reset-layout">Сбросить метки</button>
            </div>
          </div>
        </div>
      </div>
      <div class="card measurements-table-card">
        <div class="card-header"><div><h2 class="card-title">Лист измерений</h2><p class="card-subtitle">Таблица остается рабочей, но теперь живет как вспомогательная часть под главным видом чертежа.</p></div><span class="badge badge-neutral">Сессия ${project.sessions.length + 1}</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>№</th><th>Размер</th><th>Истинное</th><th>Измерено</th><th>Отклонение</th><th>Статус</th></tr></thead>
            <tbody>
              ${project.points.map((point) => {
                const row = decoratePoint(point);
                return `<tr class="${row.id === state.activePointId ? "is-active-table-row" : ""}" data-point-target="${row.id}"><td>${row.order}</td><td><strong>${escapeHtml(row.name)}</strong><div class="hint">${escapeHtml(row.type)}</div>${renderPointFlags(row, "table")}</td><td>${num(row.nominal)}</td><td><input class="number-input ${row.id === state.activePointId ? "is-active-input" : ""}" step="0.001" data-measured="${row.id}" value="${escapeHtml(row.rawMeasured)}" /></td><td>${row.pendingInput ? "Ввод..." : row.deviation === null ? "—" : signed(row.deviation)}</td><td>${statusBadge(row.status)}</td></tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function analyticsView(project) {
  const summary = summarizeProject(project);
  return `
    <div class="stack">
      <div class="chart-grid">
        <div class="card chart-box">
          <div class="card-header"><div><h2 class="card-title">Распределение статусов</h2><p class="card-subtitle">Текущая картина по контрольным точкам.</p></div><span class="badge badge-neutral">${summary.total} точек</span></div>
          ${donutChart(summary)}
        </div>
        <div class="card chart-box">
          <div class="card-header"><div><h2 class="card-title">Отклонения по точкам</h2><p class="card-subtitle">Чем выше столбец, тем ближе размер к риску.</p></div><span class="badge badge-accent">Живые данные</span></div>
          ${deviationChart(project.points)}
        </div>
      </div>
      <div class="card chart-box">
        <div class="card-header"><div><h2 class="card-title">Тренд по сессиям</h2><p class="card-subtitle">История сохраненных замеров по текущему проекту.</p></div><span class="badge badge-neutral">${project.sessions.length} сессий</span></div>
        ${trendChart(project)}
      </div>
    </div>
  `;
}

function reportsView(project) {
  const summary = summarizeProject(project);
  return `
    <div class="stack">
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Отчеты и выгрузка</h2><p class="card-subtitle">Можно скачивать HTML, CSV и полную резервную копию проекта.</p></div><span class="badge badge-accent">Экспорт</span></div>
        <div class="report-preview">
          <div class="row-between"><strong>Проект</strong><span>${escapeHtml(project.name)}</span></div>
          <div class="row-between"><strong>DXF</strong><span>${escapeHtml(project.dxf)}</span></div>
          <div class="row-between"><strong>Соответствие</strong><span>${summary.conformance}%</span></div>
          <div class="row-between"><strong>Сессий</strong><span>${project.sessions.length}</span></div>
        </div>
        <div class="action-row" style="margin-top:16px">
          <button class="button button-primary" data-action="download-report">Скачать HTML-отчет</button>
          <button class="button button-secondary" data-action="export-csv">Скачать CSV</button>
          <button class="button button-secondary" data-action="export-json">Скачать JSON</button>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Последние сохранения</h2><p class="card-subtitle">История сессий замеров для текущей детали.</p></div></div>
        <div class="timeline">
          ${project.sessions.slice().reverse().map((session) => `<div class="timeline-item"><div class="row-between"><strong>${escapeHtml(formatDateTime(session.at))}</strong><small>${session.points.length} точек</small></div><div>${escapeHtml(session.note || "Без комментария")}</div></div>`).join("")}
        </div>
      </div>
    </div>
  `;
}

function historyView(project) {
  const items = state.history.filter((item) => !item.projectId || item.projectId === project.id);
  return `
    <div class="stack">
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Журнал изменений</h2><p class="card-subtitle">Импорт DXF, сохранения, редактирование шаблона и выгрузки.</p></div><span class="badge badge-neutral">${items.length} записей</span></div>
        <div class="timeline">
          ${items.map((item) => `<div class="timeline-item"><div class="row-between"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(formatDateTime(item.at))}</small></div><div>${escapeHtml(item.description)}</div></div>`).join("")}
        </div>
      </div>
    </div>
  `;
}

function settingsView() {
  return `
    <div class="stack">
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Настройки</h2><p class="card-subtitle">Реквизиты оператора используются в отчетах и карточке смены.</p></div></div>
        <form id="settings-form" class="form-grid">
          <div class="field"><label>Оператор</label><input class="text-input" name="operator" value="${escapeHtml(state.settings.operator)}" /></div>
          <div class="field"><label>Подразделение</label><input class="text-input" name="department" value="${escapeHtml(state.settings.department)}" /></div>
          <div class="field"><label>Смена</label><input class="text-input" name="shift" value="${escapeHtml(state.settings.shift)}" /></div>
          <div class="field"><label>Описание</label><input class="text-input" name="station" value="${escapeHtml(state.settings.station)}" /></div>
          <div class="field"><label>&nbsp;</label><button class="button button-primary" type="submit">Сохранить настройки</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">Что уже работает</h2><p class="card-subtitle">Это не просто макет, а уже база приложения.</p></div></div>
        <div class="timeline">
          <div class="timeline-item">Переключение модулей, выбор проектов и локальное сохранение состояния.</div>
          <div class="timeline-item">Импорт DXF, автосоздание проекта и базовый анализ содержимого файла.</div>
          <div class="timeline-item">Измерения, статусы, графики и выгрузка отчетов.</div>
        </div>
      </div>
    </div>
  `;
}

function bind() {
  app.querySelectorAll("[data-nav]").forEach((node) => node.addEventListener("click", () => {
    state.view = node.dataset.nav;
    rerender();
  }));

  app.querySelectorAll("[data-project]").forEach((node) => node.addEventListener("click", () => {
    state.activeProjectId = node.dataset.project;
    const project = state.projects.find((item) => item.id === node.dataset.project);
    state.activePartId = project?.parts?.[0]?.id || null;
    state.activePointId = project?.points?.[0]?.id || null;
    state.openLabelPointId = null;
    rerender();
  }));

  app.querySelectorAll("[data-part]").forEach((node) => node.addEventListener("click", () => {
    state.activePartId = node.dataset.part;
    rerender();
  }));

  app.querySelectorAll("[data-action]").forEach((node) => node.addEventListener("click", () => action(node.dataset.action, node.dataset.point)));

  app.querySelectorAll("[data-point-target]").forEach((node) => node.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input, select, textarea")) return;
    if (target?.closest("[data-action='delete-point']")) return;
    state.activePointId = node.dataset.pointTarget;
    state.openLabelPointId = node.dataset.pointTarget;
    rerender();
  }));

  app.querySelectorAll("[data-measured]").forEach((node) => {
    node.addEventListener("focus", () => {
      if (restoringFocusPointId === node.dataset.measured) {
        restoringFocusPointId = null;
        return;
      }
      state.activePointId = node.dataset.measured;
      state.openLabelPointId = node.dataset.measured;
      rerender({ preserveFocus: true });
    });

    node.addEventListener("input", () => {
      const draftKey = getMeasurementDraftKey(state.activePartId, node.dataset.measured);
      state.measurementDrafts[draftKey] = node.value;
      state.activePointId = node.dataset.measured;
      state.openLabelPointId = node.dataset.measured;
      rerender({ preserveFocus: true });
    });

    node.addEventListener("change", () => {
      commitMeasurementDraft(node.dataset.measured);
      rerender();
    });

    node.addEventListener("blur", () => {
      commitMeasurementDraft(node.dataset.measured);
      rerender();
    });
  });

  const pointForm = app.querySelector("#point-form");
  if (pointForm) {
    pointForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(pointForm);
      const project = getProject();
      const name = String(data.get("name"));
      const type = String(data.get("type"));
      project.points.push({
        id: uid("pt"),
        order: project.points.length + 1,
        name,
        type,
        nominal: parseNum(data.get("nominal")),
        upperTol: parseNum(data.get("upperTol")),
        lowerTol: parseNum(data.get("lowerTol")),
        measured: null,
        flags: readPointFlagsFromForm(data, name, type),
        markerSize: normalizeMarkerSize(data.get("markerSize")),
        labelSize: normalizeLabelSize(data.get("labelSize")),
      });
      const createdPoint = project.points[project.points.length - 1];
      getProjectParts(project).forEach((part) => {
        if (!part.measurements) part.measurements = {};
        part.measurements[createdPoint.id] = null;
      });
      state.activePointId = createdPoint.id;
      state.openLabelPointId = createdPoint.id;
      state.history.unshift(entry("Добавлена точка", `В проект ${project.name} добавлена новая контрольная точка.`, project.id));
      pointForm.reset();
      rerender();
    });
  }

  const pointEditForm = app.querySelector("#point-edit-form");
  if (pointEditForm) {
    pointEditForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(pointEditForm);
      const project = getProject();
      const point = project.points.find((item) => item.id === String(data.get("pointId")));
      if (!point) return;

      point.name = String(data.get("name") || "").trim() || point.name;
      point.type = String(data.get("type") || point.type);
      point.nominal = parseNum(data.get("nominal"));
      point.upperTol = parseNum(data.get("upperTol"));
      point.lowerTol = parseNum(data.get("lowerTol"));
      point.flags = readPointFlagsFromForm(data, point.name, point.type);
      point.markerSize = normalizeMarkerSize(data.get("markerSize"));
      point.labelSize = normalizeLabelSize(data.get("labelSize"));

      const activePart = getActivePart(project);
      const draftKey = getMeasurementDraftKey(activePart?.id, point.id);
      const measuredRaw = String(data.get("measured") ?? "");
      if (measuredRaw.trim() === "") {
        setPartMeasurement(activePart, point.id, null);
        delete state.measurementDrafts[draftKey];
      } else if (isCompleteNumber(measuredRaw)) {
        setPartMeasurement(activePart, point.id, parseNum(measuredRaw));
        delete state.measurementDrafts[draftKey];
      } else {
        state.measurementDrafts[draftKey] = measuredRaw;
      }

      state.activePointId = point.id;
      state.openLabelPointId = point.id;
      state.history.unshift(entry("Обновлен размер", `Изменены параметры размера ${point.name} в проекте ${project.name}.`, project.id));
      rerender();
    });
  }

  const settingsForm = app.querySelector("#settings-form");
  if (settingsForm) {
    settingsForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(settingsForm);
      state.settings = {
        operator: String(data.get("operator")),
        department: String(data.get("department")),
        shift: String(data.get("shift")),
        station: String(data.get("station")),
      };
      state.history.unshift(entry("Обновлены настройки", "Изменены данные оператора и смены."));
      rerender();
    });
  }

  const dxfInput = app.querySelector("#dxf-input");
  if (dxfInput) dxfInput.addEventListener("change", importDxf);

  app.querySelectorAll("[data-drag-point], [data-drag-arrow]").forEach((node) => {
    node.addEventListener("pointerdown", startPointDrag);
    node.addEventListener("dragstart", (event) => event.preventDefault());
  });

  app.querySelectorAll("[data-preview-surface]").forEach((node) => {
    node.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (Date.now() - lastDragEndedAt < 180) return;
      if (target?.closest(".dxf-marker, .dxf-tag, .dxf-arrow-handle")) return;
      state.openLabelPointId = null;
      rerender();
    });
  });

  bindCustomFlagEditors();
}

function bindCustomFlagEditors() {
  app.querySelectorAll("form").forEach((form) => {
    if (form.dataset.flagEditorBound === "true") return;
    form.dataset.flagEditorBound = "true";

    form.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      const addButton = target.closest("[data-add-custom-flag]");
      if (addButton) {
        const nameInput = form.querySelector("[data-custom-flag-name]");
        const colorInput = form.querySelector("[data-custom-flag-color]");
        if (!nameInput || !colorInput) return;

        const label = String(nameInput.value || "").trim().slice(0, 32);
        if (!label) {
          nameInput.focus();
          return;
        }

        const flags = normalizeCustomFlags(readCustomFlagsField(form));
        const map = new Map(flags.map((entry) => [entry.label.toLowerCase(), entry]));
        map.set(label.toLowerCase(), { label, color: normalizeFlagColor(colorInput.value) });
        writeCustomFlagsField(form, Array.from(map.values()));
        nameInput.value = "";
        nameInput.focus();
        return;
      }

      const removeButton = target.closest("[data-remove-custom-flag]");
      if (!removeButton) return;
      const label = String(removeButton.dataset.removeCustomFlag || "").toLowerCase();
      const flags = normalizeCustomFlags(readCustomFlagsField(form)).filter((entry) => entry.label.toLowerCase() !== label);
      writeCustomFlagsField(form, flags);
    });

    form.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      if (!(event.target instanceof HTMLElement)) return;
      if (!event.target.matches("[data-custom-flag-name]")) return;
      event.preventDefault();
      form.querySelector("[data-add-custom-flag]")?.click();
    });
  });
}

function readCustomFlagsField(form) {
  return form.querySelector('input[name="customFlags"]')?.value || "";
}

function writeCustomFlagsField(form, flags) {
  const hidden = form.querySelector('input[name="customFlags"]');
  const list = form.querySelector("[data-custom-flags-list]");
  if (hidden) hidden.value = formatCustomFlagsInputValue(flags);
  if (list) list.innerHTML = renderEditableCustomFlagList(flags);
}

function action(name, pointId) {
  const project = getProject();
  if (name === "select-point" && pointId) {
    state.activePointId = pointId;
    state.openLabelPointId = pointId;
  }
  if (name === "create-project") {
    const title = prompt("Название проекта", `Новый проект ${state.projects.length + 1}`);
    if (!title) return;
    const created = makeProject(title, "new_project.dxf", formatDate(new Date()), [
      makePoint(1, "Габарит X", "Линейный", 120, 0.05, -0.05, null),
      makePoint(2, "Габарит Y", "Линейный", 80, 0.05, -0.05, null),
    ]);
    created.dxfMeta = {
      version: "Не загружен",
      entities: {},
      total: 0,
      unsupported: {},
      preview: samplePreview(title),
      bounds: samplePreviewBounds(title),
    };
    created.sessions = [];
    state.projects.unshift(created);
    state.activeProjectId = created.id;
    state.activePartId = created.parts[0]?.id || null;
    state.activePointId = created.points[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Создан проект", `Создан новый проект ${title}.`, created.id));
  }
  if (name === "delete-project" && pointId) {
    const deletingProject = state.projects.find((item) => item.id === pointId);
    if (!deletingProject) return;
    if (state.projects.length <= 1) {
      alert("Нельзя удалить последний проект.");
      return;
    }
    if (!confirm(`Удалить проект "${deletingProject.name}"?`)) return;

    deletingProject.points.forEach((point) => {
      delete state.measurementDrafts[point.id];
      getProjectParts(deletingProject).forEach((part) => {
        delete state.measurementDrafts[getMeasurementDraftKey(part.id, point.id)];
      });
    });
    state.projects = state.projects.filter((item) => item.id !== pointId);

    const nextProject = state.projects.find((item) => item.id === state.activeProjectId) || state.projects[0] || null;
    state.activeProjectId = nextProject?.id || null;
    state.activePartId = nextProject?.parts?.[0]?.id || null;
    state.activePointId = nextProject?.points?.[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Удален проект", `Проект ${deletingProject.name} удален.`, deletingProject.id));
  }
  if (name === "add-part") {
    const nextIndex = getProjectParts(project).length + 1;
    const label = prompt("Название детали партии", `Деталь ${nextIndex}`);
    if (!label) return;
    const part = makeProjectPart(label, project.points);
    project.parts.push(part);
    state.activePartId = part.id;
    state.activePointId = project.points[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Добавлена деталь партии", `В проект ${project.name} добавлена ${label}.`, project.id));
  }
  if (name === "delete-part" && pointId) {
    const part = getProjectParts(project).find((item) => item.id === pointId);
    if (!part) return;
    if (getProjectParts(project).length <= 1) {
      alert("Нельзя удалить последнюю деталь партии.");
      return;
    }
    if (!confirm(`Удалить ${part.name} из текущей партии?`)) return;
    project.points.forEach((point) => {
      delete state.measurementDrafts[getMeasurementDraftKey(part.id, point.id)];
    });
    project.parts = project.parts.filter((item) => item.id !== pointId);
    state.activePartId = project.parts[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Удалена деталь партии", `Из проекта ${project.name} удалена ${part.name}.`, project.id));
  }
  if (name === "renumber") {
    project.points.forEach((point, index) => { point.order = index + 1; });
    state.history.unshift(entry("Перенумерованы точки", `Точки проекта ${project.name} перенумерованы.`, project.id));
  }
  if (name === "delete-point" && pointId) {
    delete state.measurementDrafts[pointId];
    getProjectParts(project).forEach((part) => {
      delete state.measurementDrafts[getMeasurementDraftKey(part.id, pointId)];
      if (part.measurements) delete part.measurements[pointId];
    });
    if (project.pointPositions) delete project.pointPositions[pointId];
    if (project.pointTargets) delete project.pointTargets[pointId];
    project.points = project.points.filter((point) => point.id !== pointId).map((point, index) => ({ ...point, order: index + 1 }));
    state.activePointId = project.points[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Удалена точка", `Из шаблона ${project.name} удалена контрольная точка.`, project.id));
  }
  if (name === "reset-point-layout" && pointId) {
    if (project.pointPositions) delete project.pointPositions[pointId];
    if (project.pointTargets) delete project.pointTargets[pointId];
    state.activePointId = pointId;
    state.openLabelPointId = pointId;
  }
  if (name === "reset-layout") {
    project.pointPositions = {};
    project.pointTargets = {};
  }
  if (name === "save-session") {
    const pending = commitAllMeasurementDrafts(project);
    if (pending.length) {
      alert("Есть незавершенные значения измерений. Проверьте поля, где ввод не завершен.");
      state.activePointId = pending[0];
      rerender();
      return;
    }
    project.sessions.push({ id: uid("session"), at: new Date().toISOString(), note: "Сохранено из интерфейса", points: project.points.map((point) => ({ ...point })) });
    state.history.unshift(entry("Сохранена сессия", `По проекту ${project.name} сохранены текущие замеры.`, project.id));
    state.view = "analytics";
  }
  if (name === "export-csv") {
    commitAllMeasurementDrafts(project);
    download(`otk_${slug(project.name)}.csv`, csv(project), "text/csv;charset=utf-8");
  }
  if (name === "export-json") {
    commitAllMeasurementDrafts(project);
    download("otk_backup.json", JSON.stringify(state, null, 2), "application/json;charset=utf-8");
  }
  if (name === "download-report") {
    commitAllMeasurementDrafts(project);
    download(`report_${slug(project.name)}.html`, report(project), "text/html;charset=utf-8");
  }
  if (name === "print-report") {
    commitAllMeasurementDrafts(project);
    const popup = window.open("", "_blank", "width=1200,height=900");
    if (popup) {
      popup.document.write(report(project));
      popup.document.close();
      popup.focus();
      popup.print();
    }
  }
  if (name === "import-dxf") app.querySelector("#dxf-input")?.click();
  rerender();
}

function startPointDrag(event) {
  if (event.button !== undefined && event.button !== 0) return;
  const pointId = event.currentTarget.dataset.dragPoint || event.currentTarget.dataset.dragArrow;
  const kind = event.currentTarget.dataset.dragArrow ? "arrow" : "marker";
  const overlay = event.currentTarget.closest("[data-dxf-overlay]");
  const project = getProject();
  if (!pointId || !overlay || !project) return;

  overlayDrag = {
    kind,
    pointId,
    projectId: project.id,
    pointerId: event.pointerId,
    overlay,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
  };

  state.activePointId = pointId;
  state.openLabelPointId = pointId;
  syncOverlayActiveState(overlay);
  overlay.classList.add("is-dragging");
  document.body.classList.add("is-dragging-point");

  window.addEventListener("pointermove", handlePointDragMove);
  window.addEventListener("pointerup", handlePointDragEnd);
  window.addEventListener("pointercancel", handlePointDragEnd);
  event.preventDefault();
}

function handlePointDragMove(event) {
  if (!overlayDrag || event.pointerId !== overlayDrag.pointerId) return;
  const dx = event.clientX - overlayDrag.startX;
  const dy = event.clientY - overlayDrag.startY;
  if (!overlayDrag.moved && Math.hypot(dx, dy) < 3) return;

  overlayDrag.moved = true;

  const project = state.projects.find((item) => item.id === overlayDrag.projectId);
  const overlay = overlayDrag.overlay;
  const rect = overlay.getBoundingClientRect();
  if (!project || !rect.width || !rect.height) return;

  const left = ((event.clientX - rect.left) / rect.width) * 100;
  const top = ((event.clientY - rect.top) / rect.height) * 100;

  if (overlayDrag.kind === "arrow") setPointTargetPosition(project, overlayDrag.pointId, left, top);
  else setPointOverlayPosition(project, overlayDrag.pointId, left, top);

  syncOverlayPointGeometry(overlay, project, overlayDrag.pointId);
}

function handlePointDragEnd(event) {
  if (!overlayDrag || event.pointerId !== overlayDrag.pointerId) return;

  const { moved, overlay } = overlayDrag;
  overlay.classList.remove("is-dragging");
  document.body.classList.remove("is-dragging-point");
  overlayDrag = null;
  lastDragEndedAt = Date.now();

  window.removeEventListener("pointermove", handlePointDragMove);
  window.removeEventListener("pointerup", handlePointDragEnd);
  window.removeEventListener("pointercancel", handlePointDragEnd);

  if (!moved) return;

  saveState();
  render();
}

function importDxf(event) {
  const [file] = event.target.files || [];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const source = String(reader.result || "");
    const meta = parseDxf(source);
    const project = makeProject(file.name.replace(/\.[^.]+$/, ""), file.name, formatDate(new Date()), autoPoints(meta));
    project.dxfMeta = meta;
    project.dxfSource = source;
    state.projects.unshift(project);
    state.activeProjectId = project.id;
    state.activePartId = project.parts[0]?.id || null;
    state.history.unshift(entry("Импортирован DXF", `Файл ${file.name} прочитан и превращен в проект.`, project.id));
    rerender();
    event.target.value = "";
  };
  reader.readAsText(file, "utf-8");
}

function parseDxf(text) {
  const tokens = tokenizeDxf(text);
  const version = parseHeaderVersion(tokens);
  const blocks = {};
  const entities = [];
  const counts = {};
  const unsupported = {};

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.code !== "0" || token.value !== "SECTION") continue;
    const nameToken = tokens[index + 1];
    if (!nameToken || nameToken.code !== "2") continue;
    const sectionName = nameToken.value;
    if (sectionName === "BLOCKS") {
      const parsed = parseBlocksSection(tokens, index + 2, counts, unsupported);
      Object.assign(blocks, parsed.blocks);
      index = parsed.nextIndex - 1;
      continue;
    }
    if (sectionName === "ENTITIES") {
      const parsed = parseEntitiesSection(tokens, index + 2, counts, unsupported);
      entities.push(...parsed.entities);
      index = parsed.nextIndex - 1;
    }
  }

  const preview = buildPreview(entities, blocks);
  return {
    version,
    entities: counts,
    total: Object.values(counts).reduce((sum, value) => sum + value, 0),
    unsupported,
    bounds: preview.bounds,
    preview,
  };
}

function autoPoints(meta) {
  const width = meta.bounds?.width || 120;
  const height = meta.bounds?.height || 80;
  const circleNominal = meta.entities.CIRCLE ? round(Math.max(meta.entities.CIRCLE * 2, 1)) : 10;
  const hasArc = (meta.entities.ARC || 0) > 0;
  return [
    makePoint(1, "Габарит X", "Линейный", round(width), 0.05, -0.05, null),
    makePoint(2, "Габарит Y", "Линейный", round(height), 0.05, -0.05, null),
    makePoint(3, "Отверстие D1", "Диаметр", circleNominal, 0.02, -0.02, null),
    makePoint(4, hasArc ? "Радиус R1" : "Базовый размер", hasArc ? "Радиус" : "Линейный", hasArc ? 3 : round(width / 2), 0.01, -0.01, null),
  ];
}

function donutChart(summary) {
  const data = [
    ["#10b981", summary.ok],
    ["#f59e0b", summary.warn],
    ["#ef4444", summary.bad],
    ["#cbd5e1", Math.max(summary.total - summary.measured, 0)],
  ];
  const total = Math.max(data.reduce((sum, [, value]) => sum + value, 0), 1);
  let offset = 0;
  const r = 72;
  const len = 2 * Math.PI * r;
  return `
    <svg viewBox="0 0 420 260">
      <g transform="translate(30 24)">
        <circle cx="90" cy="90" r="${r}" fill="none" stroke="rgba(148,163,184,.18)" stroke-width="20"></circle>
        ${data.map(([color, value]) => {
          const part = (value / total) * len;
          const svg = `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${color}" stroke-width="20" stroke-dasharray="${part} ${len - part}" stroke-dashoffset="${-offset}"></circle>`;
          offset += part;
          return svg;
        }).join("")}
        <circle cx="90" cy="90" r="48" fill="white"></circle>
        <text x="90" y="86" text-anchor="middle" font-size="26" fill="#0f172a">${summary.conformance}%</text>
        <text x="90" y="108" text-anchor="middle" font-size="12" fill="#64748b">в допуске</text>
      </g>
      <g transform="translate(230 40)" font-size="13">
        <text x="0" y="12" fill="#0f172a">Норма: ${summary.ok}</text>
        <text x="0" y="44" fill="#0f172a">Внимание: ${summary.warn}</text>
        <text x="0" y="76" fill="#0f172a">Брак: ${summary.bad}</text>
        <text x="0" y="108" fill="#0f172a">Нет данных: ${Math.max(summary.total - summary.measured, 0)}</text>
      </g>
    </svg>
  `;
}

function deviationChart(points, options = {}) {
  const rows = points.map((point) => decoratePoint(point, options)).filter((point) => point.measured !== null);
  if (!rows.length) return `<div class="empty-state">Введите замеры, чтобы появился график.</div>`;
  const max = Math.max(...rows.map((row) => Math.abs(row.deviation)), 0.001);
  const width = 360;
  const step = 50;
  return `
    <svg viewBox="0 0 ${width} 180" style="width:100%;height:180px;display:block">
      <line x1="20" y1="20" x2="20" y2="160" stroke="#cbd5e1" stroke-width="2"></line>
      <line x1="20" y1="90" x2="${width - 20}" y2="90" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="4 4"></line>
      ${rows.map((row, index) => {
        const x = 35 + index * step;
        const height = Math.max((Math.abs(row.deviation) / max) * 55, 4);
        const y = row.deviation >= 0 ? 90 - height : 90;
        const color = row.status === "Брак" ? "#ef4444" : row.status === "Внимание" ? "#f59e0b" : "#10b981";
        return `<rect x="${x}" y="${y}" width="26" height="${height}" rx="8" fill="${color}"></rect><text x="${x + 13}" y="174" font-size="10" text-anchor="middle" fill="#64748b">${row.order}</text>`;
      }).join("")}
    </svg>
  `;
}

function trendChart(project) {
  if (!project.sessions.length) return `<div class="empty-state">Сохраните хотя бы одну сессию.</div>`;
  const points = project.sessions.map((session, index) => {
    const stat = summarizeProject({ points: session.points });
    return { x: 40 + index * (project.sessions.length > 1 ? 720 / (project.sessions.length - 1) : 0), y: 240 - stat.conformance * 2, label: stat.conformance };
  });
  return `
    <svg viewBox="0 0 840 280">
      <line x1="30" y1="30" x2="30" y2="240" stroke="#cbd5e1" stroke-width="2"></line>
      <line x1="30" y1="240" x2="810" y2="240" stroke="#cbd5e1" stroke-width="2"></line>
      <polyline fill="none" stroke="#0f766e" stroke-width="4" points="${points.map((point) => `${point.x},${point.y}`).join(" ")}"></polyline>
      ${points.map((point) => `<circle cx="${point.x}" cy="${point.y}" r="6" fill="#0f766e"></circle><text x="${point.x}" y="${point.y - 12}" font-size="11" text-anchor="middle" fill="#0f172a">${point.label}%</text>`).join("")}
    </svg>
  `;
}

function renderDxfPreview(project) {
  const preview = project.dxfMeta?.preview;
  const bounds = project.dxfMeta?.bounds || calculateBoundsFromPreview(preview);
  if (!preview?.paths?.length || !bounds) {
    return `
      <div style="position:absolute;inset:0;display:grid;place-items:center;color:#cbd5e1;text-align:center;padding:24px;">
        <div>
          <div style="font-size:18px;font-weight:700;">DXF не содержит поддерживаемой геометрии</div>
          <div style="margin-top:8px;font-size:13px;opacity:.78;">Сейчас отображаются LINE, CIRCLE, ARC, LWPOLYLINE, POLYLINE, ELLIPSE, SPLINE и INSERT c BLOCKS.</div>
        </div>
      </div>
    `;
  }

  const padding = getPreviewPadding(bounds);
  const viewWidth = bounds.width + padding * 2 || 100;
  const viewHeight = bounds.height + padding * 2 || 100;
  const strokeWidth = Math.max(Math.max(bounds.width, bounds.height) / 420, 0.6);
  const grid = buildPreviewGrid(bounds, padding);
  const overlays = renderPreviewOverlayWithArrows(project, bounds, padding, viewWidth, viewHeight);

  const pathMarkup = preview.paths.map((path) => {
    const d = path.points.map((point, index) => {
      const x = point.x - bounds.minX + padding;
      const y = bounds.maxY - point.y + padding;
      return `${index === 0 ? "M" : "L"} ${formatSvgNumber(x)} ${formatSvgNumber(y)}`;
    }).join(" ");
    return `<path d="${d}${path.closed ? " Z" : ""}" fill="none" stroke="#bfe8df" stroke-width="${formatSvgNumber(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"></path>`;
  }).join("");

  return `
    <svg viewBox="0 0 ${formatSvgNumber(viewWidth)} ${formatSvgNumber(viewHeight)}" style="position:absolute;inset:0;width:100%;height:100%;">
      <rect x="0" y="0" width="${formatSvgNumber(viewWidth)}" height="${formatSvgNumber(viewHeight)}" fill="url(#dxf-bg)"></rect>
      <defs>
        <linearGradient id="dxf-bg" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="rgba(2,16,29,0.25)"></stop>
          <stop offset="100%" stop-color="rgba(2,16,29,0.05)"></stop>
        </linearGradient>
      </defs>
      ${grid}
      ${pathMarkup}
    </svg>
    ${overlays}
  `;
}

function renderPreviewOverlay(project, bounds, padding, viewWidth, viewHeight) {
  const anchors = buildPointAnchors(project, bounds, padding, viewWidth, viewHeight);
  if (!anchors.length) return "";
  return `
    <div class="dxf-overlay" data-dxf-overlay>
      ${anchors.map((anchor, index) => {
        const decorated = decoratePoint(anchor.point);
        const isMarkerActive = anchor.point.id === state.activePointId;
        const isLabelOpen = anchor.point.id === state.openLabelPointId;
        const tag = offsetLabel(anchor.position, index);
        const tagStyle = [
          `left:${tag.left}%`,
          `top:${tag.top}%`,
          `font-size:${decorated.labelSize}px`,
          `padding:${Math.max(Math.round(decorated.labelSize * 0.66), 8)}px ${Math.max(Math.round(decorated.labelSize * 1.05), 12)}px`,
          `max-width:${Math.max(Math.round(decorated.labelSize * 17), 180)}px`,
          `gap:${Math.max(Math.round(decorated.labelSize * 0.5), 6)}px`,
        ].join(";");
        return `
          <button
            type="button"
            class="dxf-marker ${markerStatusClass(decorated.status)} ${isMarkerActive ? "is-active" : ""}"
            style="left:${anchor.position.left}%;top:${anchor.position.top}%;width:${decorated.markerSize}px;height:${decorated.markerSize}px;font-size:${Math.max(Math.round(decorated.markerSize * 0.36), 12)}px"
            data-action="select-point"
            data-point="${anchor.point.id}"
            data-drag-point="${anchor.point.id}"
            data-point-index="${index}"
            title="${escapeHtml(`№${anchor.point.order} · ${anchor.point.name}`)}"
          >
            <span>${anchor.point.order}</span>
          </button>
          <button
            type="button"
            class="dxf-tag ${isLabelOpen ? "is-active" : ""}"
            style="${tagStyle}"
            data-action="select-point"
            data-point="${anchor.point.id}"
            data-drag-point="${anchor.point.id}"
            data-point-index="${index}"
          >
            <strong>№${anchor.point.order}</strong>
            <span>${escapeHtml(anchor.point.name)}</span>
            ${renderPointFlags(decorated, "overlay")}
          </button>
        `;
      }).join("")}
    </div>
  `;
}

function buildPointAnchors(project, bounds, padding, viewWidth, viewHeight) {
  const previewPoints = project.dxfMeta?.preview?.paths?.flatMap((path) => path.points) || [];
  const usable = previewPoints.filter((point, index) => index % Math.max(Math.floor(previewPoints.length / Math.max(project.points.length * 4, 1)), 1) === 0);
  return project.points.map((point, index) => {
    const source = usable.length
      ? usable[Math.min(usable.length - 1, Math.floor((index + 0.5) * usable.length / Math.max(project.points.length, 1)))]
      : fallbackAnchor(index, project.points.length, bounds);
    const anchor = source || fallbackAnchor(index, project.points.length, bounds);
    return {
      point,
      position: getPointOverlayPosition(project, point.id) || projectToPreviewPosition(anchor, bounds, padding, viewWidth, viewHeight),
    };
  });
}

function getPointOverlayPosition(project, pointId) {
  const position = project?.pointPositions?.[pointId];
  if (!position) return null;
  const left = Number(position.left);
  const top = Number(position.top);
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
  return {
    left: clamp(left, 4, 96),
    top: clamp(top, 4, 96),
  };
}

function setPointOverlayPosition(project, pointId, left, top) {
  if (!project.pointPositions) project.pointPositions = {};
  project.pointPositions[pointId] = {
    left: clamp(left, 4, 96),
    top: clamp(top, 4, 96),
  };
}

function syncOverlayPointPosition(overlay, pointId, position) {
  if (!overlay || !position) return;
  overlay.querySelectorAll(`[data-drag-point="${pointId}"]`).forEach((node) => {
    const index = Number(node.dataset.pointIndex || 0);
    const nextPosition = node.classList.contains("dxf-tag") ? offsetLabel(position, index) : position;
    node.style.left = `${nextPosition.left}%`;
    node.style.top = `${nextPosition.top}%`;
  });
}

function setOverlayActivePoint(overlay, pointId) {
  if (!overlay) return;
  overlay.querySelectorAll(".dxf-marker").forEach((node) => {
    node.classList.toggle("is-active", node.dataset.point === state.activePointId);
  });
  overlay.querySelectorAll(".dxf-tag").forEach((node) => {
    node.classList.toggle("is-active", node.dataset.point === state.openLabelPointId);
  });
}

function renderPreviewOverlayWithArrows(project, bounds, padding, viewWidth, viewHeight) {
  const anchors = buildPointAnchorsWithArrows(project, bounds, padding, viewWidth, viewHeight);
  if (!anchors.length) return "";
  return `
    <div class="dxf-overlay" data-dxf-overlay>
      <svg class="dxf-leaders" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <marker id="dxf-arrow-head" markerWidth="6" markerHeight="6" refX="5.1" refY="3" orient="auto" markerUnits="strokeWidth">
            <path d="M 0 0 L 6 3 L 0 6 z" fill="context-stroke"></path>
          </marker>
        </defs>
        ${anchors.map((anchor) => {
          const decorated = decoratePoint(anchor.point);
          return `
            <line
              class="dxf-arrow-line ${markerStatusClass(decorated.status)} ${anchor.point.id === state.openLabelPointId ? "is-active" : ""}"
              x1="${formatSvgNumber(anchor.position.left)}"
              y1="${formatSvgNumber(anchor.position.top)}"
              x2="${formatSvgNumber(anchor.target.left)}"
              y2="${formatSvgNumber(anchor.target.top)}"
              data-point="${anchor.point.id}"
              marker-end="url(#dxf-arrow-head)"
            ></line>
          `;
        }).join("")}
      </svg>
      ${anchors.map((anchor, index) => {
        const decorated = decoratePoint(anchor.point);
        const isMarkerActive = anchor.point.id === state.activePointId;
        const isLabelOpen = anchor.point.id === state.openLabelPointId;
        const tag = offsetLabel(anchor.position, index);
        const tagStyle = [
          `left:${tag.left}%`,
          `top:${tag.top}%`,
          `font-size:${decorated.labelSize}px`,
          `padding:${Math.max(Math.round(decorated.labelSize * 0.66), 8)}px ${Math.max(Math.round(decorated.labelSize * 1.05), 12)}px`,
          `max-width:${Math.max(Math.round(decorated.labelSize * 17), 180)}px`,
          `gap:${Math.max(Math.round(decorated.labelSize * 0.5), 6)}px`,
        ].join(";");
        const anchorAttrs = `data-base-left="${formatSvgNumber(anchor.anchorPosition.left)}" data-base-top="${formatSvgNumber(anchor.anchorPosition.top)}" data-point-total="${anchors.length}"`;
        return `
          <button
            type="button"
            class="dxf-marker ${markerStatusClass(decorated.status)} ${isMarkerActive ? "is-active" : ""}"
            style="left:${anchor.position.left}%;top:${anchor.position.top}%;width:${decorated.markerSize}px;height:${decorated.markerSize}px;font-size:${Math.max(Math.round(decorated.markerSize * 0.36), 12)}px"
            data-action="select-point"
            data-point="${anchor.point.id}"
            data-drag-point="${anchor.point.id}"
            data-point-index="${index}"
            ${anchorAttrs}
            title="${escapeHtml(`№${anchor.point.order} · ${anchor.point.name}`)}"
          >
            <span>${anchor.point.order}</span>
          </button>
          <button
            type="button"
            class="dxf-arrow-handle ${isLabelOpen ? "is-active" : ""}"
            style="left:${anchor.target.left}%;top:${anchor.target.top}%"
            data-action="select-point"
            data-point="${anchor.point.id}"
            data-drag-arrow="${anchor.point.id}"
            data-point-index="${index}"
            ${anchorAttrs}
            title="${escapeHtml(`Стрелка для ${anchor.point.name}`)}"
          ></button>
          <button
            type="button"
            class="dxf-tag ${isLabelOpen ? "is-active" : ""}"
            style="${tagStyle}"
            data-action="select-point"
            data-point="${anchor.point.id}"
            data-drag-point="${anchor.point.id}"
            data-point-index="${index}"
            ${anchorAttrs}
          >
            <strong>№${anchor.point.order}</strong>
            <span>${escapeHtml(anchor.point.name)}</span>
            ${renderPointFlags(decorated, "overlay")}
          </button>
        `;
      }).join("")}
    </div>
  `;
}

function buildPointAnchorsWithArrows(project, bounds, padding, viewWidth, viewHeight) {
  const previewPoints = project.dxfMeta?.preview?.paths?.flatMap((path) => path.points) || [];
  const usable = previewPoints.filter((point, index) => index % Math.max(Math.floor(previewPoints.length / Math.max(project.points.length * 4, 1)), 1) === 0);
  return project.points.map((point, index) => {
    const source = usable.length
      ? usable[Math.min(usable.length - 1, Math.floor((index + 0.5) * usable.length / Math.max(project.points.length, 1)))]
      : fallbackAnchor(index, project.points.length, bounds);
    const anchor = source || fallbackAnchor(index, project.points.length, bounds);
    const anchorPosition = projectToPreviewPosition(anchor, bounds, padding, viewWidth, viewHeight);
    return {
      point,
      anchorPosition,
      position: getPointOverlayPosition(project, point.id) || defaultPointOverlayPosition(anchorPosition, index, project.points.length),
      target: getPointTargetPosition(project, point.id) || anchorPosition,
    };
  });
}

function getPointTargetPosition(project, pointId) {
  const position = project?.pointTargets?.[pointId];
  if (!position) return null;
  const left = Number(position.left);
  const top = Number(position.top);
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
  return {
    left: clamp(left, 4, 96),
    top: clamp(top, 4, 96),
  };
}

function setPointTargetPosition(project, pointId, left, top) {
  if (!project.pointTargets) project.pointTargets = {};
  project.pointTargets[pointId] = {
    left: clamp(left, 4, 96),
    top: clamp(top, 4, 96),
  };
}

function syncOverlayPointGeometry(overlay, project, pointId) {
  if (!overlay || !project) return;

  const markerNode = overlay.querySelector(`.dxf-marker[data-point="${pointId}"]`);
  if (!markerNode) return;

  const index = Number(markerNode.dataset.pointIndex || 0);
  const total = Math.max(Number(markerNode.dataset.pointTotal || project.points.length || 1), 1);
  const anchorPosition = {
    left: clamp(Number(markerNode.dataset.baseLeft), 4, 96),
    top: clamp(Number(markerNode.dataset.baseTop), 4, 96),
  };
  const markerPosition = getPointOverlayPosition(project, pointId) || defaultPointOverlayPosition(anchorPosition, index, total);
  const targetPosition = getPointTargetPosition(project, pointId) || anchorPosition;
  const tagPosition = offsetLabel(markerPosition, index);

  markerNode.style.left = `${markerPosition.left}%`;
  markerNode.style.top = `${markerPosition.top}%`;

  const tagNode = overlay.querySelector(`.dxf-tag[data-point="${pointId}"]`);
  if (tagNode) {
    tagNode.style.left = `${tagPosition.left}%`;
    tagNode.style.top = `${tagPosition.top}%`;
  }

  const handleNode = overlay.querySelector(`.dxf-arrow-handle[data-point="${pointId}"]`);
  if (handleNode) {
    handleNode.style.left = `${targetPosition.left}%`;
    handleNode.style.top = `${targetPosition.top}%`;
  }

  const lineNode = overlay.querySelector(`.dxf-arrow-line[data-point="${pointId}"]`);
  if (lineNode) {
    lineNode.setAttribute("x1", formatSvgNumber(markerPosition.left));
    lineNode.setAttribute("y1", formatSvgNumber(markerPosition.top));
    lineNode.setAttribute("x2", formatSvgNumber(targetPosition.left));
    lineNode.setAttribute("y2", formatSvgNumber(targetPosition.top));
  }
}

function syncOverlayActiveState(overlay) {
  if (!overlay) return;
  overlay.querySelectorAll(".dxf-marker").forEach((node) => {
    node.classList.toggle("is-active", node.dataset.point === state.activePointId);
  });
  overlay.querySelectorAll(".dxf-tag").forEach((node) => {
    node.classList.toggle("is-active", node.dataset.point === state.openLabelPointId);
  });
  overlay.querySelectorAll(".dxf-arrow-line").forEach((node) => {
    node.classList.toggle("is-active", node.dataset.point === state.openLabelPointId);
  });
  overlay.querySelectorAll(".dxf-arrow-handle").forEach((node) => {
    node.classList.toggle("is-active", node.dataset.point === state.openLabelPointId);
  });
}

function fallbackAnchor(index, total, bounds) {
  const safeTotal = Math.max(total, 1);
  const t = index / safeTotal;
  const perimeter = [
    { x: bounds.minX + bounds.width * 0.2, y: bounds.maxY },
    { x: bounds.maxX, y: bounds.maxY - bounds.height * 0.2 },
    { x: bounds.maxX - bounds.width * 0.2, y: bounds.minY },
    { x: bounds.minX, y: bounds.minY + bounds.height * 0.2 },
  ];
  return perimeter[index % perimeter.length] || { x: bounds.minX + bounds.width * t, y: bounds.maxY - bounds.height * t };
}

function projectToPreviewPosition(point, bounds, padding, viewWidth, viewHeight) {
  const x = point.x - bounds.minX + padding;
  const y = bounds.maxY - point.y + padding;
  return {
    left: clamp((x / viewWidth) * 100, 4, 96),
    top: clamp((y / viewHeight) * 100, 4, 96),
  };
}

function getPreviewPadding(bounds) {
  return Math.max(Math.max(bounds?.width || 0, bounds?.height || 0) * 0.08, 8);
}

function offsetLabel(position, index) {
  const horizontal = position.left > 72 ? -16 : 4;
  const vertical = index % 2 === 0 ? -6 : 4;
  return {
    left: clamp(position.left + horizontal, 3, 82),
    top: clamp(position.top + vertical, 4, 92),
  };
}

function defaultPointOverlayPosition(anchorPosition, index, total) {
  const safeTotal = Math.max(total, 1);
  const angle = index * 2.399963229728653;
  const distance = 5.8 + (index % 4) * 1.6 + Math.min(safeTotal / 18, 2.4);
  return {
    left: clamp(anchorPosition.left + Math.cos(angle) * distance, 6, 94),
    top: clamp(anchorPosition.top + Math.sin(angle) * distance, 6, 94),
  };
}

function markerStatusClass(status) {
  if (status === "Норма") return "is-ok";
  if (status === "Внимание") return "is-warn";
  if (status === "Брак") return "is-bad";
  if (status === "Черновик") return "is-pending";
  return "is-empty";
}

function tokenizeDxf(text) {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const tokens = [];
  for (let index = 0; index < lines.length - 1; index += 2) {
    tokens.push({
      code: String(lines[index] || "").trim(),
      value: String(lines[index + 1] || "").trim(),
    });
  }
  return tokens;
}

function parseHeaderVersion(tokens) {
  for (let index = 0; index < tokens.length - 1; index += 1) {
    if (tokens[index].code === "9" && tokens[index].value === "$ACADVER") {
      return tokens[index + 1]?.value || "Не определена";
    }
  }
  return "Не определена";
}

function parseBlocksSection(tokens, startIndex, counts, unsupported) {
  const blocks = {};
  let index = startIndex;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token.code === "0" && token.value === "ENDSEC") {
      return { blocks, nextIndex: index + 1 };
    }
    if (token.code === "0" && token.value === "BLOCK") {
      const parsed = parseBlock(tokens, index + 1, counts, unsupported);
      if (parsed.block.name) blocks[parsed.block.name] = parsed.block;
      index = parsed.nextIndex;
      continue;
    }
    index += 1;
  }
  return { blocks, nextIndex: index };
}

function parseBlock(tokens, startIndex, counts, unsupported) {
  const header = collectFields(tokens, startIndex);
  const name = header.first["2"] || header.first["3"] || "";
  const base = { x: numToken(header.first["10"]), y: numToken(header.first["20"]) };
  const entities = [];
  let index = header.nextIndex;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token.code === "0" && token.value === "ENDBLK") {
      return { block: { name, base, entities }, nextIndex: consumeEntity(tokens, index + 1) };
    }
    if (token.code === "0") {
      const parsed = parseEntityAt(tokens, index, counts, unsupported);
      if (parsed.entity) entities.push(parsed.entity);
      index = parsed.nextIndex;
      continue;
    }
    index += 1;
  }
  return { block: { name, base, entities }, nextIndex: index };
}

function parseEntitiesSection(tokens, startIndex, counts, unsupported) {
  const entities = [];
  let index = startIndex;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token.code === "0" && token.value === "ENDSEC") {
      return { entities, nextIndex: index + 1 };
    }
    if (token.code === "0") {
      const parsed = parseEntityAt(tokens, index, counts, unsupported);
      if (parsed.entity) entities.push(parsed.entity);
      index = parsed.nextIndex;
      continue;
    }
    index += 1;
  }
  return { entities, nextIndex: index };
}

function parseEntityAt(tokens, index, counts, unsupported) {
  const type = tokens[index].value;
  const supportedTypes = new Set(["LINE", "CIRCLE", "ARC", "LWPOLYLINE", "POLYLINE", "ELLIPSE", "SPLINE", "INSERT"]);
  if (supportedTypes.has(type)) counts[type] = (counts[type] || 0) + 1;

  if (type === "LINE" || type === "CIRCLE" || type === "ARC" || type === "ELLIPSE" || type === "INSERT") {
    const fields = collectFields(tokens, index + 1);
    return { entity: mapSimpleEntity(type, fields.first), nextIndex: fields.nextIndex };
  }

  if (type === "LWPOLYLINE") {
    return parseLwPolyline(tokens, index + 1);
  }

  if (type === "POLYLINE") {
    return parsePolyline(tokens, index + 1, counts, unsupported);
  }

  if (type === "SPLINE") {
    return parseSpline(tokens, index + 1);
  }

  if (!["SECTION", "ENDSEC", "EOF", "BLOCK", "ENDBLK", "VERTEX", "SEQEND"].includes(type)) {
    unsupported[type] = (unsupported[type] || 0) + 1;
  }
  return { entity: null, nextIndex: consumeEntity(tokens, index + 1) };
}

function collectFields(tokens, startIndex) {
  const first = {};
  const all = {};
  let index = startIndex;
  while (index < tokens.length && tokens[index].code !== "0") {
    const { code, value } = tokens[index];
    if (!(code in first)) first[code] = value;
    if (!all[code]) all[code] = [];
    all[code].push(value);
    index += 1;
  }
  return { first, all, nextIndex: index };
}

function parseLwPolyline(tokens, startIndex) {
  const fields = collectFields(tokens, startIndex);
  const vertices = [];
  let current = null;
  for (let index = startIndex; index < fields.nextIndex; index += 1) {
    const token = tokens[index];
    if (token.code === "10") {
      current = { x: numToken(token.value), y: 0, bulge: 0 };
      vertices.push(current);
    } else if (token.code === "20" && current) {
      current.y = numToken(token.value);
    } else if (token.code === "42" && current) {
      current.bulge = numToken(token.value);
    }
  }
  return {
    entity: {
      type: "LWPOLYLINE",
      closed: (intToken(fields.first["70"]) & 1) === 1,
      vertices,
      layer: fields.first["8"] || "0",
    },
    nextIndex: fields.nextIndex,
  };
}

function parsePolyline(tokens, startIndex, counts, unsupported) {
  const header = collectFields(tokens, startIndex);
  const vertices = [];
  let index = header.nextIndex;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token.code !== "0") {
      index += 1;
      continue;
    }
    if (token.value === "VERTEX") {
      const fields = collectFields(tokens, index + 1);
      vertices.push({
        x: numToken(fields.first["10"]),
        y: numToken(fields.first["20"]),
        bulge: numToken(fields.first["42"]),
      });
      index = fields.nextIndex;
      continue;
    }
    if (token.value === "SEQEND") {
      return {
        entity: {
          type: "POLYLINE",
          closed: (intToken(header.first["70"]) & 1) === 1,
          vertices,
          layer: header.first["8"] || "0",
        },
        nextIndex: consumeEntity(tokens, index + 1),
      };
    }
    const parsed = parseEntityAt(tokens, index, counts, unsupported);
    index = parsed.nextIndex;
  }
  return {
    entity: {
      type: "POLYLINE",
      closed: (intToken(header.first["70"]) & 1) === 1,
      vertices,
      layer: header.first["8"] || "0",
    },
    nextIndex: index,
  };
}

function parseSpline(tokens, startIndex) {
  const fields = collectFields(tokens, startIndex);
  const controlXs = fields.all["10"] || [];
  const controlYs = fields.all["20"] || [];
  const fitXs = fields.all["11"] || [];
  const fitYs = fields.all["21"] || [];
  const rawXs = fitXs.length ? fitXs : controlXs;
  const rawYs = fitYs.length ? fitYs : controlYs;
  const points = rawXs.map((x, index) => ({ x: numToken(x), y: numToken(rawYs[index]) }));
  return {
    entity: {
      type: "SPLINE",
      points,
      layer: fields.first["8"] || "0",
    },
    nextIndex: fields.nextIndex,
  };
}

function mapSimpleEntity(type, fields) {
  if (type === "LINE") {
    return {
      type,
      layer: fields["8"] || "0",
      start: { x: numToken(fields["10"]), y: numToken(fields["20"]) },
      end: { x: numToken(fields["11"]), y: numToken(fields["21"]) },
    };
  }
  if (type === "CIRCLE") {
    return {
      type,
      layer: fields["8"] || "0",
      center: { x: numToken(fields["10"]), y: numToken(fields["20"]) },
      radius: Math.abs(numToken(fields["40"], 0)),
    };
  }
  if (type === "ARC") {
    return {
      type,
      layer: fields["8"] || "0",
      center: { x: numToken(fields["10"]), y: numToken(fields["20"]) },
      radius: Math.abs(numToken(fields["40"], 0)),
      startAngle: numToken(fields["50"], 0),
      endAngle: numToken(fields["51"], 0),
    };
  }
  if (type === "ELLIPSE") {
    return {
      type,
      layer: fields["8"] || "0",
      center: { x: numToken(fields["10"]), y: numToken(fields["20"]) },
      major: { x: numToken(fields["11"]), y: numToken(fields["21"]) },
      ratio: numToken(fields["40"], 1),
      startParam: numToken(fields["41"], 0),
      endParam: numToken(fields["42"], Math.PI * 2),
    };
  }
  if (type === "INSERT") {
    return {
      type,
      layer: fields["8"] || "0",
      name: fields["2"] || "",
      position: { x: numToken(fields["10"]), y: numToken(fields["20"]) },
      scaleX: numToken(fields["41"], 1),
      scaleY: numToken(fields["42"], 1),
      rotation: numToken(fields["50"], 0),
      columns: Math.max(intToken(fields["70"], 1), 1),
      rows: Math.max(intToken(fields["71"], 1), 1),
      columnSpacing: numToken(fields["44"], 0),
      rowSpacing: numToken(fields["45"], 0),
    };
  }
  return null;
}

function buildPreview(entities, blocks) {
  const paths = flattenEntities(entities, blocks, identityMatrix(), 0);
  const bounds = calculateBoundsFromPreview({ paths }) || { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };
  return { paths, bounds };
}

function flattenEntities(entities, blocks, matrix, depth) {
  if (depth > 6) return [];
  const paths = [];
  entities.forEach((entity) => {
    paths.push(...flattenEntity(entity, blocks, matrix, depth));
  });
  return paths.filter((path) => path.points.length > 1);
}

function flattenEntity(entity, blocks, matrix, depth) {
  if (!entity) return [];
  if (entity.type === "LINE") {
    return [{ points: [transformPoint(entity.start, matrix), transformPoint(entity.end, matrix)], closed: false }];
  }
  if (entity.type === "CIRCLE") {
    return [{ points: sampleCircle(entity.center, entity.radius, 64).map((point) => transformPoint(point, matrix)), closed: true }];
  }
  if (entity.type === "ARC") {
    return [{ points: sampleArc(entity.center, entity.radius, entity.startAngle, entity.endAngle, 48).map((point) => transformPoint(point, matrix)), closed: false }];
  }
  if (entity.type === "ELLIPSE") {
    return [{ points: sampleEllipse(entity, 64).map((point) => transformPoint(point, matrix)), closed: false }];
  }
  if (entity.type === "LWPOLYLINE" || entity.type === "POLYLINE") {
    const points = samplePolylineVertices(entity.vertices, entity.closed).map((point) => transformPoint(point, matrix));
    return points.length > 1 ? [{ points, closed: entity.closed }] : [];
  }
  if (entity.type === "SPLINE") {
    const points = entity.points.map((point) => transformPoint(point, matrix));
    return points.length > 1 ? [{ points, closed: false }] : [];
  }
  if (entity.type === "INSERT") {
    const block = blocks[entity.name];
    if (!block) return [];
    const insertPaths = [];
    for (let row = 0; row < entity.rows; row += 1) {
      for (let col = 0; col < entity.columns; col += 1) {
        const insertMatrix = multiplyMatrices(
          matrix,
          multiplyMatrices(
            translationMatrix(entity.position.x + col * entity.columnSpacing, entity.position.y + row * entity.rowSpacing),
            multiplyMatrices(
              rotationMatrix(entity.rotation),
              multiplyMatrices(
                scaleMatrix(entity.scaleX, entity.scaleY),
                translationMatrix(-block.base.x, -block.base.y)
              )
            )
          )
        );
        insertPaths.push(...flattenEntities(block.entities, blocks, insertMatrix, depth + 1));
      }
    }
    return insertPaths;
  }
  return [];
}

function sampleCircle(center, radius, segments) {
  const points = [];
  const count = Math.max(segments, 12);
  for (let index = 0; index < count; index += 1) {
    const angle = (Math.PI * 2 * index) / count;
    points.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  }
  return points;
}

function sampleArc(center, radius, startAngleDeg, endAngleDeg, segments) {
  let start = degToRad(startAngleDeg);
  let end = degToRad(endAngleDeg);
  if (end <= start) end += Math.PI * 2;
  const sweep = end - start;
  const count = Math.max(Math.ceil((segments * sweep) / (Math.PI * 2)), 8);
  const points = [];
  for (let index = 0; index <= count; index += 1) {
    const angle = start + (sweep * index) / count;
    points.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  }
  return points;
}

function sampleEllipse(entity, segments) {
  let start = entity.startParam;
  let end = entity.endParam;
  if (end <= start) end += Math.PI * 2;
  const major = entity.major;
  const minor = { x: -major.y * entity.ratio, y: major.x * entity.ratio };
  const points = [];
  for (let index = 0; index <= segments; index += 1) {
    const t = start + ((end - start) * index) / segments;
    points.push({
      x: entity.center.x + major.x * Math.cos(t) + minor.x * Math.sin(t),
      y: entity.center.y + major.y * Math.cos(t) + minor.y * Math.sin(t),
    });
  }
  return points;
}

function samplePolylineVertices(vertices, closed) {
  const points = [];
  const count = vertices.length;
  if (!count) return points;
  const segments = closed ? count : count - 1;
  for (let index = 0; index < segments; index += 1) {
    const current = vertices[index];
    const next = vertices[(index + 1) % count];
    const segmentPoints = Math.abs(current.bulge || 0) > 1e-9
      ? sampleBulgeSegment(current, next, current.bulge)
      : [current, next];
    segmentPoints.forEach((point, pointIndex) => {
      if (index > 0 && pointIndex === 0) return;
      points.push({ x: point.x, y: point.y });
    });
  }
  if (!closed && count === 1) points.push({ x: vertices[0].x, y: vertices[0].y });
  return points;
}

function sampleBulgeSegment(start, end, bulge) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const chord = Math.hypot(dx, dy);
  if (!chord || !bulge) return [start, end];
  const theta = 4 * Math.atan(bulge);
  const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const perp = { x: -dy / chord, y: dx / chord };
  const distanceToCenter = (chord * (1 - bulge * bulge)) / (4 * bulge);
  const center = {
    x: midpoint.x + perp.x * distanceToCenter,
    y: midpoint.y + perp.y * distanceToCenter,
  };
  const radius = Math.hypot(start.x - center.x, start.y - center.y);
  const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
  const steps = Math.max(Math.ceil(Math.abs(theta) / (Math.PI / 18)), 8);
  const points = [];
  for (let index = 0; index <= steps; index += 1) {
    const angle = startAngle + (theta * index) / steps;
    points.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  }
  return points;
}

function consumeEntity(tokens, startIndex) {
  let index = startIndex;
  while (index < tokens.length && tokens[index].code !== "0") index += 1;
  return index;
}

function buildPreviewGrid(bounds, padding) {
  const step = chooseGridStep(Math.max(bounds.width, bounds.height));
  const minX = Math.floor(bounds.minX / step) * step;
  const maxX = Math.ceil(bounds.maxX / step) * step;
  const minY = Math.floor(bounds.minY / step) * step;
  const maxY = Math.ceil(bounds.maxY / step) * step;
  const vertical = [];
  const horizontal = [];

  for (let x = minX; x <= maxX; x += step) {
    const svgX = x - bounds.minX + padding;
    vertical.push(`<line x1="${formatSvgNumber(svgX)}" y1="0" x2="${formatSvgNumber(svgX)}" y2="${formatSvgNumber(bounds.height + padding * 2)}" stroke="rgba(255,255,255,.05)" stroke-width=".6"></line>`);
  }
  for (let y = minY; y <= maxY; y += step) {
    const svgY = bounds.maxY - y + padding;
    horizontal.push(`<line x1="0" y1="${formatSvgNumber(svgY)}" x2="${formatSvgNumber(bounds.width + padding * 2)}" y2="${formatSvgNumber(svgY)}" stroke="rgba(255,255,255,.05)" stroke-width=".6"></line>`);
  }

  return `${vertical.join("")}${horizontal.join("")}`;
}

function chooseGridStep(size) {
  if (size <= 20) return 2;
  if (size <= 100) return 10;
  if (size <= 500) return 25;
  if (size <= 2000) return 100;
  return 250;
}

function calculateBoundsFromPreview(preview) {
  const points = preview?.paths?.flatMap((path) => path.points) || [];
  if (!points.length) return null;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  points.forEach((point) => {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  });
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(maxX - minX, 1),
    height: Math.max(maxY - minY, 1),
  };
}

function samplePreview(name) {
  if (/втулк/i.test(name)) {
    return {
      paths: [
        { points: sampleCircle({ x: 0, y: 0 }, 30, 48), closed: true },
        { points: sampleCircle({ x: 0, y: 0 }, 14, 48), closed: true },
        { points: [{ x: -30, y: 0 }, { x: 30, y: 0 }], closed: false },
        { points: [{ x: 0, y: -30 }, { x: 0, y: 30 }], closed: false },
      ],
    };
  }
  if (/фланец/i.test(name)) {
    return {
      paths: [
        { points: sampleCircle({ x: 0, y: 0 }, 52, 56), closed: true },
        { points: sampleCircle({ x: 0, y: 0 }, 20, 48), closed: true },
        { points: sampleCircle({ x: 0, y: 36 }, 4, 32), closed: true },
        { points: sampleCircle({ x: 34, y: 12 }, 4, 32), closed: true },
        { points: sampleCircle({ x: 20, y: -30 }, 4, 32), closed: true },
        { points: sampleCircle({ x: -20, y: -30 }, 4, 32), closed: true },
        { points: sampleCircle({ x: -34, y: 12 }, 4, 32), closed: true },
      ],
    };
  }
  return {
    paths: [
      { points: [{ x: 10, y: 10 }, { x: 110, y: 10 }, { x: 110, y: 70 }, { x: 10, y: 70 }], closed: true },
      { points: sampleCircle({ x: 35, y: 40 }, 8, 36), closed: true },
      { points: sampleCircle({ x: 85, y: 40 }, 8, 36), closed: true },
      { points: sampleArc({ x: 60, y: 40 }, 20, 215, 325, 18), closed: false },
    ],
  };
}

function samplePreviewBounds(name) {
  return calculateBoundsFromPreview(samplePreview(name)) || { minX: 0, minY: 0, maxX: 120, maxY: 80, width: 120, height: 80 };
}

function identityMatrix() {
  return [1, 0, 0, 1, 0, 0];
}

function translationMatrix(x, y) {
  return [1, 0, 0, 1, x, y];
}

function scaleMatrix(x, y) {
  return [x, 0, 0, y, 0, 0];
}

function rotationMatrix(angleDeg) {
  const angle = degToRad(angleDeg);
  return [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0];
}

function multiplyMatrices(first, second) {
  return [
    first[0] * second[0] + first[2] * second[1],
    first[1] * second[0] + first[3] * second[1],
    first[0] * second[2] + first[2] * second[3],
    first[1] * second[2] + first[3] * second[3],
    first[0] * second[4] + first[2] * second[5] + first[4],
    first[1] * second[4] + first[3] * second[5] + first[5],
  ];
}

function transformPoint(point, matrix) {
  return {
    x: matrix[0] * point.x + matrix[2] * point.y + matrix[4],
    y: matrix[1] * point.x + matrix[3] * point.y + matrix[5],
  };
}

function numToken(value, fallback = 0) {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function intToken(value, fallback = 0) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatSvgNumber(value) {
  return Number(value).toFixed(3);
}

function report(project) {
  const rows = project.points.map((point) => {
    const row = decoratePoint(point);
    return `<tr><td>${row.order}</td><td>${escapeHtml(row.name)}</td><td>${escapeHtml(pointFlagsSummary(row))}</td><td>${num(row.nominal)}</td><td>${row.measured === null ? "—" : num(row.measured)}</td><td>${row.deviation === null ? "—" : signed(row.deviation)}</td><td>${escapeHtml(row.status)}</td></tr>`;
  }).join("");
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><title>Отчет ${escapeHtml(project.name)}</title><style>body{font-family:Segoe UI,sans-serif;margin:40px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{padding:12px;border-bottom:1px solid #dbe4ee;text-align:left}th{background:#f8fafc}</style></head><body><h1>Карточка контроля: ${escapeHtml(project.name)}</h1><p>DXF: ${escapeHtml(project.dxf)} | Оператор: ${escapeHtml(state.settings.operator)} | Смена: ${escapeHtml(state.settings.shift)}</p><table><thead><tr><th>№</th><th>Размер</th><th>Флаги</th><th>Номинал</th><th>Измерено</th><th>Отклонение</th><th>Статус</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

function csv(project) {
  const header = "№;Размер;Тип;Флаги;Номинал;Измерено;Отклонение;Статус";
  const rows = project.points.map((point) => {
    const row = decoratePoint(point);
    return [row.order, row.name, row.type, pointFlagsSummary(row), num(row.nominal), row.measured === null ? "" : num(row.measured), row.deviation === null ? "" : signed(row.deviation), row.status].map(csvCell).join(";");
  });
  return `\uFEFF${header}\n${rows.join("\n")}`;
}

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function rerender(options = {}) {
  rerenderWithOptions(options);
}

function rerenderWithOptions(options = {}) {
  try {
    const snapshot = options.preserveFocus ? captureFocusSnapshot() : null;
    saveState();
    render();
    if (snapshot) restoreFocusSnapshot(snapshot);
  } catch (error) {
    console.error(error);
    showFatalError(error);
  }
}

function commitMeasurementDraft(pointId) {
  if (!(pointId in state.measurementDrafts)) return;
  const project = getProject();
  const point = project?.points.find((item) => item.id === pointId);
  if (!point) {
    delete state.measurementDrafts[pointId];
    return;
  }
  const raw = String(state.measurementDrafts[pointId] ?? "");
  if (raw.trim() === "") {
    point.measured = null;
    delete state.measurementDrafts[pointId];
    return;
  }
  if (isCompleteNumber(raw)) {
    point.measured = parseNum(raw);
    delete state.measurementDrafts[pointId];
  }
}

function commitAllMeasurementDrafts(project) {
  const invalid = [];
  Object.keys(state.measurementDrafts).forEach((pointId) => {
    const raw = String(state.measurementDrafts[pointId] ?? "");
    if (raw.trim() === "" || isCompleteNumber(raw)) {
      commitMeasurementDraft(pointId);
      return;
    }
    if (project?.points?.some((point) => point.id === pointId)) invalid.push(pointId);
  });
  return invalid;
}

function captureFocusSnapshot() {
  const active = document.activeElement;
  if (!active || !active.matches?.("[data-measured]")) return null;
  return {
    pointId: active.dataset.measured,
    start: active.selectionStart,
    end: active.selectionEnd,
  };
}

function restoreFocusSnapshot(snapshot) {
  const input = app.querySelector(`[data-measured="${snapshot.pointId}"]`);
  if (!input) return;
  restoringFocusPointId = snapshot.pointId;
  input.focus({ preventScroll: true });
  if (typeof snapshot.start === "number" && typeof input.setSelectionRange === "function") {
    input.setSelectionRange(snapshot.start, snapshot.end ?? snapshot.start);
  }
}

function summarizeBatchFromParts(project, parts) {
  const safeParts = Array.isArray(parts) ? parts : [];
  if (!safeParts.length) {
    return { total: 0, measured: 0, ok: 0, warn: 0, bad: 0, conformance: 0, parts: 0, completedParts: 0, rejectedParts: 0 };
  }

  const summaries = safeParts.map((part) => summarizeProject(project, { part, useDrafts: false }));
  const total = summaries.reduce((sum, item) => sum + item.total, 0);
  const measured = summaries.reduce((sum, item) => sum + item.measured, 0);
  const ok = summaries.reduce((sum, item) => sum + item.ok, 0);
  const warn = summaries.reduce((sum, item) => sum + item.warn, 0);
  const bad = summaries.reduce((sum, item) => sum + item.bad, 0);
  return {
    total,
    measured,
    ok,
    warn,
    bad,
    conformance: measured ? Math.round(((ok + warn) / measured) * 100) : 0,
    parts: safeParts.length,
    completedParts: summaries.filter((item) => item.measured === item.total).length,
    rejectedParts: summaries.filter((item) => item.bad > 0).length,
  };
}

function summarizeSession(session, project) {
  if (Array.isArray(session?.parts) && session.parts.length) {
    return summarizeBatchFromParts(project, session.parts);
  }
  if (Array.isArray(session?.points) && session.points.length) {
    return summarizeProject({ points: session.points }, { part: null, useDrafts: false });
  }
  return { total: 0, measured: 0, ok: 0, warn: 0, bad: 0, conformance: 0, parts: 0, completedParts: 0, rejectedParts: 0 };
}

function partStatus(summary) {
  if (summary.bad > 0) return "Р‘СЂР°Рє";
  if (summary.warn > 0) return "Р’РЅРёРјР°РЅРёРµ";
  if (summary.measured === 0) return "РќРµС‚ РґР°РЅРЅС‹С…";
  return "РќРѕСЂРјР°";
}

function partConformanceChart(project) {
  const parts = getProjectParts(project);
  if (!parts.length) return `<div class="empty-state">Р”РѕР±Р°РІСЊС‚Рµ С…РѕС‚СЏ Р±С‹ РѕРґРЅСѓ РґРµС‚Р°Р»СЊ РїР°СЂС‚РёРё.</div>`;

  const width = Math.max(420, parts.length * 84 + 40);
  const step = parts.length > 1 ? (width - 80) / (parts.length - 1) : 0;
  const bars = parts.map((part, index) => {
    const summary = summarizeProject(project, { part, useDrafts: part.id === state.activePartId });
    const x = 36 + index * step;
    const height = Math.max((summary.conformance / 100) * 150, 6);
    const y = 180 - height;
    const color = summary.bad > 0 ? "#ef4444" : summary.warn > 0 ? "#f59e0b" : "#10b981";
    return `
      <rect x="${x}" y="${y}" width="34" height="${height}" rx="12" fill="${color}"></rect>
      <text x="${x + 17}" y="${y - 8}" font-size="11" text-anchor="middle" fill="#0f172a">${summary.conformance}%</text>
      <text x="${x + 17}" y="198" font-size="10" text-anchor="middle" fill="#64748b">${index + 1}</text>
    `;
  }).join("");

  return `
    <svg viewBox="0 0 ${width} 210" style="width:100%;height:210px;display:block">
      <line x1="24" y1="180" x2="${width - 20}" y2="180" stroke="#cbd5e1" stroke-width="2"></line>
      ${bars}
    </svg>
  `;
}

function measurementsView(project) {
  const activePart = getActivePart(project);
  const partSummary = summarizeProject(project, { part: activePart });
  const batchSummary = summarizeBatch(project);
  const selected = getSelectedPoint(project) ? decoratePoint(getSelectedPoint(project), { project, part: activePart }) : null;
  const remaining = Math.max(partSummary.total - partSummary.measured, 0);
  return `
    <div class="measurements-layout">
      <div class="card measurements-hero">
        <div class="card-header"><div><h2 class="card-title">Р“Р»Р°РІРЅС‹Р№ РІРёРґ РёР·РјРµСЂРµРЅРёР№</h2><p class="card-subtitle">РўРµРїРµСЂСЊ РјРѕР¶РЅРѕ РІРµСЃС‚Рё РЅРµСЃРєРѕР»СЊРєРѕ РґРµС‚Р°Р»РµР№ РІ РѕРґРЅРѕР№ РїР°СЂС‚РёРё: РїРµСЂРµРєР»СЋС‡Р°Р№С‚Рµ РґРµС‚Р°Р»СЊ, РІРІРѕРґРёС‚Рµ Р·Р°РјРµСЂС‹ Рё СЃРѕС…СЂР°РЅСЏР№С‚Рµ РІСЃСЋ РїР°СЂС‚РёСЋ С†РµР»РёРєРѕРј.</p></div><span class="badge badge-accent">${batchSummary.parts} РґРµС‚Р°Р»РµР№ РІ РїР°СЂС‚РёРё</span></div>
        <div class="measurements-main">
          <div class="measurements-drawing">
            <div class="blueprint-stage is-large">
              <div class="blueprint-canvas is-large" data-preview-surface>
                ${renderDxfPreview(project)}
              </div>
            </div>
            <div class="measurements-legend">
              <span class="legend-pill"><span class="legend-dot is-ok"></span>РќРѕСЂРјР°</span>
              <span class="legend-pill"><span class="legend-dot is-warn"></span>Р’РЅРёРјР°РЅРёРµ</span>
              <span class="legend-pill"><span class="legend-dot is-bad"></span>Р‘СЂР°Рє</span>
              <span class="legend-pill"><span class="legend-dot is-empty"></span>РќРµС‚ РґР°РЅРЅС‹С…</span>
              <span class="legend-note">РџР°СЂС‚РёСЏ РѕР±С‰Р°СЏ, Р° Р·Р°РјРµСЂС‹ СЂР°Р·РґРµР»РµРЅС‹ РїРѕ РєР°Р¶РґРѕР№ РґРµС‚Р°Р»Рё.</span>
            </div>
          </div>
          <div class="measurements-side">
            <div class="info-box measurements-batch-panel">
              <div class="row-between"><strong>Р”РµС‚Р°Р»Рё РїР°СЂС‚РёРё</strong><span class="badge badge-neutral">${getProjectParts(project).length}</span></div>
              <div class="action-row">
                <button class="button button-primary" data-action="add-part">Р”РѕР±Р°РІРёС‚СЊ РґРµС‚Р°Р»СЊ</button>
                <button class="button button-danger" data-action="delete-part" data-point="${activePart?.id || ""}" ${getProjectParts(project).length <= 1 ? "disabled" : ""}>РЈРґР°Р»РёС‚СЊ</button>
              </div>
              <div class="list part-list">
                ${getProjectParts(project).map((part, index) => {
                  const summary = summarizeProject(project, { part, useDrafts: part.id === state.activePartId });
                  return `
                    <button class="alert-item ${part.id === state.activePartId ? "is-active-point" : ""}" data-part="${part.id}">
                      <div class="row-between"><strong>${escapeHtml(part.name)}</strong>${statusBadge(partStatus(summary))}</div>
                      <div class="muted-copy">Р”РµС‚Р°Р»СЊ ${index + 1} В· ${summary.measured}/${summary.total} Р·Р°РјРµСЂРѕРІ В· ${summary.conformance}%</div>
                    </button>
                  `;
                }).join("")}
              </div>
            </div>
            <div class="measurements-summary">
              <div class="meta-card is-accent-card"><div class="meta-label">РџР°СЂС‚РёСЏ</div><div class="meta-value">${batchSummary.measured} / ${batchSummary.total}</div></div>
              <div class="meta-card"><div class="meta-label">Р—Р°РІРµСЂС€РµРЅРѕ РґРµС‚Р°Р»РµР№</div><div class="meta-value">${batchSummary.completedParts}</div></div>
              <div class="meta-card"><div class="meta-label">Р”РµС‚Р°Р»РµР№ СЃ Р±СЂР°РєРѕРј</div><div class="meta-value">${batchSummary.rejectedParts}</div></div>
              <div class="meta-card"><div class="meta-label">РЎРѕРѕС‚РІРµС‚СЃС‚РІРёРµ РїР°СЂС‚РёРё</div><div class="meta-value">${batchSummary.conformance}%</div></div>
            </div>
            <div class="meta-grid measurements-meta">
              ${[
                ["РђРєС‚РёРІРЅР°СЏ РґРµС‚Р°Р»СЊ", activePart ? activePart.name : "вЂ”"],
                ["РђРєС‚РёРІРЅС‹Р№ СЂР°Р·РјРµСЂ", selected ? `в„–${selected.order} В· ${selected.name}` : "вЂ”"],
                ["РўРёРї", selected ? selected.type : "вЂ”"],
                ["Р¤Р»Р°РіРё", selected ? pointFlagsSummary(selected) : "вЂ”"],
                ["РќРѕРјРёРЅР°Р»", selected ? num(selected.nominal) : "вЂ”"],
                ["Р’РІРµРґРµРЅРѕ", selected ? (selected.rawMeasured || "вЂ”") : "вЂ”"],
                ["РћС‚РєР»РѕРЅРµРЅРёРµ", selected ? (selected.pendingInput ? "Р’РІРѕРґ..." : selected.deviation === null ? "вЂ”" : signed(selected.deviation)) : "вЂ”"],
                ["РЎС‚Р°С‚СѓСЃ", selected ? selected.status : "вЂ”"],
              ].map(([k, v]) => `<div class="meta-card ${k === "РђРєС‚РёРІРЅР°СЏ РґРµС‚Р°Р»СЊ" ? "is-accent-card" : ""}"><div class="meta-label">${escapeHtml(String(k))}</div><div class="meta-value">${escapeHtml(String(v))}</div></div>`).join("")}
            </div>
            <div class="measurements-summary">
              <div class="meta-card"><div class="meta-label">РџРѕ Р°РєС‚РёРІРЅРѕР№ РґРµС‚Р°Р»Рё</div><div class="meta-value">${partSummary.measured} / ${partSummary.total}</div></div>
              <div class="meta-card"><div class="meta-label">РќРѕСЂРјР°</div><div class="meta-value">${partSummary.ok}</div></div>
              <div class="meta-card"><div class="meta-label">Р’РЅРёРјР°РЅРёРµ</div><div class="meta-value">${partSummary.warn}</div></div>
              <div class="meta-card"><div class="meta-label">Р‘РµР· Р·Р°РјРµСЂР°</div><div class="meta-value">${remaining}</div></div>
            </div>
            <div class="action-row measurements-actions">
              <button class="button button-primary" data-action="save-session">РЎРѕС…СЂР°РЅРёС‚СЊ РїР°СЂС‚РёСЋ</button>
              <button class="button button-secondary" data-action="print-report">РџРµС‡Р°С‚СЊ</button>
              <button class="button button-secondary" data-action="reset-layout">РЎР±СЂРѕСЃРёС‚СЊ РјРµС‚РєРё</button>
            </div>
          </div>
        </div>
      </div>
      <div class="card measurements-table-card">
        <div class="card-header"><div><h2 class="card-title">Р›РёСЃС‚ РёР·РјРµСЂРµРЅРёР№</h2><p class="card-subtitle">Р—Р°РјРµСЂС‹ РёРґСѓС‚ РїРѕ Р°РєС‚РёРІРЅРѕР№ РґРµС‚Р°Р»Рё, РЅРѕ Р°РЅР°Р»РёС‚РёРєР° РЅРёР¶Рµ СѓР¶Рµ СЃС‡РёС‚Р°РµС‚ РІСЃСЋ РїР°СЂС‚РёСЋ.</p></div><span class="badge badge-neutral">${escapeHtml(activePart?.name || "Р”РµС‚Р°Р»СЊ")}</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>в„–</th><th>Р Р°Р·РјРµСЂ</th><th>РСЃС‚РёРЅРЅРѕРµ</th><th>РР·РјРµСЂРµРЅРѕ</th><th>РћС‚РєР»РѕРЅРµРЅРёРµ</th><th>РЎС‚Р°С‚СѓСЃ</th></tr></thead>
            <tbody>
              ${project.points.map((point) => {
                const row = decoratePoint(point, { project, part: activePart });
                return `<tr class="${row.id === state.activePointId ? "is-active-table-row" : ""}" data-point-target="${row.id}"><td>${row.order}</td><td><strong>${escapeHtml(row.name)}</strong><div class="hint">${escapeHtml(row.type)}</div>${renderPointFlags(row, "table")}</td><td>${num(row.nominal)}</td><td><input class="number-input ${row.id === state.activePointId ? "is-active-input" : ""}" step="0.001" data-measured="${row.id}" value="${escapeHtml(row.rawMeasured)}" /></td><td>${row.pendingInput ? "Р’РІРѕРґ..." : row.deviation === null ? "вЂ”" : signed(row.deviation)}</td><td>${statusBadge(row.status)}</td></tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function analyticsView(project) {
  const batchSummary = summarizeBatch(project);
  const activePart = getActivePart(project);
  const activeSummary = summarizeProject(project, { part: activePart });
  return `
    <div class="stack">
      <div class="chart-grid">
        <div class="card chart-box">
          <div class="card-header"><div><h2 class="card-title">РџР°СЂС‚РёСЏ: СЃС‚Р°С‚СѓСЃС‹</h2><p class="card-subtitle">РЎРІРѕРґРЅР°СЏ Р°РЅР°Р»РёС‚РёРєР° РїРѕ РІСЃРµРј РґРµС‚Р°Р»СЏРј РІ С‚РµРєСѓС‰РµР№ РїР°СЂС‚РёРё.</p></div><span class="badge badge-neutral">${batchSummary.parts} РґРµС‚Р°Р»РµР№</span></div>
          ${donutChart(batchSummary)}
        </div>
        <div class="card chart-box">
          <div class="card-header"><div><h2 class="card-title">РЎРѕРѕС‚РІРµС‚СЃС‚РІРёРµ РїРѕ РґРµС‚Р°Р»СЏРј</h2><p class="card-subtitle">РљР°Р¶РґР°СЏ РєРѕР»РѕРЅРєР° вЂ” РѕС‚РґРµР»СЊРЅР°СЏ РґРµС‚Р°Р»СЊ РїР°СЂС‚РёРё.</p></div><span class="badge badge-accent">${batchSummary.completedParts} Р·Р°РІРµСЂС€РµРЅРѕ</span></div>
          ${partConformanceChart(project)}
        </div>
      </div>
      <div class="card chart-box">
        <div class="card-header"><div><h2 class="card-title">РўСЂРµРЅРґ РїРѕ СЃРѕС…СЂР°РЅРµРЅРёСЏРј</h2><p class="card-subtitle">РљР°Р¶РґРѕРµ СЃРѕС…СЂР°РЅРµРЅРёРµ С„РёРєСЃРёСЂСѓРµС‚ РІСЃСЋ РїР°СЂС‚РёСЋ, Р° РЅРµ РѕРґРЅСѓ РґРµС‚Р°Р»СЊ.</p></div><span class="badge badge-neutral">${project.sessions.length} СЃРѕС…СЂР°РЅРµРЅРёР№</span></div>
        ${trendChart(project)}
      </div>
      <div class="card chart-box">
        <div class="card-header"><div><h2 class="card-title">РћС‚РєР»РѕРЅРµРЅРёСЏ Р°РєС‚РёРІРЅРѕР№ РґРµС‚Р°Р»Рё</h2><p class="card-subtitle">РўРµРєСѓС‰Р°СЏ РґРµС‚Р°Р»СЊ РїР°СЂС‚РёРё: ${escapeHtml(activePart?.name || "вЂ”")}.</p></div><span class="badge badge-accent">${activeSummary.conformance}%</span></div>
        ${deviationChart(project.points, { project, part: activePart })}
      </div>
    </div>
  `;
}

function reportsView(project) {
  const batchSummary = summarizeBatch(project);
  return `
    <div class="stack">
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">РћС‚С‡РµС‚С‹ Рё РІС‹РіСЂСѓР·РєР°</h2><p class="card-subtitle">Р­РєСЃРїРѕСЂС‚ С‚РµРїРµСЂСЊ СѓС‡РёС‚С‹РІР°РµС‚ РІСЃСЋ РїР°СЂС‚РёСЋ РґРµС‚Р°Р»РµР№.</p></div><span class="badge badge-accent">Р­РєСЃРїРѕСЂС‚</span></div>
        <div class="report-preview">
          <div class="row-between"><strong>РџСЂРѕРµРєС‚</strong><span>${escapeHtml(project.name)}</span></div>
          <div class="row-between"><strong>DXF</strong><span>${escapeHtml(project.dxf)}</span></div>
          <div class="row-between"><strong>Р”РµС‚Р°Р»РµР№ РІ РїР°СЂС‚РёРё</strong><span>${batchSummary.parts}</span></div>
          <div class="row-between"><strong>Р—Р°РІРµСЂС€РµРЅРѕ</strong><span>${batchSummary.completedParts}</span></div>
          <div class="row-between"><strong>РЎРѕРѕС‚РІРµС‚СЃС‚РІРёРµ РїР°СЂС‚РёРё</strong><span>${batchSummary.conformance}%</span></div>
          <div class="row-between"><strong>РЎРѕС…СЂР°РЅРµРЅРёР№</strong><span>${project.sessions.length}</span></div>
        </div>
        <div class="action-row" style="margin-top:16px">
          <button class="button button-primary" data-action="download-report">РЎРєР°С‡Р°С‚СЊ HTML-РѕС‚С‡РµС‚</button>
          <button class="button button-secondary" data-action="export-csv">РЎРєР°С‡Р°С‚СЊ CSV</button>
          <button class="button button-secondary" data-action="export-json">РЎРєР°С‡Р°С‚СЊ JSON</button>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">РўРµРєСѓС‰Р°СЏ РїР°СЂС‚РёСЏ</h2><p class="card-subtitle">РџРѕ РєР°Р¶РґРѕР№ РґРµС‚Р°Р»Рё РІРёРґРЅРѕ Р·Р°РїРѕР»РЅРµРЅРёРµ Рё СЃС‚Р°С‚СѓСЃ.</p></div></div>
        <div class="timeline">
          ${getProjectParts(project).map((part, index) => {
            const summary = summarizeProject(project, { part, useDrafts: part.id === state.activePartId });
            return `<div class="timeline-item"><div class="row-between"><strong>${escapeHtml(part.name)}</strong><small>Р”РµС‚Р°Р»СЊ ${index + 1}</small></div><div>${summary.measured}/${summary.total} Р·Р°РјРµСЂРѕРІ В· ${summary.conformance}% В· ${escapeHtml(partStatus(summary))}</div></div>`;
          }).join("")}
        </div>
      </div>
      <div class="card">
        <div class="card-header"><div><h2 class="card-title">РџРѕСЃР»РµРґРЅРёРµ СЃРѕС…СЂР°РЅРµРЅРёСЏ</h2><p class="card-subtitle">РСЃС‚РѕСЂРёСЏ РїР°СЂС‚РёР№, РєРѕС‚РѕСЂС‹Рµ СѓР¶Рµ Р±С‹Р»Рё Р·Р°С„РёРєСЃРёСЂРѕРІР°РЅС‹.</p></div></div>
        <div class="timeline">
          ${project.sessions.slice().reverse().map((session) => {
            const summary = summarizeSession(session, project);
            const detailsCount = Array.isArray(session.parts) ? session.parts.length : (session.points?.length ? 1 : 0);
            return `<div class="timeline-item"><div class="row-between"><strong>${escapeHtml(formatDateTime(session.at))}</strong><small>${detailsCount} РґРµС‚Р°Р»РµР№</small></div><div>${escapeHtml(session.note || "Р‘РµР· РєРѕРјРјРµРЅС‚Р°СЂРёСЏ")} В· ${summary.conformance}%</div></div>`;
          }).join("")}
        </div>
      </div>
    </div>
  `;
}

function trendChart(project) {
  if (!project.sessions.length) return `<div class="empty-state">РЎРѕС…СЂР°РЅРёС‚Рµ С…РѕС‚СЏ Р±С‹ РѕРґРЅСѓ РїР°СЂС‚РёСЋ.</div>`;
  const points = project.sessions.map((session, index) => {
    const stat = summarizeSession(session, project);
    return { x: 40 + index * (project.sessions.length > 1 ? 720 / (project.sessions.length - 1) : 0), y: 240 - stat.conformance * 2, label: stat.conformance };
  });
  return `
    <svg viewBox="0 0 840 280">
      <line x1="30" y1="30" x2="30" y2="240" stroke="#cbd5e1" stroke-width="2"></line>
      <line x1="30" y1="240" x2="810" y2="240" stroke="#cbd5e1" stroke-width="2"></line>
      <polyline fill="none" stroke="#0f766e" stroke-width="4" points="${points.map((point) => `${point.x},${point.y}`).join(" ")}"></polyline>
      ${points.map((point) => `<circle cx="${point.x}" cy="${point.y}" r="6" fill="#0f766e"></circle><text x="${point.x}" y="${point.y - 12}" font-size="11" text-anchor="middle" fill="#0f172a">${point.label}%</text>`).join("")}
    </svg>
  `;
}

function report(project) {
  const batchSummary = summarizeBatch(project);
  const rows = getProjectParts(project).flatMap((part) => project.points.map((point) => {
    const row = decoratePoint(point, { project, part, useDrafts: false });
    return `<tr><td>${escapeHtml(part.name)}</td><td>${row.order}</td><td>${escapeHtml(row.name)}</td><td>${escapeHtml(pointFlagsSummary(row))}</td><td>${num(row.nominal)}</td><td>${row.measured === null ? "—" : num(row.measured)}</td><td>${row.deviation === null ? "—" : signed(row.deviation)}</td><td>${escapeHtml(row.status)}</td></tr>`;
  })).join("");
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><title>Отчет ${escapeHtml(project.name)}</title><style>body{font-family:Segoe UI,sans-serif;margin:40px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{padding:12px;border-bottom:1px solid #dbe4ee;text-align:left}th{background:#f8fafc}.summary{display:grid;gap:10px;margin:20px 0}</style></head><body><h1>Карточка контроля партии: ${escapeHtml(project.name)}</h1><p>DXF: ${escapeHtml(project.dxf)} | Оператор: ${escapeHtml(state.settings.operator)} | Смена: ${escapeHtml(state.settings.shift)}</p><div class="summary"><div>Деталей в партии: ${batchSummary.parts}</div><div>Соответствие партии: ${batchSummary.conformance}%</div><div>Завершено деталей: ${batchSummary.completedParts}</div></div><table><thead><tr><th>Деталь</th><th>№</th><th>Размер</th><th>Флаги</th><th>Номинал</th><th>Измерено</th><th>Отклонение</th><th>Статус</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

function csv(project) {
  const header = "Деталь;№;Размер;Тип;Флаги;Номинал;Измерено;Отклонение;Статус";
  const rows = getProjectParts(project).flatMap((part) => project.points.map((point) => {
    const row = decoratePoint(point, { project, part, useDrafts: false });
    return [part.name, row.order, row.name, row.type, pointFlagsSummary(row), num(row.nominal), row.measured === null ? "" : num(row.measured), row.deviation === null ? "" : signed(row.deviation), row.status].map(csvCell).join(";");
  }));
  return `\uFEFF${header}\n${rows.join("\n")}`;
}

function commitMeasurementDraft(pointId, partId = state.activePartId) {
  const project = getProject();
  const part = getProjectParts(project).find((item) => item.id === partId) || getActivePart(project);
  if (!part) return;

  const primaryKey = getMeasurementDraftKey(part.id, pointId);
  const draftKey = primaryKey in state.measurementDrafts ? primaryKey : (pointId in state.measurementDrafts ? pointId : null);
  if (!draftKey) return;

  const raw = String(state.measurementDrafts[draftKey] ?? "");
  if (raw.trim() === "") {
    setPartMeasurement(part, pointId, null);
    delete state.measurementDrafts[primaryKey];
    delete state.measurementDrafts[pointId];
    return;
  }
  if (isCompleteNumber(raw)) {
    setPartMeasurement(part, pointId, parseNum(raw));
    delete state.measurementDrafts[primaryKey];
    delete state.measurementDrafts[pointId];
  }
}

function commitAllMeasurementDrafts(project) {
  const invalid = [];
  Object.keys(state.measurementDrafts).forEach((key) => {
    const [partIdMaybe, pointIdMaybe] = key.includes("::") ? key.split("::") : [state.activePartId, key];
    const pointId = pointIdMaybe;
    const part = getProjectParts(project).find((item) => item.id === partIdMaybe) || getActivePart(project);
    if (!part || !project?.points?.some((point) => point.id === pointId)) return;

    const raw = String(state.measurementDrafts[key] ?? "");
    if (raw.trim() === "" || isCompleteNumber(raw)) {
      commitMeasurementDraft(pointId, part.id);
      return;
    }
    invalid.push(pointId);
  });
  return [...new Set(invalid)];
}

function action(name, pointId) {
  const project = getProject();
  if (name === "select-point" && pointId) {
    state.activePointId = pointId;
    state.openLabelPointId = pointId;
  }
  if (name === "create-project") {
    const title = prompt("Название проекта", `Новый проект ${state.projects.length + 1}`);
    if (!title) return;
    const created = makeProject(title, "new_project.dxf", formatDate(new Date()), [
      makePoint(1, "Габарит X", "Линейный", 120, 0.05, -0.05, null),
      makePoint(2, "Габарит Y", "Линейный", 80, 0.05, -0.05, null),
    ]);
    created.dxfMeta = {
      version: "Не загружен",
      entities: {},
      total: 0,
      unsupported: {},
      preview: samplePreview(title),
      bounds: samplePreviewBounds(title),
    };
    created.sessions = [];
    state.projects.unshift(created);
    state.activeProjectId = created.id;
    state.activePartId = created.parts[0]?.id || null;
    state.activePointId = created.points[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Создан проект", `Создан новый проект ${title}.`, created.id));
  }
  if (name === "delete-project" && pointId) {
    const deletingProject = state.projects.find((item) => item.id === pointId);
    if (!deletingProject) return;
    if (state.projects.length <= 1) {
      alert("Нельзя удалить последний проект.");
      return;
    }
    if (!confirm(`Удалить проект "${deletingProject.name}"?`)) return;

    deletingProject.points.forEach((point) => {
      delete state.measurementDrafts[point.id];
      getProjectParts(deletingProject).forEach((part) => {
        delete state.measurementDrafts[getMeasurementDraftKey(part.id, point.id)];
      });
    });
    state.projects = state.projects.filter((item) => item.id !== pointId);

    const nextProject = state.projects.find((item) => item.id === state.activeProjectId) || state.projects[0] || null;
    state.activeProjectId = nextProject?.id || null;
    state.activePartId = nextProject?.parts?.[0]?.id || null;
    state.activePointId = nextProject?.points?.[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Удален проект", `Проект ${deletingProject.name} удален.`, deletingProject.id));
  }
  if (name === "add-part") {
    const nextIndex = getProjectParts(project).length + 1;
    const label = prompt("Название детали партии", `Деталь ${nextIndex}`);
    if (!label) return;
    const part = makeProjectPart(label, project.points);
    project.parts.push(part);
    state.activePartId = part.id;
    state.activePointId = project.points[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Добавлена деталь партии", `В проект ${project.name} добавлена ${label}.`, project.id));
  }
  if (name === "delete-part" && pointId) {
    const part = getProjectParts(project).find((item) => item.id === pointId);
    if (!part) return;
    if (getProjectParts(project).length <= 1) {
      alert("Нельзя удалить последнюю деталь партии.");
      return;
    }
    if (!confirm(`Удалить ${part.name} из текущей партии?`)) return;
    project.points.forEach((point) => {
      delete state.measurementDrafts[getMeasurementDraftKey(part.id, point.id)];
    });
    project.parts = project.parts.filter((item) => item.id !== pointId);
    state.activePartId = project.parts[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Удалена деталь партии", `Из проекта ${project.name} удалена ${part.name}.`, project.id));
  }
  if (name === "renumber") {
    project.points.forEach((point, index) => { point.order = index + 1; });
    state.history.unshift(entry("Перенумерованы точки", `Точки проекта ${project.name} перенумерованы.`, project.id));
  }
  if (name === "delete-point" && pointId) {
    delete state.measurementDrafts[pointId];
    getProjectParts(project).forEach((part) => {
      delete state.measurementDrafts[getMeasurementDraftKey(part.id, pointId)];
      if (part.measurements) delete part.measurements[pointId];
    });
    if (project.pointPositions) delete project.pointPositions[pointId];
    if (project.pointTargets) delete project.pointTargets[pointId];
    project.points = project.points.filter((point) => point.id !== pointId).map((point, index) => ({ ...point, order: index + 1 }));
    state.activePointId = project.points[0]?.id || null;
    state.openLabelPointId = null;
    state.history.unshift(entry("Удалена точка", `Из шаблона ${project.name} удалена контрольная точка.`, project.id));
  }
  if (name === "reset-point-layout" && pointId) {
    if (project.pointPositions) delete project.pointPositions[pointId];
    if (project.pointTargets) delete project.pointTargets[pointId];
    state.activePointId = pointId;
    state.openLabelPointId = pointId;
  }
  if (name === "reset-layout") {
    project.pointPositions = {};
    project.pointTargets = {};
  }
  if (name === "save-session") {
    const pending = commitAllMeasurementDrafts(project);
    if (pending.length) {
      alert("Есть незавершенные значения измерений. Проверьте поля, где ввод не завершен.");
      state.activePointId = pending[0];
      rerender();
      return;
    }
    project.sessions.push({
      id: uid("session"),
      at: new Date().toISOString(),
      note: `Партия: ${project.parts.length} деталей`,
      parts: project.parts.map((part) => ({
        id: part.id,
        name: part.name,
        createdAt: part.createdAt,
        measurements: { ...part.measurements },
      })),
    });
    project.last = formatDate(new Date());
    state.history.unshift(entry("Сохранена сессия", `По проекту ${project.name} сохранена партия из ${project.parts.length} деталей.`, project.id));
    state.view = "analytics";
  }
  if (name === "export-csv") {
    commitAllMeasurementDrafts(project);
    download(`otk_${slug(project.name)}.csv`, csv(project), "text/csv;charset=utf-8");
  }
  if (name === "export-json") {
    commitAllMeasurementDrafts(project);
    download("otk_backup.json", JSON.stringify(state, null, 2), "application/json;charset=utf-8");
  }
  if (name === "download-report") {
    commitAllMeasurementDrafts(project);
    download(`report_${slug(project.name)}.html`, report(project), "text/html;charset=utf-8");
  }
  if (name === "print-report") {
    commitAllMeasurementDrafts(project);
    const popup = window.open("", "_blank", "width=1200,height=900");
    if (popup) {
      popup.document.write(report(project));
      popup.document.close();
      popup.focus();
      popup.print();
    }
  }
  if (name === "import-dxf") app.querySelector("#dxf-input")?.click();
  rerender();
}

function statusBadge(status) {
  if (status === "Норма") return `<span class="status-pill status-ok">Норма</span>`;
  if (status === "Внимание") return `<span class="status-pill status-warn">Внимание</span>`;
  if (status === "Брак") return `<span class="status-pill status-bad">Брак</span>`;
  if (status === "Черновик") return `<span class="status-pill status-empty">Ввод...</span>`;
  return `<span class="status-pill status-empty">Нет данных</span>`;
}

function tol(point) {
  return `+${num(point.upperTol)} / ${signed(point.lowerTol)}`;
}

function num(value) {
  return Number(value).toFixed(3);
}

function signed(value) {
  const fixed = Number(value).toFixed(3);
  return Number(value) >= 0 ? `+${fixed}` : fixed;
}

function parseNum(value) {
  return Number(String(value).replace(",", ".")) || 0;
}

function isCompleteNumber(value) {
  return /^[-+]?(?:\d+([.,]\d+)?|[.,]\d+)$/.test(String(value).trim());
}

function formatEditableNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "";
  const text = String(value);
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}

function formatDate(date) {
  return new Date(date).toLocaleDateString("ru-RU");
}

function formatDateTime(date) {
  return new Date(date).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-zа-я0-9]+/gi, "_");
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[;"\n]/.test(text) ? `"${text.replace(/"/g, "\"\"")}"` : text;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

function degToRad(value) {
  return (Number(value) * Math.PI) / 180;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Clean UTF-8 runtime overrides for batch-aware measurement, analytics, and reports views.
function summarizeDecoratedPoints(points) {
  const measured = points.filter((point) => point.measured !== null);
  const ok = points.filter((point) => point.status === "Норма").length;
  const warn = points.filter((point) => point.status === "Внимание").length;
  const bad = points.filter((point) => point.status === "Брак").length;
  return {
    total: points.length,
    measured: measured.length,
    ok,
    warn,
    bad,
    conformance: measured.length ? Math.round(((ok + warn) / measured.length) * 100) : 0,
  };
}

function decoratePoint(point, options = {}) {
  const resolved = resolveMeasuredState(point, options);
  const measured = resolved.measured;
  const deviation = measured === null ? null : round(measured - point.nominal);
  let status = "Норма";
  if (resolved.pending) status = "Черновик";
  else if (measured === null) status = "Нет данных";
  else if (deviation > point.upperTol || deviation < point.lowerTol) status = "Брак";
  else if (Math.abs(deviation) >= Math.max(Math.abs(point.upperTol), Math.abs(point.lowerTol)) * 0.75) status = "Внимание";
  return { ...point, measured, deviation, status, rawMeasured: resolved.raw, pendingInput: resolved.pending };
}

function partStatus(summary) {
  if (summary.bad > 0) return "Брак";
  if (summary.warn > 0) return "Внимание";
  if (summary.measured === 0) return "Нет данных";
  return "Норма";
}

function partConformanceChart(project) {
  const parts = getProjectParts(project);
  if (!parts.length) return `<div class="empty-state">Добавьте хотя бы одну деталь партии.</div>`;

  const width = Math.max(420, parts.length * 84 + 40);
  const step = parts.length > 1 ? (width - 80) / (parts.length - 1) : 0;
  const bars = parts.map((part, index) => {
    const summary = summarizeProject(project, { part, useDrafts: part.id === state.activePartId });
    const x = 36 + index * step;
    const height = Math.max((summary.conformance / 100) * 150, 6);
    const y = 180 - height;
    const color = summary.bad > 0 ? "#ef4444" : summary.warn > 0 ? "#f59e0b" : "#10b981";
    return `
      <rect x="${x}" y="${y}" width="34" height="${height}" rx="12" fill="${color}"></rect>
      <text x="${x + 17}" y="${y - 8}" font-size="11" text-anchor="middle" fill="#0f172a">${summary.conformance}%</text>
      <text x="${x + 17}" y="198" font-size="10" text-anchor="middle" fill="#64748b">${index + 1}</text>
    `;
  }).join("");

  return `
    <svg viewBox="0 0 ${width} 210" style="width:100%;height:210px;display:block">
      <line x1="24" y1="180" x2="${width - 20}" y2="180" stroke="#cbd5e1" stroke-width="2"></line>
      ${bars}
    </svg>
  `;
}

function measurementsView(project) {
  const activePart = getActivePart(project);
  const partSummary = summarizeProject(project, { part: activePart });
  const batchSummary = summarizeBatch(project);
  const selectedPoint = getSelectedPoint(project);
  const selected = selectedPoint ? decoratePoint(selectedPoint, { project, part: activePart }) : null;
  const remaining = Math.max(partSummary.total - partSummary.measured, 0);
  const partCount = getProjectParts(project).length;

  return `
    <div class="measurements-layout">
      <div class="card measurements-hero">
        <div class="card-header">
          <div>
            <h2 class="card-title">Главный вид измерений</h2>
            <p class="card-subtitle">Теперь можно вести несколько деталей в одной партии: переключайте деталь, вводите замеры и сохраняйте всю партию целиком.</p>
          </div>
          <span class="badge badge-accent">${batchSummary.parts} деталей в партии</span>
        </div>
        <div class="measurements-main">
          <div class="measurements-drawing">
            <div class="blueprint-stage is-large">
              <div class="blueprint-canvas is-large" data-preview-surface>
                ${renderDxfPreview(project)}
              </div>
            </div>
            <div class="measurements-legend">
              <span class="legend-pill"><span class="legend-dot is-ok"></span>Норма</span>
              <span class="legend-pill"><span class="legend-dot is-warn"></span>Внимание</span>
              <span class="legend-pill"><span class="legend-dot is-bad"></span>Брак</span>
              <span class="legend-pill"><span class="legend-dot is-empty"></span>Нет данных</span>
              <span class="legend-note">Партия общая, а замеры разделены по каждой детали.</span>
            </div>
          </div>
          <div class="measurements-side">
            <div class="info-box measurements-batch-panel">
              <div class="row-between"><strong>Детали партии</strong><span class="badge badge-neutral">${partCount}</span></div>
              <div class="action-row">
                <button class="button button-primary" data-action="add-part">Добавить деталь</button>
                <button class="button button-danger" data-action="delete-part" data-point="${activePart?.id || ""}" ${partCount <= 1 ? "disabled" : ""}>Удалить</button>
              </div>
              <div class="list part-list">
                ${getProjectParts(project).map((part, index) => {
                  const summary = summarizeProject(project, { part, useDrafts: part.id === state.activePartId });
                  return `
                    <button class="alert-item ${part.id === state.activePartId ? "is-active-point" : ""}" data-part="${part.id}">
                      <div class="row-between"><strong>${escapeHtml(part.name)}</strong>${statusBadge(partStatus(summary))}</div>
                      <div class="muted-copy">Деталь ${index + 1} · ${summary.measured}/${summary.total} замеров · ${summary.conformance}%</div>
                    </button>
                  `;
                }).join("")}
              </div>
            </div>
            <div class="measurements-summary">
              <div class="meta-card is-accent-card"><div class="meta-label">Партия</div><div class="meta-value">${batchSummary.measured} / ${batchSummary.total}</div></div>
              <div class="meta-card"><div class="meta-label">Завершено деталей</div><div class="meta-value">${batchSummary.completedParts}</div></div>
              <div class="meta-card"><div class="meta-label">Деталей с браком</div><div class="meta-value">${batchSummary.rejectedParts}</div></div>
              <div class="meta-card"><div class="meta-label">Соответствие партии</div><div class="meta-value">${batchSummary.conformance}%</div></div>
            </div>
            <div class="meta-grid measurements-meta">
              ${[
                ["Активная деталь", activePart ? activePart.name : "—"],
                ["Активный размер", selected ? `№${selected.order} · ${selected.name}` : "—"],
                ["Тип", selected ? selected.type : "—"],
                ["Флаги", selected ? pointFlagsSummary(selected) : "—"],
                ["Номинал", selected ? num(selected.nominal) : "—"],
                ["Введено", selected ? (selected.rawMeasured || "—") : "—"],
                ["Отклонение", selected ? (selected.pendingInput ? "Ввод..." : selected.deviation === null ? "—" : signed(selected.deviation)) : "—"],
                ["Статус", selected ? selected.status : "—"],
              ].map(([k, v]) => `<div class="meta-card ${k === "Активная деталь" ? "is-accent-card" : ""}"><div class="meta-label">${escapeHtml(String(k))}</div><div class="meta-value">${escapeHtml(String(v))}</div></div>`).join("")}
            </div>
            <div class="measurements-summary">
              <div class="meta-card"><div class="meta-label">По активной детали</div><div class="meta-value">${partSummary.measured} / ${partSummary.total}</div></div>
              <div class="meta-card"><div class="meta-label">Норма</div><div class="meta-value">${partSummary.ok}</div></div>
              <div class="meta-card"><div class="meta-label">Внимание</div><div class="meta-value">${partSummary.warn}</div></div>
              <div class="meta-card"><div class="meta-label">Без замера</div><div class="meta-value">${remaining}</div></div>
            </div>
            <div class="action-row measurements-actions">
              <button class="button button-primary" data-action="save-session">Сохранить партию</button>
              <button class="button button-secondary" data-action="print-report">Печать</button>
              <button class="button button-secondary" data-action="reset-layout">Сбросить метки</button>
            </div>
          </div>
        </div>
      </div>
      <div class="card measurements-table-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Лист измерений</h2>
            <p class="card-subtitle">Замеры идут по активной детали, но аналитика и отчеты считают всю партию.</p>
          </div>
          <span class="badge badge-neutral">${escapeHtml(activePart?.name || "Деталь")}</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>№</th><th>Размер</th><th>Истинное</th><th>Измерено</th><th>Отклонение</th><th>Статус</th></tr></thead>
            <tbody>
              ${project.points.map((point) => {
                const row = decoratePoint(point, { project, part: activePart });
                return `<tr class="${row.id === state.activePointId ? "is-active-table-row" : ""}" data-point-target="${row.id}"><td>${row.order}</td><td><strong>${escapeHtml(row.name)}</strong><div class="hint">${escapeHtml(row.type)}</div>${renderPointFlags(row, "table")}</td><td>${num(row.nominal)}</td><td><input class="number-input ${row.id === state.activePointId ? "is-active-input" : ""}" step="0.001" data-measured="${row.id}" value="${escapeHtml(row.rawMeasured)}" /></td><td>${row.pendingInput ? "Ввод..." : row.deviation === null ? "—" : signed(row.deviation)}</td><td>${statusBadge(row.status)}</td></tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function analyticsView(project) {
  const batchSummary = summarizeBatch(project);
  const activePart = getActivePart(project);
  const activeSummary = summarizeProject(project, { part: activePart });
  return `
    <div class="stack">
      <div class="chart-grid">
        <div class="card chart-box">
          <div class="card-header">
            <div>
              <h2 class="card-title">Партия: статусы</h2>
              <p class="card-subtitle">Сводная аналитика по всем деталям в текущей партии.</p>
            </div>
            <span class="badge badge-neutral">${batchSummary.parts} деталей</span>
          </div>
          ${donutChart(batchSummary)}
        </div>
        <div class="card chart-box">
          <div class="card-header">
            <div>
              <h2 class="card-title">Соответствие по деталям</h2>
              <p class="card-subtitle">Каждая колонка показывает отдельную деталь партии.</p>
            </div>
            <span class="badge badge-accent">${batchSummary.completedParts} завершено</span>
          </div>
          ${partConformanceChart(project)}
        </div>
      </div>
      <div class="card chart-box">
        <div class="card-header">
          <div>
            <h2 class="card-title">Тренд по сохранениям</h2>
            <p class="card-subtitle">Каждое сохранение фиксирует всю партию, а не одну деталь.</p>
          </div>
          <span class="badge badge-neutral">${project.sessions.length} сохранений</span>
        </div>
        ${trendChart(project)}
      </div>
      <div class="card chart-box">
        <div class="card-header">
          <div>
            <h2 class="card-title">Отклонения активной детали</h2>
            <p class="card-subtitle">Текущая деталь партии: ${escapeHtml(activePart?.name || "—")}.</p>
          </div>
          <span class="badge badge-accent">${activeSummary.conformance}%</span>
        </div>
        ${deviationChart(project.points, { project, part: activePart })}
      </div>
    </div>
  `;
}

function reportsView(project) {
  const batchSummary = summarizeBatch(project);
  return `
    <div class="stack">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Отчеты и выгрузка</h2>
            <p class="card-subtitle">Экспорт теперь учитывает всю партию деталей.</p>
          </div>
          <span class="badge badge-accent">Экспорт</span>
        </div>
        <div class="report-preview">
          <div class="row-between"><strong>Проект</strong><span>${escapeHtml(project.name)}</span></div>
          <div class="row-between"><strong>DXF</strong><span>${escapeHtml(project.dxf)}</span></div>
          <div class="row-between"><strong>Деталей в партии</strong><span>${batchSummary.parts}</span></div>
          <div class="row-between"><strong>Завершено</strong><span>${batchSummary.completedParts}</span></div>
          <div class="row-between"><strong>Соответствие партии</strong><span>${batchSummary.conformance}%</span></div>
          <div class="row-between"><strong>Сохранений</strong><span>${project.sessions.length}</span></div>
        </div>
        <div class="action-row" style="margin-top:16px">
          <button class="button button-primary" data-action="download-report">Скачать HTML-отчет</button>
          <button class="button button-secondary" data-action="export-csv">Скачать CSV</button>
          <button class="button button-secondary" data-action="export-json">Скачать JSON</button>
        </div>
      </div>
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Текущая партия</h2>
            <p class="card-subtitle">По каждой детали видно заполнение и итоговый статус.</p>
          </div>
        </div>
        <div class="timeline">
          ${getProjectParts(project).map((part, index) => {
            const summary = summarizeProject(project, { part, useDrafts: part.id === state.activePartId });
            return `<div class="timeline-item"><div class="row-between"><strong>${escapeHtml(part.name)}</strong><small>Деталь ${index + 1}</small></div><div>${summary.measured}/${summary.total} замеров · ${summary.conformance}% · ${escapeHtml(partStatus(summary))}</div></div>`;
          }).join("")}
        </div>
      </div>
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Последние сохранения</h2>
            <p class="card-subtitle">История партий, которые уже были зафиксированы.</p>
          </div>
        </div>
        <div class="timeline">
          ${project.sessions.slice().reverse().map((session) => {
            const summary = summarizeSession(session, project);
            const detailsCount = Array.isArray(session.parts) ? session.parts.length : (session.points?.length ? 1 : 0);
            return `<div class="timeline-item"><div class="row-between"><strong>${escapeHtml(formatDateTime(session.at))}</strong><small>${detailsCount} деталей</small></div><div>${escapeHtml(session.note || "Без комментария")} · ${summary.conformance}%</div></div>`;
          }).join("")}
        </div>
      </div>
    </div>
  `;
}

function trendChart(project) {
  if (!project.sessions.length) return `<div class="empty-state">Сохраните хотя бы одну партию.</div>`;
  const points = project.sessions.map((session, index) => {
    const stat = summarizeSession(session, project);
    return {
      x: 40 + index * (project.sessions.length > 1 ? 720 / (project.sessions.length - 1) : 0),
      y: 240 - stat.conformance * 2,
      label: stat.conformance,
    };
  });
  return `
    <svg viewBox="0 0 840 280">
      <line x1="30" y1="30" x2="30" y2="240" stroke="#cbd5e1" stroke-width="2"></line>
      <line x1="30" y1="240" x2="810" y2="240" stroke="#cbd5e1" stroke-width="2"></line>
      <polyline fill="none" stroke="#0f766e" stroke-width="4" points="${points.map((point) => `${point.x},${point.y}`).join(" ")}"></polyline>
      ${points.map((point) => `<circle cx="${point.x}" cy="${point.y}" r="6" fill="#0f766e"></circle><text x="${point.x}" y="${point.y - 12}" font-size="11" text-anchor="middle" fill="#0f172a">${point.label}%</text>`).join("")}
    </svg>
  `;
}

function report(project) {
  const batchSummary = summarizeBatch(project);
  const rows = getProjectParts(project).flatMap((part) => project.points.map((point) => {
    const row = decoratePoint(point, { project, part, useDrafts: false });
    return `<tr><td>${escapeHtml(part.name)}</td><td>${row.order}</td><td>${escapeHtml(row.name)}</td><td>${escapeHtml(pointFlagsSummary(row))}</td><td>${num(row.nominal)}</td><td>${row.measured === null ? "—" : num(row.measured)}</td><td>${row.deviation === null ? "—" : signed(row.deviation)}</td><td>${escapeHtml(row.status)}</td></tr>`;
  })).join("");
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><title>Отчет ${escapeHtml(project.name)}</title><style>body{font-family:Segoe UI,sans-serif;margin:40px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{padding:12px;border-bottom:1px solid #dbe4ee;text-align:left}th{background:#f8fafc}.summary{display:grid;gap:10px;margin:20px 0}</style></head><body><h1>Карточка контроля партии: ${escapeHtml(project.name)}</h1><p>DXF: ${escapeHtml(project.dxf)} | Оператор: ${escapeHtml(state.settings.operator)} | Смена: ${escapeHtml(state.settings.shift)}</p><div class="summary"><div>Деталей в партии: ${batchSummary.parts}</div><div>Соответствие партии: ${batchSummary.conformance}%</div><div>Завершено деталей: ${batchSummary.completedParts}</div></div><table><thead><tr><th>Деталь</th><th>№</th><th>Размер</th><th>Флаги</th><th>Номинал</th><th>Измерено</th><th>Отклонение</th><th>Статус</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

function csv(project) {
  const header = "Деталь;№;Размер;Тип;Флаги;Номинал;Измерено;Отклонение;Статус";
  const rows = getProjectParts(project).flatMap((part) => project.points.map((point) => {
    const row = decoratePoint(point, { project, part, useDrafts: false });
    return [part.name, row.order, row.name, row.type, pointFlagsSummary(row), num(row.nominal), row.measured === null ? "" : num(row.measured), row.deviation === null ? "" : signed(row.deviation), row.status].map(csvCell).join(";");
  }));
  return `\uFEFF${header}\n${rows.join("\n")}`;
}
