import * as topojson from "https://cdn.jsdelivr.net/npm/topojson-client@3/+esm";

const WORLD_ATLAS_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json";
const GLYPHS_URL = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

const PALETTES = {
  light: {
    ocean: "#38bdf8",
    graticule: "rgba(255, 255, 255, 0.28)",
    equator: "rgba(255, 255, 255, 0.55)",
    coastGlow: "#0284c7",
    border: "#ffffff",
    labelColor: "#0f172a",
    labelHalo: "rgba(255, 255, 255, 0.9)",
    skyColor: "#7dd3fc",
    horizonColor: "#e0f2fe",
    countries: [
      "#4ade80", // mint green
      "#fde047", // sunshine yellow
      "#fb923c", // warm coral
      "#86efac", // soft leaf
      "#fda4af", // rose pastel
      "#fdba74", // apricot
      "#c4b5fd", // lavender
    ],
    landOpacity: 0.96,
    grainOpacity: 0.14,
  },
  dark: {
    ocean: "#0c2240",
    graticule: "rgba(125, 211, 252, 0.16)",
    equator: "rgba(56, 189, 248, 0.38)",
    coastGlow: "#38bdf8",
    border: "#091529",
    labelColor: "#e2e8f0",
    labelHalo: "rgba(9, 21, 41, 0.92)",
    skyColor: "#0c4a6e",
    horizonColor: "#38bdf8",
    countries: [
      "#10b981", // emerald
      "#f59e0b", // warm amber
      "#f43f5e", // jewel coral
      "#14b8a6", // bright teal
      "#8b5cf6", // luminous violet
      "#0ea5e9", // deep sky
      "#22c55e", // vibrant jade
    ],
    landOpacity: 0.82,
    grainOpacity: 0.12,
  },
};

export class NewsGlobe {
  constructor(containerId, { onMarkerSelect } = {}) {
    this.containerId = containerId;
    this.onMarkerSelect = onMarkerSelect;
    this.map = null;
    this.markers = new Map();
    this.items = [];
    this.mode = "daily";
    this.activeId = null;
    this.isLoaded = false;
    this.theme =
      document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";

    this._init();
  }

  _init() {
    if (typeof window.maplibregl === "undefined") {
      return;
    }

    const pal = PALETTES[this.theme];
    const graticuleData = buildGraticule();

    this.map = new window.maplibregl.Map({
      container: this.containerId,
      style: {
        version: 8,
        glyphs: GLYPHS_URL,
        projection: { type: "globe" },
        sky: {
          "sky-color": pal.skyColor,
          "horizon-color": pal.horizonColor,
          "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.95, 5, 0.75, 8, 0],
        },
        sources: {
          graticule: { type: "geojson", data: graticuleData },
          countries: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          countryLabels: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
        },
        layers: [
          {
            id: "ocean-bg",
            type: "background",
            paint: { "background-color": pal.ocean },
          },
          {
            id: "graticule-lines",
            type: "line",
            source: "graticule",
            filter: ["==", ["get", "kind"], "grid"],
            paint: {
              "line-color": pal.graticule,
              "line-width": 0.9,
              "line-dasharray": [2, 3],
            },
          },
          {
            id: "equator-line",
            type: "line",
            source: "graticule",
            filter: ["==", ["get", "kind"], "equator"],
            paint: {
              "line-color": pal.equator,
              "line-width": 1.3,
              "line-dasharray": [4, 3],
            },
          },
          {
            id: "country-coast-glow",
            type: "line",
            source: "countries",
            paint: {
              "line-color": pal.coastGlow,
              "line-width": ["interpolate", ["linear"], ["zoom"], 1, 3.2, 5, 6.5],
              "line-blur": 4,
              "line-opacity": 0.48,
            },
          },
          {
            id: "country-fills",
            type: "fill",
            source: "countries",
            paint: {
              "fill-color": buildColorMatchExpression(pal.countries),
              "fill-opacity": pal.landOpacity,
            },
          },
          {
            id: "country-borders",
            type: "line",
            source: "countries",
            paint: {
              "line-color": pal.border,
              "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.75, 5, 1.5],
              "line-opacity": 0.88,
            },
          },
          {
            id: "country-labels",
            type: "symbol",
            source: "countryLabels",
            minzoom: 2.1,
            layout: {
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Bold"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 5, 13.5],
              "text-transform": "uppercase",
              "text-letter-spacing": 0.06,
              "text-allow-overlap": false,
              "text-padding": 6,
            },
            paint: {
              "text-color": pal.labelColor,
              "text-halo-color": pal.labelHalo,
              "text-halo-width": 1.6,
            },
          },
        ],
      },
      center: [12.49, 32.0],
      zoom: 1.55,
      maxZoom: 7.5,
      minZoom: 1.1,
      maxPitch: 60,
      fadeDuration: 0,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
    });

    this.map.addControl(
      new window.maplibregl.NavigationControl({ showCompass: true, showZoom: true }),
      "top-right"
    );

    this.map.on("load", async () => {
      this.isLoaded = true;
      try {
        this.map.setProjection({ type: "globe" });
      } catch {
        // Fallback silenzioso
      }
      this._addTactileTextures();
      this.setTheme(this.theme);
      await this._loadWorldCountries();
      this._renderMarkers();
    });
  }

  _addTactileTextures() {
    if (!this.map || this.map.hasImage("toy-grain")) return;
    const size = 24;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Puntinatura soft stile mappamondo illustrato/toy
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    ctx.beginPath();
    ctx.arc(6, 6, 1.4, 0, Math.PI * 2);
    ctx.arc(18, 18, 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
    ctx.beginPath();
    ctx.arc(18, 6, 1.1, 0, Math.PI * 2);
    ctx.arc(6, 18, 1.1, 0, Math.PI * 2);
    ctx.fill();

    const imgData = ctx.getImageData(0, 0, size, size);
    this.map.addImage("toy-grain", {
      width: size,
      height: size,
      data: new Uint8Array(imgData.data.buffer),
    });

    if (!this.map.getLayer("country-grain")) {
      this.map.addLayer(
        {
          id: "country-grain",
          type: "fill",
          source: "countries",
          paint: {
            "fill-pattern": "toy-grain",
            "fill-opacity": PALETTES[this.theme].grainOpacity,
          },
        },
        "country-borders"
      );
    }
  }

  async _loadWorldCountries() {
    try {
      const resp = await fetch(WORLD_ATLAS_URL);
      if (!resp.ok) throw new Error("World atlas unavailable");
      const topo = await resp.json();
      const geo = topojson.feature(topo, topo.objects.countries);

      const labelFeatures = [];
      geo.features = geo.features.filter((feat) => {
        const name = feat.properties?.name;
        return name !== "Antarctica";
      });
      geo.features.forEach((feat, i) => {
        const rawId = Number(feat.id);
        const colorIdx = Number.isFinite(rawId) ? rawId % 7 : i % 7;
        feat.properties = {
          ...(feat.properties || {}),
          _c: colorIdx,
        };
        const name = feat.properties?.name;
        if (name) {
          const center = approximateCentroid(feat.geometry);
          if (center) {
            labelFeatures.push({
              type: "Feature",
              properties: { name },
              geometry: { type: "Point", coordinates: center },
            });
          }
        }
      });

      const countriesSrc = this.map.getSource("countries");
      if (countriesSrc) countriesSrc.setData(geo);

      const labelsSrc = this.map.getSource("countryLabels");
      if (labelsSrc) {
        labelsSrc.setData({ type: "FeatureCollection", features: labelFeatures });
      }
    } catch (err) {
      console.warn("Impossibile caricare world-atlas:", err);
    }
  }

  setTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    this.theme = next;
    if (!this.map || !this.isLoaded) return;

    const pal = PALETTES[next];
    this.map.setPaintProperty("ocean-bg", "background-color", pal.ocean);
    this.map.setPaintProperty("graticule-lines", "line-color", pal.graticule);
    this.map.setPaintProperty("equator-line", "line-color", pal.equator);
    this.map.setPaintProperty("country-coast-glow", "line-color", pal.coastGlow);
    this.map.setPaintProperty(
      "country-fills",
      "fill-color",
      buildColorMatchExpression(pal.countries)
    );
    this.map.setPaintProperty("country-fills", "fill-opacity", pal.landOpacity);
    this.map.setPaintProperty("country-borders", "line-color", pal.border);
    this.map.setPaintProperty("country-labels", "text-color", pal.labelColor);
    this.map.setPaintProperty("country-labels", "text-halo-color", pal.labelHalo);
    if (this.map.getLayer("country-grain")) {
      this.map.setPaintProperty("country-grain", "fill-opacity", pal.grainOpacity);
    }
    if (typeof this.map.setSky === "function") {
      try {
        this.map.setSky({
          "sky-color": pal.skyColor,
          "horizon-color": pal.horizonColor,
          "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.95, 5, 0.75, 8, 0],
        });
      } catch {
        // Ignora se non supportato
      }
    }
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
    for (const [id, other] of this.markers.entries()) {
      if (id !== itemId) {
        const otherPopup = other.marker.getPopup();
        if (otherPopup && otherPopup.isOpen()) other.marker.togglePopup();
      }
    }
    this.highlightMarker(itemId);
    const isMobileBg = window.innerWidth <= 980;
    this.map.flyTo({
      center: [entry.loc.lng, entry.loc.lat],
      zoom: isMobileBg ? 3.7 : 4.1,
      offset: [0, 0],
      speed: 1.3,
      curve: 1.25,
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
      zoom: 1.55,
      pitch: 0,
      bearing: 0,
      speed: 1.2,
      essential: true,
    });
  }

  resize() {
    if (this.map) {
      setTimeout(() => this.map.resize(), 260);
    }
  }
}

function buildColorMatchExpression(colors) {
  return [
    "match",
    ["get", "_c"],
    0, colors[0],
    1, colors[1],
    2, colors[2],
    3, colors[3],
    4, colors[4],
    5, colors[5],
    6, colors[6],
    colors[0],
  ];
}

function buildGraticule() {
  const features = [];
  for (let lon = -180; lon < 180; lon += 20) {
    const coords = [];
    for (let lat = -80; lat <= 80; lat += 10) {
      coords.push([lon, lat]);
    }
    features.push({
      type: "Feature",
      properties: { kind: "grid" },
      geometry: { type: "LineString", coordinates: coords },
    });
  }
  for (let lat = -60; lat <= 60; lat += 20) {
    const coords = [];
    for (let lon = -180; lon <= 180; lon += 10) {
      coords.push([lon, lat]);
    }
    features.push({
      type: "Feature",
      properties: { kind: lat === 0 ? "equator" : "grid" },
      geometry: { type: "LineString", coordinates: coords },
    });
  }
  return { type: "FeatureCollection", features };
}

function approximateCentroid(geometry) {
  if (!geometry) return null;
  let ring = null;
  if (geometry.type === "Polygon") {
    ring = geometry.coordinates[0];
  } else if (geometry.type === "MultiPolygon") {
    let maxLen = 0;
    for (const poly of geometry.coordinates) {
      if (poly[0] && poly[0].length > maxLen) {
        maxLen = poly[0].length;
        ring = poly[0];
      }
    }
  }
  if (!ring || !ring.length) return null;
  let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
}

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
