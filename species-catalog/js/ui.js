/**
 * UI orchestration layer: element cache, top-level render, filter refresh,
 * toast, theme toggle. Reads from state, doesn't mutate business data.
 *
 * The rest of the app talks to the DOM through this module (plus modal.js
 * for the species editor). Keeps DOM concerns from bleeding into
 * business modules like filter.js / storage.js.
 */

import { state } from "./state.js";
import { applyPipeline } from "./filter.js";
import { enrichAllSpecies } from "./stats.js";
import {
  createCard,
  buildMonthGrid,
  buildChips,
  populateSupplierOptions
} from "./components.js";
import { hydrateCardPhotos } from "./cardPhotos.js";
import { guideOnlyCards } from "./guideCards.js";
import { load as loadGuide, listLoaded as listGuide, status as guideStatus }
  from "./plantGuideStore.js";

/** Cached top-level DOM references. Filled once by cacheElements(). */
export const els = {};

const CACHED_IDS = [
  "cardGrid", "emptyState", "resultCount",
  "searchInput", "monthGrid", "categoryChips", "colorChips",
  "supplierSelect", "minPrice", "maxPrice",
  "sortSelect", "resetBtn", "themeToggle",
  "cardTemplate", "modal", "toast",
  "addBtn", "addInvoiceBtn", "exportBtn", "importFile", "resetSeedBtn"
];

/** Look up every top-level element the app touches. Call once at startup. */
export function cacheElements() {
  for (const id of CACHED_IDS) els[id] = document.getElementById(id);
}

/**
 * Render the filtered + sorted card grid.
 *
 * Each Species record is first enriched via `enrichAllSpecies()` — that
 * step overlays derived fields (`prices`, `purchaseCounts`, `stats.*`)
 * computed from `state.data.invoices` + `state.data.invoiceItems`. The
 * filter / sort / card-render code below sees the enriched shape and
 * doesn't need to know these values are computed.
 *
 * @param {{onEdit:(id:string)=>void, onDelete:(id:string)=>void}} handlers
 */
export function render(handlers) {
  const enriched = enrichAllSpecies(
    state.data.species,
    state.data.invoices,
    state.data.invoiceItems
  );
  // 도감(책)에만 있는 식물을 조회 전용 카드로 함께 보인다 — 화면에서만 합치고
  // state.data.species 에는 넣지 않는다(저장·동기화 대상 아님). 도감 JSON 이
  // 아직 안 왔으면 받아 온 뒤 한 번 더 그린다.
  const guideCards = guideStatus().loaded ? guideOnlyCards(listGuide(), state.data.species) : [];
  if (!guideStatus().loaded && !guideLoadStarted) {
    guideLoadStarted = true;
    loadGuide().then(res => { if (res?.ok) render(handlers); }).catch(() => {});
  }
  const withGuide = handlers.onOpenGuide ? handlers : { ...handlers, onOpenGuide: openGuideCard };
  const list = applyPipeline([...enriched, ...guideCards], state.filters, state.sort);
  els.resultCount.textContent = list.length;
  els.cardGrid.innerHTML = "";

  if (!list.length) {
    els.emptyState.hidden = false;
    return;
  }
  els.emptyState.hidden = true;

  const frag = document.createDocumentFragment();
  list.forEach(sp => frag.appendChild(createCard(sp, els.cardTemplate, withGuide)));
  els.cardGrid.appendChild(frag);
  // 저장된 사진이 없는 카드에 국립수목원 사진을 붙인다 (조회 전용, 비동기).
  hydrateCardPhotos(els.cardGrid);
}

/** 도감 JSON 로드는 한 번만 시작한다 (render 가 자주 불려도). */
let guideLoadStarted = false;

/** 도감 카드 → 도감 모달의 그 항목 상세. 모달 모듈은 index.html 이 이미 올렸다. */
async function openGuideCard(card) {
  try {
    const mod = await import("./plantGuideModal.js");
    await mod.openGuideEntry?.(card.guideId);
  } catch (err) {
    console.warn("[ui] 도감 상세를 열지 못했습니다:", err?.message || err);
  }
}

/**
 * Rebuild the filter rail. Called after data (or master lists) change so
 * that new categories / colors / suppliers show up as chips or options.
 * @param {Function} onFilterChange usually a re-render callback
 */
export function refreshFilterUi(onFilterChange) {
  buildMonthGrid(els.monthGrid, state.filters.months, onFilterChange);
  buildChips(els.categoryChips, state.data.categories, state.filters.categories, {}, onFilterChange);
  buildChips(els.colorChips, state.data.colors, state.filters.colors, { withSwatch: true }, onFilterChange);
  const prev = els.supplierSelect.value;
  const kept = populateSupplierOptions(els.supplierSelect, state.data.species, prev);
  if (!kept) state.filters.supplier = "";
}

let toastTimer = null;
/**
 * Show a short toast message at the bottom of the screen.
 * @param {string} msg
 * @param {number} [ms=2000]
 */
export function toast(msg, ms = 2000) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, ms);
}

/**
 * Cycle theme: dark ↔ light. If nothing was explicitly chosen yet, pick the
 * opposite of what the OS prefers so the toggle always visibly changes.
 */
export function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme");
  const next =
    current === "dark" ? "light"
    : current === "light" ? "dark"
    : (matchMedia("(prefers-color-scheme: dark)").matches ? "light" : "dark");
  document.documentElement.setAttribute("data-theme", next);
}
