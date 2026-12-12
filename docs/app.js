import { NewsGlobe } from "./globe.js";

const CATEGORY_LABELS = {
  italia: "Italia",
  esteri: "Esteri",
  sotto_riportata: "Poco coperta",
};

const state = {
  index: null,
  mode: "daily",
  date: null,
  edition: null,
  activeItemId: null,
};

const el = {
  btnDaily: document.getElementById("btn-mode-daily"),
  btnWeekly: document.getElementById("btn-mode-weekly"),
  btnNotify: document.getElementById("btn-notify"),
  notifyDot: document.getElementById("notify-dot"),
  notifyModal: document.getElementById("notify-modal"),
  notifyBackdrop: document.getElementById("notify-backdrop"),
  btnCloseNotify: document.getElementById("btn-close-notify"),
  btnEnableBrowserNotify: document.getElementById("btn-enable-browser-notify"),
  browserNotifyStatus: document.getElementById("browser-notify-status"),
  rssUrlText: document.getElementById("rss-url-text"),
  btnCopyRss: document.getElementById("btn-copy-rss"),
  btnArchive: document.getElementById("btn-archive"),
  btnCloseArchive: document.getElementById("btn-close-archive"),
  archiveBackdrop: document.getElementById("archive-backdrop"),
  archiveDrawer: document.getElementById("archive-drawer"),
  archiveList: document.getElementById("archive-list"),
  btnTheme: document.getElementById("btn-theme"),
  btnResetGlobe: document.getElementById("btn-globe-reset"),
  btnExpandGlobe: document.getElementById("btn-globe-expand"),
  globeCard: document.getElementById("globe-card"),
  globePinCount: document.getElementById("globe-pin-count"),
  globeActivePlace: document.getElementById("globe-active-place"),
  globeLegend: document.getElementById("globe-legend"),
  confirmedBanner: document.getElementById("confirmed-banner"),
  confirmedWeekday: document.getElementById("confirmed-weekday"),
  editionSummary: document.getElementById("edition-summary"),
  cardsContainer: document.getElementById("cards-container"),
  auditContainer: document.getElementById("audit-container"),
  currentDateLabel: document.getElementById("current-date-label"),
  topbarSubtitle: document.getElementById("topbar-subtitle"),
};

const globe = new NewsGlobe("globe-map", {
  onMarkerSelect: (itemId) => {
    selectCard(itemId, { scrollIntoView: true, focusGlobe: false });
  },
});

initTheme();
syncTopbarHeight();
bindEvents();
registerSW();
bootstrap();

function syncTopbarHeight() {
  const topbar = document.querySelector(".topbar");
  if (!topbar) return;
  const update = () => {
    document.documentElement.style.setProperty("--topbar-h", `${topbar.offsetHeight}px`);
  };
  update();
  if ("ResizeObserver" in window) {
    new ResizeObserver(update).observe(topbar);
  } else {
    window.addEventListener("resize", update);
  }
}

async function bootstrap() {
  try {
    const resp = await fetch(`data/index.json?t=${Date.now()}`);
    if (!resp.ok) throw new Error("Indice non trovato");
    state.index = await resp.json();

    const parsedHash = parseHash();
    if (parsedHash) {
      state.mode = parsedHash.mode;
      state.date = parsedHash.date;
    } else {
      state.mode = "daily";
      state.date = state.index.latest_daily || state.index.latest_weekly;
      if (!state.index.latest_daily && state.index.latest_weekly) {
        state.mode = "weekly";
      }
    }

    updateModeButtons();
    renderArchiveList();
    checkNewEditionNotification();
    await loadEdition(state.mode, state.date);
  } catch (err) {
    el.confirmedBanner.textContent = "Nessuna rassegna disponibile";
    el.editionSummary.textContent =
      "Carica o genera la prima edizione in docs/data/ per iniziare.";
    console.error(err);
  }
}

function parseHash() {
  const raw = window.location.hash.replace(/^#/, "");
  const match = raw.match(/^(daily|weekly)\/(\d{4}-\d{2}-\d{2})$/);
  if (!match) return null;
  return { mode: match[1], date: match[2] };
}

async function loadEdition(mode, dateStr) {
  state.mode = mode;
  updateModeButtons();

  const entries = (state.index && state.index[mode]) || [];
  let targetDate = dateStr;
  if (!targetDate || !entries.some((e) => e.date === targetDate)) {
    targetDate = entries[0]?.date || null;
  }

  if (!targetDate) {
    state.edition = null;
    renderEmpty(mode);
    return;
  }

  state.date = targetDate;
  window.history.replaceState(null, "", `#${mode}/${targetDate}`);
  el.currentDateLabel.textContent = formatDateShort(targetDate);

  const path = `data/${mode}/${targetDate}.json?t=${Date.now()}`;
  const resp = await fetch(path);
  if (!resp.ok) {
    renderEmpty(mode);
    return;
  }

  state.edition = await resp.json();
  renderEdition();
  renderArchiveList();
}

function renderEmpty(mode) {
  el.confirmedBanner.textContent =
    mode === "daily" ? "Nessuna edizione quotidiana" : "Nessuna edizione domenicale";
  if (el.confirmedWeekday) el.confirmedWeekday.textContent = "";
  el.editionSummary.textContent =
    "Appena il workflow o lo script locale genererà l'edizione, apparirà qui automaticamente.";
  el.cardsContainer.innerHTML = `<div class="empty-state">Nessun contenuto disponibile per questa sezione.</div>`;
  el.auditContainer.hidden = true;
  globe.setItems([], mode);
  el.globePinCount.textContent = "0 pin";
  el.globeActivePlace.textContent = "Vista globale";
}

function renderEdition() {
  const ed = state.edition;
  if (!ed) return;

  const isDaily = state.mode === "daily";
  el.topbarSubtitle.textContent = isDaily
    ? `Quotidiana · ${formatDateShort(ed.date)}`
    : `Settimanale · ${formatDateShort(ed.date)}`;

  el.confirmedBanner.textContent = formatDateHero(ed.date);
  if (el.confirmedWeekday) {
    el.confirmedWeekday.textContent = formatWeekdayHero(ed.date, isDaily, ed.week_start);
  }
  el.editionSummary.textContent = ed.edition_summary || "";

  el.globeLegend.innerHTML = isDaily
    ? `
      <span class="legend-item"><i class="dot dot-italia"></i>Italia</span>
      <span class="legend-item"><i class="dot dot-esteri"></i>Esteri</span>
      <span class="legend-item"><i class="dot dot-sotto"></i>Poco coperta</span>
    `
    : `<span class="legend-item"><i class="dot dot-weekly"></i>Dossier geopolitico settimanale</span>`;

  const visibleItems = isDaily ? ed.events || [] : ed.dossiers || [];

  globe.setItems(visibleItems, state.mode);
  el.globePinCount.textContent = `${visibleItems.length} pin`;
  el.globeActivePlace.textContent = "Vista globale";

  el.cardsContainer.innerHTML = visibleItems
    .map((item, idx) => (isDaily ? renderDailyCard(item, idx) : renderWeeklyCard(item, idx)))
    .join("");

  if (!isDaily && ed.sources_audit) {
    el.auditContainer.hidden = false;
    el.auditContainer.innerHTML = renderAuditCard(ed.sources_audit);
  } else {
    el.auditContainer.hidden = true;
    el.auditContainer.innerHTML = "";
  }

  bindCardInteractions();
  setupMobileGlobeChoreography();
}

function renderDailyCard(item, idx) {
  const catLabel = CATEGORY_LABELS[item.category] || item.category;
  const catClass = `cat-${item.category}`;
  const ctx = item.context_box || {};
  const summaryHtml = linkifyCitations(item.summary, item.sources);

  return `
    <article class="news-card" id="card-${escapeAttr(item.id)}" data-id="${escapeAttr(item.id)}">
      <div class="card-meta">
        <span class="index-pill">${String(idx + 1).padStart(2, "0")}</span>
        <span class="cat-pill ${catClass}">${escapeHtml(catLabel)}</span>
        <button class="loc-btn" type="button" data-focus-id="${escapeAttr(item.id)}">
          📍 ${escapeHtml(item.location.name)}, ${escapeHtml(item.location.country)}
        </button>
        <span class="time-label">${escapeHtml(item.published_window)}</span>
      </div>
      <h2 class="card-title">${escapeHtml(item.title)}</h2>
      <p class="card-summary">${summaryHtml}</p>
      <div class="sources-row">
        ${(item.sources || [])
          .map(
            (src) => `
          <a class="source-pill" href="${escapeAttr(src.url)}" target="_blank" rel="noopener noreferrer">
            <span>[${src.index}]</span>
            <span>${escapeHtml(src.name)}</span>
          </a>`
          )
          .join("")}
      </div>
      <button class="context-toggle" type="button" aria-expanded="false" data-toggle-ctx="${escapeAttr(item.id)}">
        <span>Contesto &amp; Dettagli (Luogo, Personaggi, Politica, Acronimi)</span>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <div class="context-panel" id="ctx-${escapeAttr(item.id)}" hidden>
        <div class="ctx-block">
          <h4>Luogo &amp; Rilevanza</h4>
          <p>${escapeHtml(ctx.place_context)}</p>
        </div>
        ${renderDailyFigures(ctx.key_figures)}
        <div class="ctx-block">
          <h4>Politica &amp; Orientamenti</h4>
          <p>${escapeHtml(ctx.politics_and_bias)}</p>
        </div>
        ${renderAcronyms(ctx.acronyms)}
        <div class="ctx-block">
          <h4>Pregressi Essenziali</h4>
          <p>${escapeHtml(ctx.background)}</p>
        </div>
      </div>
    </article>
  `;
}

function renderWeeklyCard(item, idx) {
  const ctx = item.context_box || {};
  const summaryHtml = linkifyCitations(item.executive_summary, item.sources);

  return `
    <article class="news-card" id="card-${escapeAttr(item.id)}" data-id="${escapeAttr(item.id)}">
      <div class="card-meta">
        <span class="index-pill">D${String(idx + 1).padStart(2, "0")}</span>
        <span class="cat-pill cat-weekly">${escapeHtml(item.region)}</span>
        <button class="loc-btn" type="button" data-focus-id="${escapeAttr(item.id)}">
          📍 ${escapeHtml(item.location.name)}, ${escapeHtml(item.location.country)}
        </button>
      </div>
      <h2 class="card-title">${escapeHtml(item.title)}</h2>
      <p class="card-summary">${summaryHtml}</p>
      <div class="sources-row">
        ${(item.sources || [])
          .map(
            (src) => `
          <a class="source-pill" href="${escapeAttr(src.url)}" target="_blank" rel="noopener noreferrer">
            <span>[${src.index}]</span>
            <span>${escapeHtml(src.name)}</span>
          </a>`
          )
          .join("")}
      </div>
      <button class="context-toggle" type="button" aria-expanded="false" data-toggle-ctx="${escapeAttr(item.id)}">
        <span>Dossier Contesto (Pregressi, Orientamenti Politici, Personaggi, Acronimi)</span>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <div class="context-panel" id="ctx-${escapeAttr(item.id)}" hidden>
        <div class="ctx-block">
          <h4>Pregressi Storici &amp; Diplomatici</h4>
          <p>${escapeHtml(ctx.historical_background)}</p>
        </div>
        <div class="ctx-block">
          <h4>Orientamenti Politici &amp; Interessi</h4>
          <p>${escapeHtml(ctx.political_alignments)}</p>
        </div>
        ${renderWeeklyFigures(ctx.key_figures)}
        ${renderAcronyms(ctx.acronyms)}
      </div>
    </article>
  `;
}

function renderAuditCard(audit) {
  return `
    <section class="audit-card">
      <div class="audit-header">
        <div>
          <h2 class="card-title" style="margin:0">Valutazione Finale delle Fonti</h2>
          <p class="drawer-sub">Sintesi critica e affidabilità complessiva della settimana</p>
        </div>
        <div class="score-badge">${audit.score}<span>/10</span></div>
      </div>
      <p class="card-summary">${escapeHtml(audit.summary)}</p>
      <div class="ctx-block">
        <h4>Motivazione del Punteggio</h4>
        <p>${escapeHtml(audit.score_rationale)}</p>
      </div>
      <div class="audit-breakdown">
        ${(audit.source_breakdown || [])
          .map(
            (item) => `
          <div class="audit-source-item">
            <strong>${escapeHtml(item.name)}</strong> · <em>${escapeHtml(item.type)}</em><br />
            <span>${escapeHtml(item.reliability_note)}</span>
          </div>`
          )
          .join("")}
      </div>
    </section>
  `;
}

function renderDailyFigures(figures) {
  if (!figures || !figures.length) return "";
  return `
    <div class="ctx-block">
      <h4>Personaggi Chiave</h4>
      <div class="figures-list">
        ${figures
          .map(
            (fig) => `
          <div class="figure-item">
            <strong>${escapeHtml(fig.name)}</strong> — <em>${escapeHtml(fig.role)}</em><br />
            <span>${escapeHtml(fig.brief_bio)}</span>
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderWeeklyFigures(figures) {
  if (!figures || !figures.length) return "";
  return `
    <div class="ctx-block">
      <h4>Personaggi Chiave &amp; Profilo</h4>
      <div class="figures-list">
        ${figures
          .map(
            (fig) => `
          <div class="figure-item">
            <strong>${escapeHtml(fig.name)}</strong> — <em>${escapeHtml(fig.role)}</em><br />
            <span>${escapeHtml(fig.profile)}</span>
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderAcronyms(acronyms) {
  if (!acronyms || !acronyms.length) return "";
  return `
    <div class="ctx-block">
      <h4>Acronimi Spiegati</h4>
      <div class="acronyms-list">
        ${acronyms
          .map(
            (acr) => `
          <div class="acronym-item">
            <strong>${escapeHtml(acr.term)}</strong>: ${escapeHtml(acr.meaning)}
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function bindCardInteractions() {
  document.querySelectorAll("[data-focus-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-focus-id");
      selectCard(id, { scrollIntoView: false, focusGlobe: true });
    });
  });

  document.querySelectorAll("[data-toggle-ctx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-toggle-ctx");
      const panel = document.getElementById(`ctx-${id}`);
      const isOpen = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!isOpen));
      panel.hidden = isOpen;
      if (!isOpen) {
        selectCard(id, { scrollIntoView: false, focusGlobe: true });
      }
    });
  });
}

function selectCard(itemId, { scrollIntoView = false, focusGlobe = true } = {}) {
  state.activeItemId = itemId;
  document.querySelectorAll(".news-card").forEach((card) => {
    card.classList.toggle("active", card.getAttribute("data-id") === itemId);
  });

  const items = state.mode === "daily" ? state.edition?.events || [] : state.edition?.dossiers || [];
  const found = items.find((i) => i.id === itemId);
  if (found?.location) {
    el.globeActivePlace.textContent = `${found.location.name}, ${found.location.country}`;
  }

  if (focusGlobe) {
    globe.focusItem(itemId);
  } else {
    globe.highlightMarker(itemId);
  }

  if (scrollIntoView) {
    const target = document.getElementById(`card-${itemId}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
}

function renderArchiveList() {
  if (!state.index) return;
  const daily = state.index.daily || [];
  const weekly = state.index.weekly || [];

  const renderSection = (title, mode, items) => {
    if (!items.length) return "";
    return `
      <div class="archive-section-title">${title}</div>
      ${items
        .map((item) => {
          const isCurrent = state.mode === mode && state.date === item.date;
          const badge =
            mode === "weekly" && item.sources_score
              ? `Voto fonti: ${item.sources_score}/10`
              : `${item.count} ${mode === "daily" ? "notizie" : "dossier"}`;
          return `
            <button class="archive-item ${isCurrent ? "active" : ""}" data-arch-mode="${mode}" data-arch-date="${item.date}">
              <div class="archive-item-top">
                <span>${formatDateLong(item.date)}</span>
                <span>${badge}</span>
              </div>
              <div class="archive-item-sub">${escapeHtml(item.summary)}</div>
            </button>
          `;
        })
        .join("")}
    `;
  };

  el.archiveList.innerHTML =
    renderSection("Rassegne Domenicali", "weekly", weekly) +
    renderSection("Rassegne Quotidiane (24h)", "daily", daily);

  el.archiveList.querySelectorAll("[data-arch-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const m = btn.getAttribute("data-arch-mode");
      const d = btn.getAttribute("data-arch-date");
      closeArchive();
      await loadEdition(m, d);
    });
  });
}

function bindEvents() {
  el.btnDaily.addEventListener("click", () => {
    if (state.mode !== "daily") loadEdition("daily", state.index?.latest_daily);
  });

  el.btnWeekly.addEventListener("click", () => {
    if (state.mode !== "weekly") loadEdition("weekly", state.index?.latest_weekly);
  });

  el.btnResetGlobe.addEventListener("click", () => {
    el.globeActivePlace.textContent = "Vista globale";
    globe.resetView();
  });

  el.btnExpandGlobe.addEventListener("click", () => {
    const expanded = el.globeCard.classList.toggle("expanded");
    el.btnExpandGlobe.setAttribute("aria-expanded", String(expanded));
    el.btnExpandGlobe.textContent = expanded ? "Riduci" : "Espandi";
    globe.resize();
  });

  el.btnArchive.addEventListener("click", () => {
    el.archiveDrawer.setAttribute("aria-hidden", "false");
  });

  el.btnCloseArchive.addEventListener("click", closeArchive);
  el.archiveBackdrop.addEventListener("click", closeArchive);

  el.btnTheme.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next, { persist: true });
  });

  if (el.btnNotify) {
    el.btnNotify.addEventListener("click", openNotifyModal);
    el.btnCloseNotify.addEventListener("click", closeNotifyModal);
    el.notifyBackdrop.addEventListener("click", closeNotifyModal);
    el.btnEnableBrowserNotify.addEventListener("click", requestBrowserNotifications);
    el.btnCopyRss.addEventListener("click", copyRssUrl);
  }

  window.addEventListener("hashchange", () => {
    const parsed = parseHash();
    if (parsed) loadEdition(parsed.mode, parsed.date);
  });
}

function closeArchive() {
  el.archiveDrawer.setAttribute("aria-hidden", "true");
}

function openNotifyModal() {
  if (el.rssUrlText) {
    el.rssUrlText.textContent = new URL("feed.xml", window.location.href).href;
  }
  updateNotifyStatusText();
  el.notifyModal.setAttribute("aria-hidden", "false");
  if (el.notifyDot) el.notifyDot.hidden = true;
}

function closeNotifyModal() {
  el.notifyModal.setAttribute("aria-hidden", "true");
}

function updateNotifyStatusText() {
  if (!el.browserNotifyStatus) return;
  if (!("Notification" in window)) {
    el.browserNotifyStatus.textContent = "Notifiche browser non supportate su questo browser (usa ntfy o RSS).";
    return;
  }
  const map = {
    granted: "Notifiche attive.",
    denied: "Notifiche bloccate nelle impostazioni del browser.",
    default: "Non ancora attivate.",
  };
  el.browserNotifyStatus.textContent = `Stato: ${map[Notification.permission] || Notification.permission}`;
}

async function requestBrowserNotifications() {
  if (!("Notification" in window)) {
    updateNotifyStatusText();
    return;
  }
  const perm = await Notification.requestPermission();
  updateNotifyStatusText();
  if (perm === "granted") {
    new Notification("Cronaca & Geopolitica", {
      body: "Notifiche attivate per le nuove rassegne quotidiane e domenicali.",
      icon: "icon.svg",
    });
  }
}

async function copyRssUrl() {
  const rssUrl = new URL("feed.xml", window.location.href).href;
  try {
    await navigator.clipboard.writeText(rssUrl);
    el.btnCopyRss.textContent = "Copiato!";
    setTimeout(() => {
      el.btnCopyRss.textContent = "Copia link";
    }, 1800);
  } catch {
    el.btnCopyRss.textContent = "Seleziona URL";
  }
}

function checkNewEditionNotification() {
  if (!state.index) return;
  const lastDaily = localStorage.getItem("cronaca-last-seen-daily");
  const lastWeekly = localStorage.getItem("cronaca-last-seen-weekly");
  const newDaily = state.index.latest_daily && lastDaily && state.index.latest_daily !== lastDaily;
  const newWeekly = state.index.latest_weekly && lastWeekly && state.index.latest_weekly !== lastWeekly;

  if ((newDaily || newWeekly) && el.notifyDot) {
    el.notifyDot.hidden = false;
    if ("Notification" in window && Notification.permission === "granted") {
      const msg = newWeekly
        ? `Nuovo Dossier Domenicale (${formatDateShort(state.index.latest_weekly)})`
        : `Nuova Rassegna 24h (${formatDateShort(state.index.latest_daily)})`;
      new Notification("Nuova rassegna disponibile", { body: msg, icon: "icon.svg" });
    }
  }

  if (state.index.latest_daily) {
    localStorage.setItem("cronaca-last-seen-daily", state.index.latest_daily);
  }
  if (state.index.latest_weekly) {
    localStorage.setItem("cronaca-last-seen-weekly", state.index.latest_weekly);
  }
}

let mobileAnimRaf = null;
let mobileScrollHandler = null;
let currentShiftPx = 0;
let targetShiftPx = 0;

function setupMobileGlobeChoreography() {
  if (mobileScrollHandler) {
    window.removeEventListener("scroll", mobileScrollHandler);
    window.removeEventListener("resize", mobileScrollHandler);
    mobileScrollHandler = null;
  }
  if (mobileAnimRaf) {
    window.cancelAnimationFrame(mobileAnimRaf);
    mobileAnimRaf = null;
  }

  const animateShift = () => {
    const diff = targetShiftPx - currentShiftPx;
    if (Math.abs(diff) < 0.35) {
      currentShiftPx = targetShiftPx;
      globe.setVerticalShift(currentShiftPx);
      mobileAnimRaf = null;
      return;
    }
    currentShiftPx += diff * 0.1;
    globe.setVerticalShift(currentShiftPx);
    mobileAnimRaf = window.requestAnimationFrame(animateShift);
  };

  const update = () => {
    if (window.innerWidth > 980) {
      targetShiftPx = 0;
      currentShiftPx = 0;
      globe.setVerticalShift(0);
      return;
    }

    const cards = Array.from(document.querySelectorAll(".news-card"));
    if (!cards.length) {
      targetShiftPx = 0;
      return;
    }

    const vh = window.innerHeight;
    let activeCard = cards[0];
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      if (rect.top <= vh * 0.58) {
        activeCard = card;
      } else {
        break;
      }
    }

    const activeRect = activeCard.getBoundingClientRect();
    const startBottom = vh * 0.92;
    const endBottom = vh * 0.30;
    const rawT = Math.min(
      1,
      Math.max(0, (startBottom - activeRect.bottom) / (startBottom - endBottom))
    );
    const smoothT = rawT * rawT * (3 - 2 * rawT);
    targetShiftPx = (1 - smoothT) * (vh * 0.1);
    if (!mobileAnimRaf) {
      mobileAnimRaf = window.requestAnimationFrame(animateShift);
    }

    const itemId = activeCard.getAttribute("data-id");
    if (itemId && itemId !== state.activeItemId) {
      state.activeItemId = itemId;
      cards.forEach((c) => c.classList.toggle("active", c.getAttribute("data-id") === itemId));
      const items =
        state.mode === "daily" ? state.edition?.events || [] : state.edition?.dossiers || [];
      const found = items.find((i) => i.id === itemId);
      if (found?.location) {
        el.globeActivePlace.textContent = `${found.location.name}, ${found.location.country}`;
      }
      globe.focusItem(itemId, { openPopup: false });
    }
  };

  mobileScrollHandler = update;
  window.addEventListener("scroll", mobileScrollHandler, { passive: true });
  window.addEventListener("resize", mobileScrollHandler, { passive: true });
  update();
}

function updateModeButtons() {
  const isDaily = state.mode === "daily";
  el.btnDaily.classList.toggle("active", isDaily);
  el.btnDaily.setAttribute("aria-selected", String(isDaily));
  el.btnWeekly.classList.toggle("active", !isDaily);
  el.btnWeekly.setAttribute("aria-selected", String(!isDaily));
}

function initTheme() {
  const saved = localStorage.getItem("cronaca-theme");
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  applyTheme(saved || (media?.matches ? "dark" : "light"), { persist: false });

  if (media?.addEventListener) {
    media.addEventListener("change", (ev) => {
      if (!localStorage.getItem("cronaca-theme")) {
        applyTheme(ev.matches ? "dark" : "light", { persist: false });
      }
    });
  }
}

function applyTheme(theme, { persist = false } = {}) {
  document.documentElement.setAttribute("data-theme", theme);
  if (persist) {
    localStorage.setItem("cronaca-theme", theme);
  }
  globe.setTheme(theme);
}

function linkifyCitations(text, sources = []) {
  const safe = escapeHtml(text || "");
  const sourceMap = new Map(sources.map((s) => [String(s.index), s]));
  return safe.replace(/\[(\d+)\]/g, (match, num) => {
    const src = sourceMap.get(num);
    if (!src) return match;
    return `<a class="inline-cite" href="${escapeAttr(src.url)}" target="_blank" rel="noopener noreferrer" title="${escapeAttr(src.name)}: ${escapeAttr(src.title)}">[${num}]</a>`;
  });
}

function formatDateShort(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function formatDateHero(iso) {
  if (!iso) return "";
  const dt = new Date(`${iso}T12:00:00`);
  const day = dt.getDate();
  const monthRaw = dt.toLocaleDateString("it-IT", { month: "long" });
  const month = monthRaw.charAt(0).toUpperCase() + monthRaw.slice(1);
  return `${day} ${month} ${dt.getFullYear()}`;
}

function formatWeekdayHero(iso, isDaily, weekStart) {
  if (!iso) return "";
  const dt = new Date(`${iso}T12:00:00`);
  const weekdayRaw = dt.toLocaleDateString("it-IT", { weekday: "long" });
  const weekday = weekdayRaw.charAt(0).toUpperCase() + weekdayRaw.slice(1);
  if (isDaily) return weekday;
  if (weekStart) {
    return `${weekday} · Settimana ${formatDateShort(weekStart)} – ${formatDateShort(iso)}`;
  }
  return `${weekday} · Edizione Settimanale`;
}

function formatDateLong(iso) {
  if (!iso) return "";
  const dt = new Date(`${iso}T12:00:00`);
  return dt.toLocaleDateString("it-IT", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(text) {
  return escapeHtml(text).replaceAll("'", "&#39;");
}

function registerSW() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}
