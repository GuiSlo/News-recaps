import * as topojson from "https://cdn.jsdelivr.net/npm/topojson-client@3/+esm";

const WORLD_ATLAS_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json";
const LAKES_URL =
  "https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/ne_110m_lakes.geojson";
const RIVERS_URL =
  "https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/ne_110m_rivers_lake_centerlines.geojson";
const WORLD_FEATURES_URL = "data/world_features.json";
const GLYPHS_URL = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

const PALETTES = {
  light: {
    ocean: "#0ea5e9",
    graticule: "rgba(255, 255, 255, 0.24)",
    equator: "rgba(255, 255, 255, 0.48)",
    coastLine: "#0284c7",
    border: "#ffffff",
    lakeFill: "#38bdf8",
    lakeLine: "#0284c7",
    riverLine: "#0369a1",
    mountainRidge: "rgba(146, 64, 14, 0.42)",
    mountainLabel: "#78350f",
    seaLabel: "#e0f2fe",
    seaHalo: "rgba(2, 132, 199, 0.72)",
    countryLabel: "#1e293b",
    countryHalo: "rgba(255, 255, 255, 0.92)",
    cityDot: "#0f172a",
    cityDotStroke: "#ffffff",
    cityLabel: "#0f172a",
    cityHalo: "rgba(255, 255, 255, 0.95)",
    skyColor: "#e2e8f0",
    horizonColor: "#bae6fd",
    countries: [
      "#4ade80", // mint
      "#fde047", // sun yellow
      "#fb923c", // coral
      "#86efac", // meadow
      "#fda4af", // pastel rose
      "#fdba74", // apricot
      "#d8b4fe", // warm lilac
    ],
    landOpacity: 0.97,
  },
  dark: {
    ocean: "#163e75",
    graticule: "rgba(125, 211, 252, 0.16)",
    equator: "rgba(56, 189, 248, 0.36)",
    coastLine: "#38bdf8",
    border: "#091529",
    lakeFill: "#1d4ed8",
    lakeLine: "#60a5fa",
    riverLine: "#38bdf8",
    mountainRidge: "rgba(251, 191, 36, 0.38)",
    mountainLabel: "#fde68a",
    seaLabel: "#7dd3fc",
    seaHalo: "rgba(10, 25, 52, 0.85)",
    countryLabel: "#f1f5f9",
    countryHalo: "rgba(9, 21, 41, 0.92)",
    cityDot: "#fef08a",
    cityDotStroke: "#091529",
    cityLabel: "#f8fafc",
    cityHalo: "rgba(9, 21, 41, 0.95)",
    skyColor: "#02040a",
    horizonColor: "#38bdf8",
    countries: [
      "#10b981", // emerald
      "#f59e0b", // warm amber
      "#f43f5e", // coral red
      "#84cc16", // olive-lime
      "#a855f7", // luminous violet
      "#ea580c", // terracotta
      "#eab308", // golden ochre
    ],
    landOpacity: 0.86,
  },
};

const EMPTY_FC = { type: "FeatureCollection", features: [] };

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
          "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.85, 5, 0.55, 8, 0],
        },
        sources: {
          graticule: { type: "geojson", data: graticuleData },
          countries: { type: "geojson", data: EMPTY_FC },
          lakes: { type: "geojson", data: EMPTY_FC },
          rivers: { type: "geojson", data: EMPTY_FC },
          mountainRidges: { type: "geojson", data: EMPTY_FC },
          mountainLabels: { type: "geojson", data: EMPTY_FC },
          seas: { type: "geojson", data: EMPTY_FC },
          countryLabels: { type: "geojson", data: EMPTY_FC },
          cities: { type: "geojson", data: EMPTY_FC },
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
              "line-width": 0.8,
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
              "line-width": 1.2,
              "line-dasharray": [4, 3],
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
            id: "country-coastline",
            type: "line",
            source: "countries",
            paint: {
              "line-color": pal.coastLine,
              "line-width": ["interpolate", ["linear"], ["zoom"], 1, 1.4, 5, 2.4],
              "line-opacity": 0.65,
            },
          },
          {
            id: "country-borders",
            type: "line",
            source: "countries",
            paint: {
              "line-color": pal.border,
              "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.7, 5, 1.3],
              "line-opacity": 0.9,
            },
          },
          {
            id: "rivers-layer",
            type: "line",
            source: "rivers",
            minzoom: 2.0,
            paint: {
              "line-color": pal.riverLine,
              "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.8, 5, 1.8],
              "line-opacity": 0.75,
            },
          },
          {
            id: "lakes-fill",
            type: "fill",
            source: "lakes",
            paint: {
              "fill-color": pal.lakeFill,
              "fill-opacity": 0.95,
            },
          },
          {
            id: "lakes-outline",
            type: "line",
            source: "lakes",
            paint: {
              "line-color": pal.lakeLine,
              "line-width": 0.9,
            },
          },
          {
            id: "mountain-ridges",
            type: "line",
            source: "mountainRidges",
            layout: {
              "line-cap": "round",
              "line-join": "round",
            },
            paint: {
              "line-color": pal.mountainRidge,
              "line-width": ["interpolate", ["linear"], ["zoom"], 1, 4.5, 5, 10],
              "line-dasharray": [1.2, 1.2],
            },
          },
          {
            id: "sea-labels",
            type: "symbol",
            source: "seas",
            layout: {
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Italic"],
              "text-size": [
                "interpolate",
                ["linear"],
                ["zoom"],
                1.2,
                ["case", ["==", ["get", "tier"], 1], 11, 0],
                2.4,
                ["case", ["==", ["get", "tier"], 1], 12.5, 10],
                5,
                13.5,
              ],
              "text-letter-spacing": 0.1,
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": pal.seaLabel,
              "text-halo-color": pal.seaHalo,
              "text-halo-width": 1.3,
              "text-opacity": 0.92,
            },
          },
          {
            id: "mountain-labels",
            type: "symbol",
            source: "mountainLabels",
            minzoom: 2.1,
            layout: {
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Italic"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 2, 9.5, 5, 12],
              "text-allow-overlap": false,
              "text-padding": 4,
            },
            paint: {
              "text-color": pal.mountainLabel,
              "text-halo-color": pal.countryHalo,
              "text-halo-width": 1.3,
            },
          },
          {
            id: "country-labels",
            type: "symbol",
            source: "countryLabels",
            minzoom: 1.9,
            layout: {
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Bold"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 2, 9.5, 5, 12.5],
              "text-transform": "uppercase",
              "text-letter-spacing": 0.06,
              "text-allow-overlap": false,
              "text-padding": 6,
            },
            paint: {
              "text-color": pal.countryLabel,
              "text-halo-color": pal.countryHalo,
              "text-halo-width": 1.6,
            },
          },
          {
            id: "city-dots",
            type: "circle",
            source: "cities",
            minzoom: 2.0,
            paint: {
              "circle-radius": [
                "interpolate",
                ["linear"],
                ["zoom"],
                2,
                ["case", ["==", ["get", "tier"], 1], 2.5, 0],
                3.2,
                ["case", ["==", ["get", "capital"], true], 3.4, 2.5],
                5.5,
                4.5,
              ],
              "circle-color": pal.cityDot,
              "circle-stroke-color": pal.cityDotStroke,
              "circle-stroke-width": 1.4,
            },
          },
          {
            id: "city-labels",
            type: "symbol",
            source: "cities",
            minzoom: 2.1,
            layout: {
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Bold"],
              "text-size": [
                "interpolate",
                ["linear"],
                ["zoom"],
                2.1,
                ["case", ["==", ["get", "tier"], 1], 10.5, 0],
                3.1,
                ["case", ["==", ["get", "tier"], 1], 11.5, 10],
                5.5,
                13,
              ],
              "text-offset": [0, 0.9],
              "text-anchor": "top",
              "text-allow-overlap": false,
              "text-padding": 4,
            },
            paint: {
              "text-color": pal.cityLabel,
              "text-halo-color": pal.cityHalo,
              "text-halo-width": 1.6,
            },
          },
        ],
      },
      center: [12.49, 32.0],
      zoom: 1.55,
      maxZoom: 7.5,
      minZoom: 1.1,
      maxPitch: 55,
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
      this.setTheme(this.theme);
      await Promise.all([
        this._loadWorldCountries(),
        this._loadLocalWorldFeatures(),
        this._loadNaturalEarthWater(),
      ]);
      this._renderMarkers();
    });
  }

  async _loadWorldCountries() {
    try {
      const resp = await fetch(WORLD_ATLAS_URL);
      if (!resp.ok) throw new Error("World atlas unavailable");
      const topo = await resp.json();
      const rawGeo = topojson.feature(topo, topo.objects.countries);

      const cleanFeatures = [];
      const labelFeatures = [];

      rawGeo.features.forEach((feat, i) => {
        const name = feat.properties?.name;
        if (name === "Antarctica") return;

        const cleanGeom = sanitizeGeometryForGlobe(feat.geometry);
        if (!cleanGeom) return;

        const rawId = Number(feat.id);
        const colorIdx = Number.isFinite(rawId) ? rawId % 7 : i % 7;

        cleanFeatures.push({
          type: "Feature",
          id: feat.id,
          properties: {
            ...(feat.properties || {}),
            _c: colorIdx,
          },
          geometry: cleanGeom,
        });

        if (name) {
          const center = approximateCentroid(cleanGeom);
          if (center) {
            labelFeatures.push({
              type: "Feature",
              properties: { name },
              geometry: { type: "Point", coordinates: center },
            });
          }
        }
      });

      this.map.getSource("countries")?.setData({
        type: "FeatureCollection",
        features: cleanFeatures,
      });
      this.map.getSource("countryLabels")?.setData({
        type: "FeatureCollection",
        features: labelFeatures,
      });
    } catch (err) {
      console.warn("Impossibile caricare world-atlas:", err);
    }
  }

  async _loadLocalWorldFeatures() {
    try {
      const resp = await fetch(WORLD_FEATURES_URL);
      if (!resp.ok) return;
      const data = await resp.json();

      const cityFeatures = (data.cities || []).map((c) => ({
        type: "Feature",
        properties: { name: c.name, tier: c.tier || 2, capital: Boolean(c.capital) },
        geometry: { type: "Point", coordinates: [c.lng, c.lat] },
      }));
      this.map.getSource("cities")?.setData({
        type: "FeatureCollection",
        features: cityFeatures,
      });

      const seaFeatures = (data.seas || []).map((s) => ({
        type: "Feature",
        properties: { name: s.name, tier: s.tier || 2 },
        geometry: { type: "Point", coordinates: [s.lng, s.lat] },
      }));
      this.map.getSource("seas")?.setData({
        type: "FeatureCollection",
        features: seaFeatures,
      });

      const ridgeFeatures = (data.mountains || []).map((m) => ({
        type: "Feature",
        properties: { name: m.name },
        geometry: { type: "LineString", coordinates: m.coords },
      }));
      const mountainLabelFeatures = (data.mountains || []).map((m) => ({
        type: "Feature",
        properties: { name: m.name },
        geometry: { type: "Point", coordinates: m.label },
      }));
      this.map.getSource("mountainRidges")?.setData({
        type: "FeatureCollection",
        features: ridgeFeatures,
      });
      this.map.getSource("mountainLabels")?.setData({
        type: "FeatureCollection",
        features: mountainLabelFeatures,
      });
    } catch (err) {
      console.warn("Impossibile caricare world_features.json:", err);
    }
  }

  async _loadNaturalEarthWater() {
    const loadGeo = async (url, sourceName, sanitizePolys) => {
      try {
        const resp = await fetch(url);
        if (!resp.ok) return;
        const geo = await resp.json();
        if (sanitizePolys) {
          geo.features = (geo.features || [])
            .map((f) => {
              const g = sanitizeGeometryForGlobe(f.geometry, 0.03);
              return g ? { ...f, geometry: g } : null;
            })
            .filter(Boolean);
        }
        this.map.getSource(sourceName)?.setData(geo);
      } catch {
        // Fallback silenzioso offline
      }
    };
    await Promise.all([
      loadGeo(LAKES_URL, "lakes", true),
      loadGeo(RIVERS_URL, "rivers", false),
    ]);
  }

  setTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    this.theme = next;
    if (!this.map || !this.isLoaded) return;

    const pal = PALETTES[next];
    this.map.setPaintProperty("ocean-bg", "background-color", pal.ocean);
    this.map.setPaintProperty("graticule-lines", "line-color", pal.graticule);
    this.map.setPaintProperty("equator-line", "line-color", pal.equator);
    this.map.setPaintProperty(
      "country-fills",
      "fill-color",
      buildColorMatchExpression(pal.countries)
    );
    this.map.setPaintProperty("country-fills", "fill-opacity", pal.landOpacity);
    this.map.setPaintProperty("country-coastline", "line-color", pal.coastLine);
    this.map.setPaintProperty("country-borders", "line-color", pal.border);
    this.map.setPaintProperty("rivers-layer", "line-color", pal.riverLine);
    this.map.setPaintProperty("lakes-fill", "fill-color", pal.lakeFill);
    this.map.setPaintProperty("lakes-outline", "line-color", pal.lakeLine);
    this.map.setPaintProperty("mountain-ridges", "line-color", pal.mountainRidge);
    this.map.setPaintProperty("mountain-labels", "text-color", pal.mountainLabel);
    this.map.setPaintProperty("mountain-labels", "text-halo-color", pal.countryHalo);
    this.map.setPaintProperty("sea-labels", "text-color", pal.seaLabel);
    this.map.setPaintProperty("sea-labels", "text-halo-color", pal.seaHalo);
    this.map.setPaintProperty("country-labels", "text-color", pal.countryLabel);
    this.map.setPaintProperty("country-labels", "text-halo-color", pal.countryHalo);
    this.map.setPaintProperty("city-dots", "circle-color", pal.cityDot);
    this.map.setPaintProperty("city-dots", "circle-stroke-color", pal.cityDotStroke);
    this.map.setPaintProperty("city-labels", "text-color", pal.cityLabel);
    this.map.setPaintProperty("city-labels", "text-halo-color", pal.cityHalo);

    if (typeof this.map.setSky === "function") {
      try {
        this.map.setSky({
          "sky-color": pal.skyColor,
          "horizon-color": pal.horizonColor,
          "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.85, 5, 0.55, 8, 0],
        });
      } catch {
        // Ignora se non supportato
      }
    }
    this.map.triggerRepaint();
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

      const labelNum = String(idx + 1);
      const el = document.createElement("button");
      el.type = "button";
      el.className = "maps-pin-marker";
      el.setAttribute("aria-label", `${item.title} (${loc.name})`);
      el.title = `${loc.name}, ${loc.country}`;
      el.innerHTML = buildRedPinSvg(labelNum);

      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.focusItem(item.id);
        if (this.onMarkerSelect) this.onMarkerSelect(item.id);
      });

      const popupHtml = `
        <div style="font-family:system-ui,sans-serif;max-width:220px;color:#111827">
          <div style="font-size:11px;font-weight:700;color:#dc2626;margin-bottom:2px">
            ${escapeHtml(loc.name)}, ${escapeHtml(loc.country)}
          </div>
          <div style="font-size:12px;font-weight:700;line-height:1.3">
            ${escapeHtml(item.title)}
          </div>
        </div>
      `;
      const popup = new window.maplibregl.Popup({ offset: [0, -48], closeButton: false }).setHTML(
        popupHtml
      );

      // anchor: "bottom" blocca la punta del pin esattamente sulle coordinate durante ogni movimento
      const marker = new window.maplibregl.Marker({ element: el, anchor: "bottom" })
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
    const targetZoom = isMobileBg ? 3.8 : 4.2;
    const cur = this.map.getCenter();
    const distDeg = Math.hypot(entry.loc.lng - cur.lng, entry.loc.lat - cur.lat);
    const easeInOutCubic = (t) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    if (distDeg > 35) {
      this.map.flyTo({
        center: [entry.loc.lng, entry.loc.lat],
        zoom: targetZoom,
        offset: [0, 0],
        duration: 1600,
        curve: 1.05,
        easing: easeInOutCubic,
        essential: true,
      });
    } else {
      this.map.easeTo({
        center: [entry.loc.lng, entry.loc.lat],
        zoom: targetZoom,
        offset: [0, 0],
        duration: 1350,
        easing: easeInOutCubic,
        essential: true,
      });
    }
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

function buildRedPinSvg(numText) {
  return `
    <svg class="maps-pin-svg" viewBox="0 0 42 56" width="40" height="52" aria-hidden="true">
      <ellipse cx="21" cy="53" rx="8" ry="2.6" fill="rgba(15,23,42,0.34)"/>
      <path d="M21 2C11.1 2 3 10.1 3 20c0 12.2 14.2 26.8 17 30.2.5.6 1.5.6 2 0C24.8 46.8 39 32.2 39 20 39 10.1 30.9 2 21 2Z"
            fill="#ea4335" stroke="#991b1b" stroke-width="2.2"/>
      <circle cx="21" cy="19.5" r="10.8" fill="#ffffff"/>
      <text x="21" y="24" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,sans-serif"
            font-size="13.5" font-weight="800" fill="#b91c1c">${numText}</text>
    </svg>
  `;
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

/**
 * Normalizza poligoni per MapLibre Globe:
 * 1) Elimina anelli che saltano l'antimeridiano (±180°) evitando fasce colorate avvolgenti.
 * 2) Forza winding order RFC 7946 (esterno antiorario, buchi orari).
 * 3) Decima micro-vertici ravvicinati per mantenere 60fps fluidi su mobile.
 */
function sanitizeGeometryForGlobe(geometry, minStep = 0.07) {
  if (!geometry) return null;
  if (geometry.type === "Polygon") {
    const cleaned = sanitizePolygonRings(geometry.coordinates, minStep);
    return cleaned ? { type: "Polygon", coordinates: cleaned } : null;
  }
  if (geometry.type === "MultiPolygon") {
    const polys = [];
    for (const poly of geometry.coordinates) {
      const cleaned = sanitizePolygonRings(poly, minStep);
      if (cleaned) polys.push(cleaned);
    }
    if (!polys.length) return null;
    return { type: "MultiPolygon", coordinates: polys };
  }
  return geometry;
}

function sanitizePolygonRings(rings, minStep) {
  if (!rings || !rings.length) return null;
  const out = [];
  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const ring = rings[rIdx];
    if (!ring || ring.length < 4) continue;

    // Se l'anello attraversa l'antimeridiano (±180°, es. punta estrema Chukotka in Russia),
    // proietta i pochi vertici oltre il margine sull'emisfero dominante senza scartare il Paese
    // né generare fasce avvolgenti sulla sfera.
    let crossesAntimeridian = false;
    let eastCount = 0;
    let westCount = 0;
    for (let i = 0; i < ring.length; i++) {
      if (ring[i][0] >= 0) eastCount++;
      else westCount++;
      if (i > 0 && Math.abs(ring[i][0] - ring[i - 1][0]) > 170) {
        crossesAntimeridian = true;
      }
    }
    const clampEast = crossesAntimeridian && eastCount >= westCount;
    const clampWest = crossesAntimeridian && westCount > eastCount;

    const decimated = [];
    for (let i = 0; i < ring.length; i++) {
      let lng = ring[i][0];
      if (clampEast && lng < 0) lng = 179.95;
      else if (clampWest && lng > 0) lng = -179.95;
      lng = Math.max(-179.95, Math.min(179.95, lng));
      const lat = Math.max(-84.5, Math.min(84.5, ring[i][1]));

      if (
        decimated.length === 0 ||
        i === ring.length - 1 ||
        Math.abs(lng - decimated[decimated.length - 1][0]) >= minStep ||
        Math.abs(lat - decimated[decimated.length - 1][1]) >= minStep
      ) {
        decimated.push([lng, lat]);
      }
    }

    if (decimated.length < 4) {
      if (rIdx === 0) return null;
      continue;
    }

    // Chiude l'anello se necessario
    const first = decimated[0];
    const last = decimated[decimated.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      decimated.push([first[0], first[1]]);
    }

    // RFC 7946: anello esterno antiorario (area firmata > 0), buchi orari (< 0)
    const area = signedRingArea(decimated);
    if (rIdx === 0 && area < 0) decimated.reverse();
    if (rIdx > 0 && area > 0) decimated.reverse();

    out.push(decimated);
  }
  return out.length ? out : null;
}

function signedRingArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sum += (ring[i + 1][0] - ring[i][0]) * (ring[i + 1][1] + ring[i][1]);
  }
  // Nota: nella formula shoelace standard (x2-x1)*(y2+y1), >0 significa orario;
  // restituiamo -sum così >0 = antiorario (CCW).
  return -sum;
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
  let minLng = Infinity,
    maxLng = -Infinity,
    minLat = Infinity,
    maxLat = -Infinity;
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
