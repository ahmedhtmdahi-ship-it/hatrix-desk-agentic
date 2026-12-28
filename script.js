// HATRIX Operations Desk: the page's data and operations. The page's buttons and the assistant share them.
// Nothing here sends anything anywhere: the checks run in the visitor's browser.
const BASE = new URL(".", import.meta.url);

async function loadJson(path) {
  if (BASE.protocol === "file:") {
    const { readFile } = await import("node:fs/promises");
    return JSON.parse(await readFile(new URL(path, BASE), "utf8"));
  }
  const res = await fetch(new URL(path, BASE));
  if (!res.ok) throw new Error(`could not load ${path} (${res.status})`);
  return res.json();
}

const SERVICES = await loadJson("data/services.json");
const MAX_ROWS = 5000;
const DAY = 86400000;

const latinDigits = (s) => String(s ?? "").replace(/[٠-٩۰-۹]/g, (d) => String(d.codePointAt(0) & 15));

/** A real calendar day: 2026-12-05, or day first as people here write it: 5/12/2026. Arabic digits are fine. 31 Feb is not a day. */
function parseDate(s) {
  const t = latinDigits(s).trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(t);
  const dayFirst = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (!iso && !dayFirst) return null;
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : [+dayFirst[3], +dayFirst[2], +dayFirst[1]];
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.getTime() : null;
}

/** The table's separator comes from its header, so a comma inside a name does not split a tab or ; table. */
function separatorOf(head) {
  return ["\t", ";", "،", ","].find((s) => head.includes(s)) ?? ",";
}

function splitLine(line, sep) {
  const cells = [];
  let cell = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"' && quoted && line[i + 1] === '"') { cell += '"'; i++; }
    else if (line[i] === '"' && (quoted || !cell.trim())) quoted = !quoted;
    else if (line[i] === sep && !quoted) { cells.push(cell.trim()); cell = ""; }
    else cell += line[i];
  }
  return [...cells, cell.trim()];
}

/** Rows on their own lines, or all on one line with " / " between them, as in a chat message. */
function rowsOf(csv) {
  const text = String(csv ?? "").replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  return lines.length === 1 ? lines[0].split(/\s+\/\s+/).filter((l) => l.trim()) : lines;
}

class Page {
  constructor(services) {
    this.services = services;
    this.lastCheck = null;
  }

  serviceIds() {
    return this.services.services.map((s) => s.id);
  }

  /** The services, what each delivers and how it is accepted. No prices: they come after a diagnosis. */
  getServices() {
    return {
      updated: this.services.updated,
      note: this.services.note_ar,
      services: this.services.services.map((s) => ({ id: s.id, name: s.name_ar, for: s.for_ar, deliverable: s.deliverable_ar, acceptance: s.acceptance_ar, limits: s.limits_ar })),
      contact: this.services.contact_ar,
      partner: { name: this.services.partner.name_ar, page: this.services.partner.page, note: this.services.partner.note_ar },
      not_supported: ["أسعار أو مدد قبل التشخيص", "إرسال رسايل أو حجز مواعيد", "تخزين بيانات الشركة"],
    };
  }

  /**
   * Orders health check on a pasted table: header id, created, due, done (dates as YYYY-MM-DD or day/month/year, done empty if open).
   * Counts open, late and on-time orders as of a given day. Reads only; stores nothing.
   */
  checkOrders(csv, asOf) {
    const today = parseDate(asOf);
    if (today === null) return { ok: false, reason: "اكتب يوم صحيح، زي 2026-12-24 أو 24/12/2026" };
    const lines = rowsOf(csv);
    if (lines.length < 2) return { ok: false, reason: "محتاج سطر عناوين وسطر طلب واحد على الأقل" };
    if (lines.length - 1 > MAX_ROWS) return { ok: false, reason: `أكتر من ${MAX_ROWS} طلب؛ قسّم الملف` };
    const sep = separatorOf(lines[0]);
    const head = splitLine(lines[0], sep).map((h) => h.toLowerCase());
    const col = (n) => head.indexOf(n);
    const need = ["id", "created", "due", "done"];
    const missing = need.filter((n) => col(n) < 0);
    if (missing.length) return { ok: false, reason: `أعمدة ناقصة: ${missing.join(", ")}` };
    const bad = [];
    let total = 0, done = 0, onTime = 0, lateDone = 0, open = 0, lateOpen = 0, lateDays = 0;
    const lateOpenIds = [];
    for (let i = 1; i < lines.length; i++) {
      const c = splitLine(lines[i], sep);
      const created = parseDate(c[col("created")]);
      const due = parseDate(c[col("due")]);
      const doneRaw = c[col("done")] ?? "";
      const finished = doneRaw ? parseDate(doneRaw) : null;
      if (created === null || due === null || (doneRaw && finished === null) || due < created || (finished !== null && finished < created) || c.slice(head.length).some(Boolean)) {
        bad.push(i + 1);
        continue;
      }
      total++;
      if (finished !== null) {
        done++;
        if (finished <= due) onTime++;
        else { lateDone++; lateDays += (finished - due) / DAY; }
      } else {
        open++;
        if (today > due) { lateOpen++; lateOpenIds.push(c[col("id")] || `row ${i + 1}`); }
      }
    }
    if (!total) return { ok: false, reason: "مفيش ولا سطر سليم", bad_rows: bad.slice(0, 20) };
    const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
    const result = {
      ok: true, as_of: asOf, orders: total, done, open,
      on_time_done: onTime, late_done: lateDone, on_time_rate_pct: pct(onTime, done),
      avg_days_late_when_late: lateDone ? Math.round((lateDays / lateDone) * 10) / 10 : null,
      open_and_overdue: lateOpen, overdue_ids: lateOpenIds.slice(0, 20),
      skipped_rows: bad.slice(0, 20), skipped_count: bad.length,
      note: "الأرقام دي محسوبة من الجدول اللي اتلصق بس، ومحدش راجعها. تاريخ زي 5/12/2026 معناه يوم 5 شهر 12.",
    };
    this.lastCheck = result;
    return result;
  }

  /** Turns a list of steps into a short SOP draft with an owner and a trigger. Reads only. */
  draftSop(title, trigger, owner, steps) {
    const clean = (steps ?? []).map((s) => String(s).trim()).filter(Boolean);
    if (!String(title ?? "").trim()) return { ok: false, reason: "اكتب اسم العملية" };
    if (clean.length < 2) return { ok: false, reason: "محتاج خطوتين على الأقل" };
    if (clean.length > 30) return { ok: false, reason: "أكتر من 30 خطوة؛ قسّم العملية" };
    const md = [
      `# إجراء تشغيل: ${String(title).trim()}`,
      `- **بيبدأ لما:** ${String(trigger ?? "").trim() || "(اكتب إمتى العملية بتبدأ)"}`,
      `- **المسؤول:** ${String(owner ?? "").trim() || "(اكتب الدور، مش اسم شخص)"}`,
      "",
      "## الخطوات",
      ...clean.map((s, i) => `${i + 1}. ${s}`),
      "",
      "## إزاي نعرف إنها خلصت صح",
      "- (اكتب علامة واحدة تقدر تشوفها، زي: الطلب اتقفل في الشيت ووصل للعميل تأكيد)",
    ].join("\n");
    return { ok: true, markdown: md, steps: clean.length };
  }
}

export class App {
  static page = new Page(SERVICES);
}

// ---------------------------------------------------------------- page rendering (works without the assistant)
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k === "class" ? (n.className = v) : n.setAttribute(k, v);
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : String(c));
  return n;
}

function renderServices() {
  const box = document.getElementById("services");
  if (!box) return;
  const s = App.page.getServices();
  box.replaceChildren(...s.services.map((x) => el("article", { class: "card" }, el("h3", {}, x.name), el("p", {}, `لمين: ${x.for}`), el("p", {}, `بتستلم: ${x.deliverable}`), el("p", { class: "muted" }, `بيتقبل لما: ${x.acceptance}`), el("p", { class: "muted" }, `حدود: ${x.limits}`))));
  document.getElementById("services-note").textContent = s.note;
  const link = document.getElementById("partner-link");
  if (link) link.href = s.partner.page;
}

function renderOrdersForm() {
  const form = document.getElementById("orders-form");
  if (!form) return;
  form.querySelector('[name="as_of"]').value = new Date().toISOString().slice(0, 10);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const r = App.page.checkOrders(form.querySelector('[name="csv"]').value, form.querySelector('[name="as_of"]').value);
    const out = document.getElementById("orders-result");
    out.replaceChildren(r.ok
      ? el("ul", {}, el("li", {}, `الطلبات: ${r.orders} (خلصت ${r.done}، مفتوحة ${r.open})`), el("li", {}, `اللي خلصت في ميعادها: ${r.on_time_done} من ${r.done}${r.on_time_rate_pct === null ? "" : ` (${r.on_time_rate_pct}%)`}`), el("li", {}, `مفتوحة ومتأخرة: ${r.open_and_overdue}${r.overdue_ids.length ? ` — ${r.overdue_ids.join("، ")}` : ""}`), r.skipped_count ? el("li", {}, `سطور اتشالت لأنها مش سليمة: ${r.skipped_count}`) : null)
      : el("p", { class: "warn" }, r.reason));
  });
}

if (BASE.protocol !== "file:" && typeof document !== "undefined" && document.getElementById?.("services")) {
  renderServices();
  renderOrdersForm();
}
