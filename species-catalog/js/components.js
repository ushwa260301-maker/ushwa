/**
 * Pure DOM builders. Every function here takes its inputs explicitly and
 * returns (or fills) a DOM node. No global state, no side effects beyond
 * the container it's asked to write to.
 *
 * Keeping this layer pure makes the render pipeline easy to reason about:
 * app.js decides *what* data to show and *when*, this file decides *how*
 * to draw it.
 */

import { displayImageUrl } from "./plantImageUrl.js";
import { PHOTO_BASIS } from "./plantDetailSource.js";
import {
  MONTHS,
  colorFor,
  escapeHtml,
  normalizeCounts,
  freqLevel,
  formatBloom,
  normalizeMetadata,
  hasMetadata,
  iconFor,
  renderBloomMonths,
  metadataSource,
  labelForEnum,
  SUNLIGHT_LABELS,
  NATIVE_STATUS_LABELS,
  EVERGREEN_LABELS,
  PHOTO_TYPE_LABELS,
  INDOOR_OUTDOOR_OPTIONS
} from "./utils.js";

// ============================================================
// Cards (species grid)
// ============================================================

/**
 * Build one species card node from the <template id="cardTemplate">.
 * @param {object} sp
 * @param {HTMLTemplateElement} cardTpl
 * @param {{onEdit:(id:string)=>void, onDelete:(id:string)=>void, onOpen?:(id:string)=>void}} handlers
 * @returns {HTMLElement}
 */
export function createCard(sp, cardTpl, handlers) {
  const node = cardTpl.content.firstElementChild.cloneNode(true);

  node.querySelector(".card-id").textContent = (sp.id || "").toUpperCase();
  node.querySelector(".card-title").textContent = sp.name;

  const latin = node.querySelector(".card-latin");
  if (sp.scientificName) latin.textContent = sp.scientificName;
  else latin.remove();

  node.querySelector(".card-cat").textContent = sp.category || "—";

  // 개화 — 텍스트 요약("3~6월") 대신 1~12월 블록. 개화월은 초록, 나머지는 회색.
  renderBloomMonths(node.querySelector(".phenology-strip"), sp.bloomMonths);

  // 식물 도감 정보 — Species 레코드 안(sp.metadata)에서 읽는다. 입력된 값이
  // 하나도 없으면 영역 자체를 감춘다(기존 수종의 카드 모양이 바뀌지 않는다).
  fillGuideBlock(node.querySelector(".card-guide"), sp.metadata);

  // 저장된 사진이 없으면, 그린 뒤 국립수목원 사진을 조회해 붙인다
  // (cardPhotos.hydrateCardPhotos — 도감 상세와 같은 규칙: 학명 → 국명).
  // 여기서는 표시만 해 두고 네트워크는 쓰지 않는다.
  const hasStoredPhoto = (normalizeMetadata(sp.metadata).photos || []).some(p => p?.url);
  if (!hasStoredPhoto && sp.name) {
    node.dataset.photoName = sp.name;
    if (sp.scientificName) node.dataset.photoLookup = sp.scientificName;
  }

  // 도감(책)에만 있는 식물 — 조회 전용 카드. 수정·삭제가 없고, 누르면 도감 상세.
  if (sp.readOnly) {
    node.classList.add("card-guide-only");
    node.dataset.guideId = sp.guideId || "";
    node.querySelector(".card-actions")?.remove();
    node.querySelector(".card-cat").textContent = "도감";
    node.querySelector(".card-cat").title = sp.page ? `도감(책) p.${sp.page} · 조회 전용` : "도감(책) · 조회 전용";
    node.querySelector(".card-id").textContent = sp.page ? `도감 P.${sp.page}` : "도감";
    if (handlers.onOpenGuide) {
      node.classList.add("clickable");
      node.setAttribute("role", "button");
      node.setAttribute("tabindex", "0");
      node.setAttribute("aria-label", `${sp.name} 도감 상세 열기`);
      const openGuide = () => handlers.onOpenGuide(sp);
      node.addEventListener("click", openGuide);
      node.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openGuide(); }
      });
    }
  }

  // Purchase heatmap — 12 cells, color-only intensity by count.
  const counts = normalizeCounts(sp.purchaseCounts);
  const total = counts.reduce((a, b) => a + b, 0);
  node.querySelector(".freq-label .val").textContent =
    total > 0 ? `총 ${total}회` : "구매 이력 없음";
  fillFreqStrip(node.querySelector(".freq-strip"), counts);

  // Bloom colors — pills with actual color swatch.
  fillColorRow(node.querySelector(".color-row"), sp.colors || []);

  // Price table + supplier list use the section-label .n count elements.
  const sectionCounts = node.querySelectorAll(".section-label .n");
  fillPriceTable(node.querySelector(".price-body"), sp.prices || []);
  sectionCounts[0].textContent = `${(sp.prices || []).length}종 규격`;

  fillSupplierList(node.querySelector(".supplier-list"), sp.suppliers || []);
  sectionCounts[1].textContent = `${(sp.suppliers || []).length}곳`;

  // Notes (italic quote); remove entirely if there aren't any.
  const notes = node.querySelector(".card-notes");
  if (sp.notes) notes.textContent = "“" + sp.notes + "”";
  else notes.remove();

  // 도감 카드는 위에서 이미 연결했다 — 수정·삭제·구매 이력이 없다.
  if (sp.readOnly) return node;

  // Hover-revealed action buttons — stop propagation so the card body
  // click (which opens the history modal) doesn't fire on top of them.
  const editBtn = node.querySelector(".edit-btn");
  const deleteBtn = node.querySelector(".delete-btn");
  editBtn.addEventListener("click", e => { e.stopPropagation(); handlers.onEdit(sp.id); });
  deleteBtn.addEventListener("click", e => { e.stopPropagation(); handlers.onDelete(sp.id); });

  // Card body click → open history modal.
  if (handlers.onOpen) {
    node.classList.add("clickable");
    node.setAttribute("role", "button");
    node.setAttribute("tabindex", "0");
    node.setAttribute("aria-label", `${sp.name} 구매 이력 열기`);
    node.addEventListener("click", () => handlers.onOpen(sp.id));
    node.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handlers.onOpen(sp.id);
      }
    });
  }

  return node;
}

/**
 * 카드의 "식물 도감 정보" 영역을 채운다.
 *
 * 값이 있는 항목만 배지로 그린다 — 미지정 필드를 "—" 로 채우면 카드가
 * 빈칸으로 가득 차 읽기 어려워진다. 하나도 없으면 영역을 통째로 감춘다.
 *
 * @param {HTMLElement|null} box   .card-guide
 * @param {object|undefined} metadata  species.metadata
 */
function fillGuideBlock(box, metadata) {
  if (!box) return;
  const meta = normalizeMetadata(metadata);
  const badges = box.querySelector(".guide-badges");
  const desc = box.querySelector(".guide-desc");
  badges.innerHTML = "";

  const src = metadataSource(meta);
  // 값이 하나도 없는 Species 는 영역을 감춘다 — 모든 카드에 "미연동" 배지를
  // 달면 기존 80종의 레이아웃이 전부 바뀐다 (Ticket #001 "빈 영역 금지").
  // 출처는 모달에서 항상 볼 수 있다.
  if (src.kind === "none") { box.hidden = true; return; }

  const add = (text, kind, title) => {
    if (!text) return;
    const el = document.createElement("span");
    el.className = "guide-badge";
    el.dataset.kind = kind;
    el.textContent = text;
    if (title) el.title = title;
    badges.appendChild(el);
  };

  const withIcon = (options, value) => {
    if (!value) return "";
    const icon = iconFor(options, value);
    return icon ? `${icon} ${value}` : value;
  };

  // 광 조건은 enum 배열 — 해당하는 만큼 배지를 단다.
  for (const code of meta.sunlight || []) add(labelForEnum(SUNLIGHT_LABELS, code), "sunlight");

  add(withIcon(INDOOR_OUTDOOR_OPTIONS, meta.indoorOutdoor), "indoorOutdoor");

  if (meta.nativeStatus) add(labelForEnum(NATIVE_STATUS_LABELS, meta.nativeStatus), "nativeStatus");

  if (meta.evergreen && meta.evergreen !== "UNKNOWN") {
    add(labelForEnum(EVERGREEN_LABELS, meta.evergreen), "evergreen");
  }

  if (meta.soil)       add(`💧 ${meta.soil}`, "soil");
  if (meta.plant_type) add(meta.plant_type, "plantType");

  // 출처 — 값이 어디서 왔는지 항상 밝힌다.
  add(src.kind === "stale" ? `⟳ ${src.label}`
      : src.kind === "api" ? `🔗 ${src.label}` : `✎ ${src.label}`,
      src.kind === "stale" ? "stale" : "source",
      src.kind === "api" && meta.plant_api_synced_at
        ? `동기화 ${String(meta.plant_api_synced_at).slice(0, 10)} · 읽기 전용`
        : src.kind === "api" ? "읽기 전용" : "사람이 입력한 값");

  // 설명은 { summary, source } 구조다. 원문 HTML 은 저장 단계에서 이미 벗겨졌다.
  const summary = meta.description?.summary || "";
  if (summary) {
    desc.textContent = summary;
    desc.title = meta.description?.source ? `출처: ${meta.description.source}` : "";
    desc.hidden = false;
  } else desc.hidden = true;

  fillGuidePhotos(box.querySelector(".guide-photos"), meta);

  box.hidden = false;
}

/**
 * 사진 — `metadata.photos` 가 source of truth 다. 없으면 영역을 감춘다.
 * 종류(꽃·잎·수형)를 alt 와 title 에 실어 스크린리더에서도 구분되게 한다.
 */
function fillGuidePhotos(strip, meta) {
  if (!strip) return;
  const photos = (meta.photos || []).filter(p => p?.url);
  strip.innerHTML = "";
  if (!photos.length) { strip.hidden = true; return; }

  for (const photo of photos) {
    const label = PHOTO_TYPE_LABELS[photo.type] || "";
    const img = document.createElement("img");
    img.src = displayImageUrl(photo.url);
    img.alt = photo.caption || label || "";
    img.title = [label, photo.caption].filter(Boolean).join(" · ");
    img.loading = "lazy";
    img.className = "guide-photo";
    if (photo.type) img.dataset.photoType = photo.type;
    // 외부 이미지가 깨져도 카드가 무너지지 않게 한다.
    img.addEventListener("error", () => {
      img.remove();
      if (!strip.querySelector("img")) strip.hidden = true;
    });
    strip.appendChild(img);
  }
  strip.hidden = false;
}

/**
 * 조회해 온 기준정보 사진 한 장을 카드에 붙인다 (cardPhotos 가 호출).
 * 도감 정보 영역이 감춰져 있었으면 사진 칸만 보이게 연다. 깨지면 되돌린다.
 *
 * @param {HTMLElement} card  .card
 * @param {string} url        plant_images.image_url (원본 그대로)
 * @param {{alt?:string, source?:string}} [opts]
 */
export function showCardPhoto(card, url, opts = {}) {
  const box = card?.querySelector(".card-guide");
  const strip = box?.querySelector(".guide-photos");
  if (!box || !strip || strip.querySelector("img")) return;
  const wasHidden = box.hidden;

  const img = document.createElement("img");
  img.src = displayImageUrl(url);
  img.alt = opts.alt || "";
  img.title = [opts.source ? `출처: ${opts.source}` : "", opts.note?.title || ""]
    .filter(Boolean).join("\n");
  img.loading = "lazy";
  img.className = "guide-photo";
  img.dataset.photoSource = "plant_images";

  // 근거 표시 — 국명으로 붙은 사진만. 사진 바로 아래에 붙인다.
  let note = null;
  if (opts.note?.text) {
    note = document.createElement("p");
    note.className = "guide-photo-note";
    note.dataset.basis = opts.note.basis || "";
    note.textContent = opts.note.text;
    note.title = opts.note.title || "";
  }

  img.addEventListener("error", () => {
    img.remove();
    note?.remove();
    strip.hidden = true;
    if (wasHidden) box.hidden = true;
  });
  strip.appendChild(img);
  if (note) strip.after(note);
  strip.hidden = false;
  box.hidden = false;
}

/**
 * 사진 근거 → 카드에 적을 말. **국명 일치만** 표시를 단다 — 학명 일치는
 * 수종에 적힌 학명 그대로이므로 덧붙일 말이 없다.
 *
 * 국명이 같아도 학명이 같지 않을 수 있다(동명이물 · 통용명 · 품종명). 그래서
 * 사진 행의 학명을 툴팁에 남겨 사람이 대조할 수 있게 한다. 이 표시는
 * `species.latin` 을 바꾸지 않는다 — 학명 확정은 사람이 한다.
 *
 * @param {string} basis  `PHOTO_BASIS` 값 (resolvePlantImage)
 * @param {{name?:string, scientificName?:string}} ctx
 * @returns {{text:string, title:string, basis:string}|null}
 */
export function photoBasisNote(basis, ctx = {}) {
  if (basis !== PHOTO_BASIS.KOREAN) return null;
  const name = String(ctx.name ?? "").trim();
  const sci = String(ctx.scientificName ?? "").trim();
  return {
    text: "국명 일치 · 확인 전",
    title: `국명${name ? ` '${name}'` : ""} 완전 일치로 붙인 사진 — ` +
           `사진의 학명(${sci || "?"})은 사람이 확인하기 전이다`,
    basis
  };
}

function fillFreqStrip(container, counts) {
  for (let m = 1; m <= 12; m++) {
    const cell = document.createElement("div");
    cell.className = "pf-cell";
    cell.dataset.level = String(freqLevel(counts[m - 1]));
    cell.title = `${m}월 · 구매 ${counts[m - 1]}회`;
    container.appendChild(cell);
  }
}

function fillColorRow(container, colors) {
  colors.forEach(c => {
    const tag = document.createElement("span");
    tag.className = "color-tag";
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = colorFor(c);
    tag.appendChild(swatch);
    tag.append(document.createTextNode(c));
    container.appendChild(tag);
  });
}

function fillPriceTable(tbody, prices) {
  prices.forEach(p => {
    const tr = document.createElement("tr");
    const priceStr = Number(p.price).toLocaleString("ko-KR");
    tr.innerHTML =
      `<th scope="row">${escapeHtml(p.spec)}</th>` +
      `<td class="unit">/ ${escapeHtml(p.unit)}</td>` +
      `<td class="price">${priceStr}<span class="won">원</span></td>`;
    tbody.appendChild(tr);
  });
}

function fillSupplierList(ul, suppliers) {
  suppliers.forEach(s => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.className = "supplier-name";
    name.textContent = s.name;
    li.appendChild(name);

    const meta = document.createElement("span");
    meta.className = "supplier-meta";
    if (s.region) {
      const r = document.createElement("span");
      r.className = "region";
      r.textContent = s.region;
      meta.appendChild(r);
    }
    if (s.region && s.contact) {
      const dot = document.createElement("span");
      dot.className = "dot";
      meta.appendChild(dot);
    }
    if (s.contact) {
      const c = document.createElement("span");
      c.textContent = s.contact;
      meta.appendChild(c);
    }
    li.appendChild(meta);
    ul.appendChild(li);
  });
}

// ============================================================
// Reusable controls (used by both the filter rail and the modal)
// ============================================================

/**
 * Fill a 6×2 button grid for months 1..12. Toggles a Set of string keys.
 * @param {Element} container
 * @param {Set<string>} targetSet
 * @param {Function} [onToggle]
 */
export function buildMonthGrid(container, targetSet, onToggle) {
  container.innerHTML = "";
  MONTHS.forEach(m => {
    const key = String(m);
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "month-cell";
    cell.textContent = m;
    cell.setAttribute("aria-pressed", targetSet.has(key) ? "true" : "false");
    cell.setAttribute("aria-label", `${m}월`);
    cell.addEventListener("click", () => {
      if (targetSet.has(key)) {
        targetSet.delete(key);
        cell.setAttribute("aria-pressed", "false");
      } else {
        targetSet.add(key);
        cell.setAttribute("aria-pressed", "true");
      }
      onToggle && onToggle();
    });
    container.appendChild(cell);
  });
}

/**
 * Fill a chip row. Items get an optional swatch. Selection is stored in
 * targetSet (mutated on click).
 * @param {Element} container
 * @param {string[]} items
 * @param {Set<string>} targetSet
 * @param {{withSwatch?:boolean}} [opts]
 * @param {Function} [onToggle]
 */
export function buildChips(container, items, targetSet, opts = {}, onToggle) {
  container.innerHTML = "";
  items.forEach(item => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.setAttribute("aria-pressed", targetSet.has(item) ? "true" : "false");
    if (opts.withSwatch) {
      const sw = document.createElement("span");
      sw.className = "swatch";
      sw.style.background = colorFor(item);
      chip.appendChild(sw);
    }
    const label = document.createElement("span");
    label.textContent = item;
    chip.appendChild(label);
    chip.addEventListener("click", () => {
      if (targetSet.has(item)) {
        targetSet.delete(item);
        chip.setAttribute("aria-pressed", "false");
      } else {
        targetSet.add(item);
        chip.setAttribute("aria-pressed", "true");
      }
      onToggle && onToggle();
    });
    container.appendChild(chip);
  });
}

/**
 * Rebuild the supplier <select> from all suppliers currently in the catalog.
 * @param {HTMLSelectElement} select
 * @param {object[]} species
 * @param {string} currentValue
 * @returns {boolean} whether currentValue is still present after the rebuild
 */
export function populateSupplierOptions(select, species, currentValue) {
  const set = new Set();
  species.forEach(sp => (sp.suppliers || []).forEach(s => set.add(s.name)));
  const sorted = [...set].sort((a, b) => a.localeCompare(b, "ko"));
  select.innerHTML = '<option value="">전체</option>';
  sorted.forEach(name => {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    select.appendChild(opt);
  });
  const keep = sorted.includes(currentValue);
  if (keep) select.value = currentValue;
  return keep;
}

// ============================================================
// Modal-only row editors
// ============================================================

export function makePriceRow(p, tpl) {
  const row = tpl.content.firstElementChild.cloneNode(true);
  row.querySelector(".rf-spec").value = p.spec || "";
  row.querySelector(".rf-unit").value = p.unit || "";
  row.querySelector(".rf-price").value = p.price ?? "";
  row.querySelector(".row-remove").addEventListener("click", () => row.remove());
  return row;
}

export function renderPriceRows(container, prices, tpl) {
  container.innerHTML = "";
  const list = prices.length ? prices : [{ spec: "", unit: "", price: "" }];
  list.forEach(p => container.appendChild(makePriceRow(p, tpl)));
}

export function makeSupplierRow(s, tpl) {
  const row = tpl.content.firstElementChild.cloneNode(true);
  row.querySelector(".rf-name").value = s.name || "";
  row.querySelector(".rf-region").value = s.region || "";
  row.querySelector(".rf-contact").value = s.contact || "";
  row.querySelector(".row-remove").addEventListener("click", () => row.remove());
  return row;
}

export function renderSupplierRows(container, suppliers, tpl) {
  container.innerHTML = "";
  const list = suppliers.length ? suppliers : [{ name: "", region: "", contact: "" }];
  list.forEach(s => container.appendChild(makeSupplierRow(s, tpl)));
}

/** Render a 12-input grid for editing the monthly purchase counts. */
export function renderFreqEditor(container, counts) {
  const values = normalizeCounts(counts);
  container.innerHTML = "";
  for (let m = 1; m <= 12; m++) {
    const cell = document.createElement("label");
    cell.className = "freq-edit-cell";
    const label = document.createElement("span");
    label.textContent = `${m}월`;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.step = "1";
    input.value = String(values[m - 1]);
    input.dataset.month = String(m);
    input.inputMode = "numeric";
    cell.appendChild(label);
    cell.appendChild(input);
    container.appendChild(cell);
  }
}

/** Rebuild the color chip row inside the modal (uses the modal's own Set). */
export function rebuildFormColorChips(container, colors, selected) {
  container.innerHTML = "";
  colors.forEach(color => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.setAttribute("aria-pressed", selected.has(color) ? "true" : "false");
    const sw = document.createElement("span");
    sw.className = "swatch";
    sw.style.background = colorFor(color);
    chip.appendChild(sw);
    const label = document.createElement("span");
    label.textContent = color;
    chip.appendChild(label);
    chip.addEventListener("click", () => {
      if (selected.has(color)) {
        selected.delete(color);
        chip.setAttribute("aria-pressed", "false");
      } else {
        selected.add(color);
        chip.setAttribute("aria-pressed", "true");
      }
    });
    container.appendChild(chip);
  });
}
