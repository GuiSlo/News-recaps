const LIGHT_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DARK_STYLE = "https://tiles.openfreemap.org/styles/liberty";

export class NewsGlobe {
  constructor(containerId, { onMarkerSelect } = {}) {
    this.containerId = containerId;
    this.onMarkerSelect = onMarkerSelect;
    this.map = null;
    this.markers = new Map();
    this.items = [];
    this.activeId = null;
    this.isLoaded = false;

    this._init();
  }

  _init() {
    if (typeof window.maplibregl === "undefined") {
      return;
    }

    this.map = new window.maplibregl.Map({
      container: this.containerId,
      style: LIGHT_STYLE,
      center: [12.49, 32.0],
      zoom: 1.45,
      maxPitch: 75,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
    });

    this.map.addControl(
      new window.maplibregl.NavigationControl({ showCompass: true, showZoom: true }),
      "top-right"
    );

    this.map.on("style.load", () => {
      this.isLoaded = true;
      try {
        this.map.setProjection({ type: "globe" });
      } catch {
        // Fallback silenzioso su browser senza supporto globe
      }
      this._renderMarkers();
    });
  }

  setTheme(theme) {
    if (!this.map) return;
    const styleUrl = theme === "dark" ? DARK_STYLE : LIGHT_STYLE;
    if (this.map._requestedStyleUrl === styleUrl) return;
    this.map._requestedStyleUrl = styleUrl;
  }

  setItems(items, mode = "daily") {
    this.items = items || [];
    this.mode = mode;
    this._renderMarkers();
  }

  _clearMarkers() {
    for (const entry of this.markers.values()) {
      entry.marker.remove();
    }
    this.markers.clear();
  }

  _renderMarkers() {
    if (!this.map) return;
    this._clearMarkers();

    this.items.forEach((item, idx) => {
      const loc = item.location;
      if (!loc || typeof loc.lng !== "number" || typeof loc.lat !== "number") return;

      const el = document.createElement("button");
      el.type = "button";
      const catClass = this.mode === "weekly" ? "cat-weekly" : `cat-${item.category || "esteri"}`;
      el.className = `news-marker ${catClass}`;
      el.textContent = String(idx + 1).padStart(2, "0");
      el.setAttribute("aria-label", `${item.title} (${loc.name})`);
      el.title = `${loc.name}, ${loc.country}`;

      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.focusItem(item.id);
        if (this.onMarkerSelect) this.onMarkerSelect(item.id);
      });

      const popupHtml = `
        <div style="font-family:system-ui,sans-serif;max-width:220px;color:#111827">
          <div style="font-size:11px;font-weight:700;color:#0284c7;margin-bottom:2px">
            ${escapeHtml(loc.name)}, ${escapeHtml(loc.country)}
          </div>
          <div style="font-size:12px;font-weight:700;line-height:1.3">
            ${escapeHtml(item.title)}
          </div>
        </div>
      `;
      const popup = new window.maplibregl.Popup({ offset: 18, closeButton: false }).setHTML(popupHtml);

      const marker = new window.maplibregl.Marker({ element: el })
        .setLngLat([loc.lng, loc.lat])
        .setPopup(popup)
        .addTo(this.map);

      this.markers.set(item.id, { marker, el, loc });
    });

    if (this.activeId) {
      this.highlightMarker(this.activeId);
    }
  }

  highlightMarker(itemId) {
    this.activeId = itemId;
    for (const [id, entry] of this.markers.entries()) {
      entry.el.classList.toggle("active", id === itemId);
    }
  }

  focusItem(itemId, { openPopup = true } = {}) {
    const entry = this.markers.get(itemId);
    if (!entry || !this.map) return;
    this.highlightMarker(itemId);
    const isMobileBg = window.innerWidth <= 980;
    this.map.flyTo({
      center: [entry.loc.lng, entry.loc.lat],
      zoom: isMobileBg ? 3.9 : 4.3,
      offset: [0, 0],
      speed: 1.25,
      curve: 1.3,
      essential: true,
    });
    const popup = entry.marker.getPopup();
    if (openPopup && popup && !popup.isOpen()) {
      entry.marker.togglePopup();
    }
  }

  setVerticalShift(px) {
    const canvas = document.getElementById(this.containerId);
    if (!canvas) return;
    canvas.style.transform = px ? `translate3d(0, ${px.toFixed(1)}px, 0)` : "";
  }

  resetView() {
    this.highlightMarker(null);
    if (!this.map) return;
    for (const entry of this.markers.values()) {
      const popup = entry.marker.getPopup();
      if (popup && popup.isOpen()) entry.marker.togglePopup();
    }
    this.map.flyTo({
      center: [12.49, 28.0],
      zoom: 1.45,
      pitch: 0,
      bearing: 0,
      speed: 1.1,
      essential: true,
    });
  }

  resize() {
    if (this.map) {
      setTimeout(() => this.map.resize(), 260);
    }
  }
}

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
