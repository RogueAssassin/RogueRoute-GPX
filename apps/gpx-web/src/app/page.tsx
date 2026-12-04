"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import RegionPanel from "../components/region-panel";
import "./route.css";

const RouteMap = dynamic(() => import("../components/route-map"), {
  ssr: false,
  loading: () => <div className="rb-map-loading">Loading map…</div>,
});

type Point = [number, number];

type MapRequestHint = { id: string; name: string; state: string | null; queue: string | null };

type BuildInfo = {
  app: string;
  version: string;
  buildTime: string;
  routerMode: string;
  osrmProfile: string;
  activeRegion: string;
};

type GenerateResponse = {
  stats: {
    routerMode: string;
    routeMode: string;
    waypointCount: number;
    legCount: number;
    manualOverrideLegs: number;
    totalDistanceKm: number;
    totalDurationMinutes: number;
    geometryDetail: "auto" | "compact" | "full";
    sourceTrackPointCount: number;
    trackPointCount: number;
    removedTrackPointCount: number;
    simplificationToleranceMeters: number;
    withinTrackPointLimit: boolean;
    warnings?: string[];
  };
  cache?: "hit" | "miss";
  region?: { key: string; label: string; switched: boolean } | null;
  gpx: string;
  plan: {
    orderedWaypoints: Array<{
      id: string;
      lat: number;
      lng: number;
      name?: string;
    }>;
    legs: Array<{
      from: {
        id: string;
        lat: number;
        lng: number;
        name?: string;
      };
      to: {
        id: string;
        lat: number;
        lng: number;
        name?: string;
      };
      geometry: Point[];
      snappedFrom?: {
        lat: number;
        lng: number;
        distanceMeters: number;
      };
      snappedTo?: {
        lat: number;
        lng: number;
        distanceMeters: number;
      };
      overrideUsed?: boolean;
      warning?: string;
    }>;
  };
  orderedWaypoints: Array<{
    id: string;
    lat: number;
    lng: number;
    name?: string;
  }>;
  mapState?: {
    centerLat: number;
    centerLng: number;
    zoom: number;
  };
  source?: {
    type: string;
    pluginVersion?: string;
  };
  requestOptions?: {
    strictLandRouting: boolean;
    allowFerries: boolean;
    allowManualOverride: boolean;
    geometryDetail: "auto" | "compact" | "full";
  };
};

type RoutingFailure = {
  kind: "no-segment" | "no-route";
  legIndex: number;
  waypointIndex?: number;
  point?: {
    id: string;
    lat: number;
    lng: number;
    name?: string;
  };
  attemptedSnapRadiiMeters: number[];
  maxSnapRadiusMeters: number;
};

function sanitizeFilename(value: string) {
  return (value || "route")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export default function HomePage() {
  const [input, setInput] = useState(
    "-37.8136,144.9631,Start\n-37.8140,144.9650\n-37.8152,144.9671\n-37.8160,144.9690,Finish",
  );
  const [routeMode, setRouteMode] = useState("optimize-middle");
  const [routeName, setRouteName] = useState("RogueRoute Night Run");
  const [strictLandRouting, setStrictLandRouting] = useState(true);
  const [allowFerries, setAllowFerries] = useState(false);
  const [allowManualOverride, setAllowManualOverride] = useState(false);
  const [geometryDetail, setGeometryDetail] = useState<
    "auto" | "compact" | "full"
  >("auto");
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [routingFailure, setRoutingFailure] =
    useState<RoutingFailure | null>(null);
  const [failureWaypoints, setFailureWaypoints] = useState<
    GenerateResponse["orderedWaypoints"]
  >([]);
  const [loading, setLoading] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [regionChoice, setRegionChoice] = useState("auto");
  const [buildInfo, setBuildInfo] = useState<BuildInfo | null>(null);
  // Set when no prepared map covers the waypoints: the region a visitor can request.
  const [mapRequest, setMapRequest] = useState<MapRequestHint | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);

  useEffect(() => {
    const savedRouteMode = window.localStorage.getItem("rogue.routeMode");
    const savedRouteName = window.localStorage.getItem("rogue.routeName");
    const savedStrictLand = window.localStorage.getItem(
      "rogue.strictLandRouting",
    );
    const savedFerries = window.localStorage.getItem("rogue.allowFerries");
    const savedOverride = window.localStorage.getItem(
      "rogue.allowManualOverride",
    );
    const savedGeometryDetail = window.localStorage.getItem(
      "rogue.geometryDetail",
    );

    const savedRegion = window.localStorage.getItem("rogue.region");
    if (savedRegion) setRegionChoice(savedRegion);
    if (savedRouteMode) setRouteMode(savedRouteMode);
    if (savedRouteName) setRouteName(savedRouteName);
    if (savedStrictLand) setStrictLandRouting(savedStrictLand === "true");
    if (savedFerries) setAllowFerries(savedFerries === "true");
    if (savedOverride) setAllowManualOverride(savedOverride === "true");
    if (
      savedGeometryDetail === "auto" ||
      savedGeometryDetail === "compact" ||
      savedGeometryDetail === "full"
    ) {
      setGeometryDetail(savedGeometryDetail);
    }

    if (window.location.hash.startsWith("#import=")) {
      try {
        const payload = decodeURIComponent(
          window.location.hash.replace("#import=", ""),
        );
        setInput(payload);
        setImportNotice("Imported route payload from IITC plugin.");
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
      } catch {
        setImportNotice("Failed to import IITC payload from URL.");
      }
    }

    void refreshBuildInfo();
  }, []);

  useEffect(
    () => window.localStorage.setItem("rogue.region", regionChoice),
    [regionChoice],
  );
  useEffect(
    () => window.localStorage.setItem("rogue.routeMode", routeMode),
    [routeMode],
  );
  useEffect(
    () => window.localStorage.setItem("rogue.routeName", routeName),
    [routeName],
  );
  useEffect(
    () =>
      window.localStorage.setItem(
        "rogue.strictLandRouting",
        String(strictLandRouting),
      ),
    [strictLandRouting],
  );
  useEffect(
    () =>
      window.localStorage.setItem("rogue.allowFerries", String(allowFerries)),
    [allowFerries],
  );
  useEffect(
    () =>
      window.localStorage.setItem(
        "rogue.allowManualOverride",
        String(allowManualOverride),
      ),
    [allowManualOverride],
  );
  useEffect(
    () => window.localStorage.setItem("rogue.geometryDetail", geometryDetail),
    [geometryDetail],
  );

  const previewLegs = useMemo(() => result?.plan.legs ?? [], [result]);
  const previewWaypoints = useMemo(
    () => result?.orderedWaypoints ?? [],
    [result],
  );

  async function refreshBuildInfo() {
    try {
      const response = await fetch("/api/build-info", { cache: "no-store" });
      const data = await response.json();
      if (data?.ok) setBuildInfo(data);
    } catch {
      setBuildInfo(null);
    }
  }

  function resetLocalBrowserState() {
    window.localStorage.removeItem("rogue.region");
    window.localStorage.removeItem("rogue.routeMode");
    window.localStorage.removeItem("rogue.routeName");
    window.localStorage.removeItem("rogue.strictLandRouting");
    window.localStorage.removeItem("rogue.allowFerries");
    window.localStorage.removeItem("rogue.allowManualOverride");
    window.localStorage.removeItem("rogue.geometryDetail");
    window.location.reload();
  }

  async function generate() {
    setLoading(true);
    setError(null);
    setRoutingFailure(null);
    setFailureWaypoints([]);
    setImportNotice(null);
    setMapRequest(null);
    setRequestNotice(null);

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input,
          routeMode,
          name: routeName || "Generated Route",
          strictLandRouting,
          allowFerries,
          allowManualOverride,
          geometryDetail,
          region: regionChoice,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setRoutingFailure(data.routingFailure ?? null);
        setMapRequest(data.mapRequest ?? null);
        setFailureWaypoints(
          Array.isArray(data.previewWaypoints) ? data.previewWaypoints : [],
        );
        throw new Error(data.error || "Failed to generate route");
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  async function requestMap(hint: MapRequestHint) {
    setRequestNotice(null);
    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: hint.id, note: routeName ? `Route: ${routeName}` : "" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "The request could not be sent.");
      setRequestNotice(`Requested the ${hint.name} map. An administrator will review it; Map status shows when it is ready.`);
    } catch (err) {
      setRequestNotice(err instanceof Error ? err.message : "The request could not be sent.");
    }
  }

  async function onFileSelected(file: File) {
    const text = await file.text();
    setInput(text);
    setImportNotice(`Loaded ${file.name}`);
  }

  function downloadDebugJson() {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${sanitizeFilename(routeName || "route")}-debug.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function downloadGpx() {
    if (!result?.gpx) return;
    const blob = new Blob([result.gpx], { type: "application/gpx+xml" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = gpxDownloadName;
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const gpxDownloadName = `${sanitizeFilename(routeName || "route")}.gpx`;

  return (
    <main className="rb">
      <header className="rb-head">
        <h1>RogueRoute GPX</h1>
        <p>
          Paste or upload waypoints, and get back a GPX track that follows real roads and paths,
          routed on this server&apos;s OSRM maps.
        </p>
        <div className="rb-build">
          <span>Build {buildInfo ? `${buildInfo.version} · ${buildInfo.buildTime}` : "checking…"}</span>
          <span>Router {buildInfo ? `${buildInfo.routerMode}/${buildInfo.osrmProfile}` : "unknown"}</span>
          <button type="button" onClick={resetLocalBrowserState} className="rb-mini">
            Reset browser cache
          </button>
        </div>
      </header>

      <div className="rb-main">
        <section className="rb-panel" aria-labelledby="rb-route">
          <h2 id="rb-route">Route</h2>
          <div className="rb-fields">
            <label className="rb-field">
              <span>Route name</span>
              <input value={routeName} onChange={(event) => setRouteName(event.target.value)} className="rb-input" />
            </label>
            <label className="rb-field">
              <span>Route mode</span>
              <select value={routeMode} onChange={(event) => setRouteMode(event.target.value)} className="rb-input">
                <option value="preserve-order">Preserve order</option>
                <option value="optimize-middle">Optimize middle</option>
                <option value="loop">Loop</option>
              </select>
            </label>
            <label className="rb-field">
              <span>GPX detail</span>
              <select
                value={geometryDetail}
                onChange={(event) => setGeometryDetail(event.target.value as "auto" | "compact" | "full")}
                className="rb-input"
              >
                <option value="auto">Automatic (recommended)</option>
                <option value="compact">Compact (smallest file)</option>
                <option value="full">Full geometry (large)</option>
              </select>
            </label>
          </div>

          <div className="rb-toggles">
            <ToggleCard
              title="Strict land"
              hint="No silent fallback when a road/path route is missing."
              enabled={strictLandRouting}
              onToggle={setStrictLandRouting}
            />
            <ToggleCard
              title="Allow ferries"
              hint="Use ferries when the routing engine supports them."
              enabled={allowFerries}
              onToggle={setAllowFerries}
            />
            <ToggleCard
              title="Manual override"
              hint="Warn and allow direct segments when routing cannot find geometry."
              enabled={allowManualOverride}
              onToggle={setAllowManualOverride}
            />
          </div>

          <div className="rb-stack">
            <label className="rb-field">
              <span>Upload coords / JSON / CSV / payload</span>
              <input
                type="file"
                accept=".txt,.csv,.json"
                className="rb-file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void onFileSelected(file);
                }}
              />
            </label>

            <label className="rb-field">
              <span>Waypoints</span>
              <textarea value={input} onChange={(event) => setInput(event.target.value)} rows={12} className="rb-textarea" spellCheck={false} />
            </label>

            <div className="rb-row rb-actions">
              <button type="button" onClick={generate} disabled={loading} className="rb-btn is-primary">
                {loading ? "Generating route…" : "Generate GPX"}
              </button>
              {result?.gpx && (
                <button type="button" onClick={downloadGpx} className="rb-btn">
                  Download {gpxDownloadName}
                </button>
              )}
              {result && (
                <button type="button" onClick={downloadDebugJson} className="rb-btn">
                  Download debug JSON
                </button>
              )}
            </div>

            {(importNotice || error) && (
              <div className="rb-stack" role="status">
                {importNotice && <div className="rb-notice">{importNotice}</div>}
                {error && <div className="rb-error">Error: {error}</div>}
                {mapRequest && (
                  <div className="rb-notice">
                    {mapRequest.queue
                      ? `The ${mapRequest.name} map is in the map queue and will be ready soon.`
                      : mapRequest.state && mapRequest.state !== "missing"
                        ? `The ${mapRequest.name} map is on this server's list but not ready yet.`
                        : `This server has no map for this area yet. The ${mapRequest.name} map covers it.`}
                    <div className="rb-row" style={{ marginTop: 10 }}>
                      {!mapRequest.queue && (
                        <button type="button" onClick={() => void requestMap(mapRequest)} className="rb-btn">
                          Request the {mapRequest.name} map
                        </button>
                      )}
                      <a href={`/maps/download?id=${encodeURIComponent(mapRequest.id)}`} className="rb-link">
                        See it on the map →
                      </a>
                    </div>
                    {requestNotice && <div style={{ marginTop: 8 }}>{requestNotice}</div>}
                  </div>
                )}
              </div>
            )}

            <div className="rb-row">
              <a href="/downloads/iitc/rogueroute-gpx.user.js" className="rb-btn">
                Install IITC plugin (Tampermonkey)
              </a>
              <a href="/downloads/iitc/rogueroute-gpx.user.js" className="rb-btn" download="rogueroute-gpx.user.js">
                Download IITC plugin
              </a>
            </div>
          </div>
        </section>

        <section className="rb-panel" aria-labelledby="rb-result">
          <h2 id="rb-result">Result</h2>
          <div className="rb-stats">
            <StatCard label="Router" value={result?.stats.routerMode ?? "Not run yet"} />
            <StatCard label="Distance" value={result ? `${result.stats.totalDistanceKm} km` : "—"} />
            <StatCard label="Duration" value={result ? `${result.stats.totalDurationMinutes} min` : "—"} />
            <StatCard label="Override legs" value={result ? String(result.stats.manualOverrideLegs) : "0"} />
            <StatCard
              label="GPX track points"
              value={result ? `${result.stats.trackPointCount} / ${result.stats.sourceTrackPointCount}` : "—"}
            />
            <StatCard
              label="Geometry cleanup"
              value={
                result && result.stats.sourceTrackPointCount > 0
                  ? `${Math.round((result.stats.removedTrackPointCount / result.stats.sourceTrackPointCount) * 100)}% smaller`
                  : "—"
              }
            />
          </div>

          <RouteMap
            legs={previewLegs}
            waypoints={previewWaypoints.length ? previewWaypoints : failureWaypoints}
            failure={routingFailure}
            initialView={result?.mapState}
          />

          <div className="rb-stack" style={{ marginTop: 12 }}>
            <div className="rb-sub">
              <strong>Status</strong>
              <dl className="rb-facts">
                <dt>Routing mode</dt>
                <dd className="rb-on">{result?.stats.routerMode ?? "Not generated"}</dd>
                <dt>Strict road/path</dt>
                <dd className={strictLandRouting ? "rb-on" : undefined}>{strictLandRouting ? "On" : "Off"}</dd>
                <dt>Ferries</dt>
                <dd className={allowFerries ? "rb-on" : undefined}>{allowFerries ? "Allowed" : "Blocked"}</dd>
                <dt>Manual override</dt>
                <dd className={allowManualOverride ? "rb-warn" : undefined}>{allowManualOverride ? "Allowed with warning" : "Blocked"}</dd>
                <dt>Auto-snap</dt>
                <dd className="rb-on">Adaptive, strict-land safe</dd>
                <dt>Route cache</dt>
                <dd className={result?.cache === "hit" ? "rb-on" : undefined}>
                  {result?.cache === "hit" ? "Hit" : result ? "Miss" : "Not run yet"}
                </dd>
              </dl>
            </div>

            <RegionPanel choice={regionChoice} onChoiceChange={setRegionChoice} lastUsed={result?.region ?? null} />

            <div className="rb-sub">
              <strong>Warnings</strong>
              <ul className="rb-warnings">
                {(result?.stats.warnings?.length ? result.stats.warnings : ["No warnings."]).map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>

      {result?.orderedWaypoints?.length ? (
        <section className="rb-panel" aria-labelledby="rb-waypoints">
          <h2 id="rb-waypoints">Waypoints in route order</h2>
          <table className="rb-table">
            <thead>
              <tr>
                {["#", "Name", "Latitude", "Longitude"].map((header) => (
                  <th key={header} scope="col">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.orderedWaypoints.map((point, index) => (
                <tr key={point.id}>
                  <td>{index + 1}</td>
                  <td>{point.name || point.id}</td>
                  <td data-label="Lat">{point.lat}</td>
                  <td data-label="Lng">{point.lng}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </main>
  );
}

function ToggleCard({
  title,
  hint,
  enabled,
  onToggle,
}: {
  title: string;
  hint: string;
  enabled: boolean;
  onToggle: (value: boolean) => void;
}) {
  return (
    <button type="button" className="rb-toggle" aria-pressed={enabled} onClick={() => onToggle(!enabled)}>
      <strong>{title}</strong>
      <span className="rb-toggle-state">{enabled ? "ON" : "OFF"}</span>
      <small>{hint}</small>
    </button>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rb-stat">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
