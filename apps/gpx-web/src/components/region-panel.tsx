"use client";

import { useCallback, useEffect, useState } from "react";

type Region = {
  key: string;
  label: string;
  group: string;
  download: string;
  expanded: string;
  state: "missing" | "partial" | "downloaded" | "prepared";
};

type OsrmStatus = {
  state: "stopped" | "no-graph" | "loading" | "ready" | "switching" | "failed" | "unavailable";
  region: string | null;
  error: string | null;
  switchTarget: string | null;
  cooldownRemainingSeconds: number;
};

const STATE_COLOURS: Record<string, string> = {
  ready: "#41d99b",
  loading: "#f59e0b",
  switching: "#f59e0b",
  failed: "#f87171",
  "no-graph": "#f87171",
  unavailable: "#f87171",
};


type MapsSummary = { current: string | null; step: string | null; pending: number };

export default function RegionPanel({
  choice,
  onChoiceChange,
  lastUsed,
}: {
  choice: string;
  onChoiceChange: (value: string) => void;
  lastUsed?: { key: string; label: string; switched: boolean } | null;
}) {
  const [regions, setRegions] = useState<Region[]>([]);
  const [osrm, setOsrm] = useState<OsrmStatus | null>(null);
  const [activeRegion, setActiveRegion] = useState<string | null>(null);
  const [maps, setMaps] = useState<MapsSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/regions", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Region status is unavailable.");
      setRegions(data.regions);
      setOsrm(data.osrm);
      setActiveRegion(data.activeRegion);
      setMaps(data.maps ?? null);
      setNotice(null);
    } catch (error) {
      setOsrm({ state: "unavailable", region: null, error: null, switchTarget: null, cooldownRemainingSeconds: 0 });
      setNotice(error instanceof Error ? error.message : "Region status is unavailable.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Poll quickly while a graph loads, slowly while map work runs in the background.
  const changing = osrm?.state === "loading" || osrm?.state === "switching";
  const mapWork = Boolean(maps?.current);
  useEffect(() => {
    if (!changing && !mapWork) return;
    const timer = window.setInterval(() => void refresh(), changing ? 3_000 : 15_000);
    return () => window.clearInterval(timer);
  }, [changing, mapWork, refresh]);

  useEffect(() => {
    if (lastUsed) void refresh();
  }, [lastUsed, refresh]);

  const prepared = regions.filter((region) => region.state === "prepared");
  const label = (key: string | null) => regions.find((region) => region.key === key)?.label ?? key ?? "none";

  async function switchNow(key: string) {
    setBusy(true);
    setNotice(`Loading ${label(key)}… large regions can take a minute.`);
    try {
      const response = await fetch("/api/regions/switch", {
        method: "POST",
        // A logged-in administrator's session cookie lets "Load now" skip the cooldown.
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ region: key }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to switch region.");
      setNotice(`Serving ${label(data.activeRegion)}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Failed to switch region.");
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  const stateLabel = osrm
    ? osrm.state === "switching" || osrm.state === "loading"
      ? `loading ${label(osrm.switchTarget ?? osrm.region)}`
      : osrm.state
    : "checking";

  return (
    <div className="rb-sub">
      <strong>Map region</strong>
      <p style={{ margin: "6px 0 10px", color: "var(--text-soft)", fontSize: 14 }}>
        On Auto, the prepared region that contains your waypoints is used and loaded if needed. Pick a
        region to force it.
      </p>
      <div className="rb-row">
        <select
          value={choice}
          onChange={(event) => onChoiceChange(event.target.value)}
          className="rb-input"
          style={{ flex: "1 1 220px", width: "auto" }}
          aria-label="Map region"
        >
          <option value="auto">Auto (from waypoints)</option>
          {prepared.map((region) => (
            <option key={region.key} value={region.key}>
              {region.label}
            </option>
          ))}
        </select>
        {choice !== "auto" && choice !== activeRegion && (
          <button type="button" onClick={() => void switchNow(choice)} disabled={busy || changing} className="rb-btn">
            {busy ? "Loading…" : "Load now"}
          </button>
        )}
        <button type="button" onClick={() => void refresh()} className="rb-btn">
          Refresh
        </button>
      </div>
      <dl className="rb-facts">
        <dt>Serving</dt>
        <dd className="rb-on">{label(activeRegion)}</dd>
        <dt>OSRM</dt>
        <dd style={{ color: STATE_COLOURS[osrm?.state ?? ""] ?? undefined }}>{stateLabel}</dd>
        {lastUsed && (
          <>
            <dt>Last route</dt>
            <dd>
              <span className="rb-on">{lastUsed.label}</span>
              {lastUsed.switched ? " (loaded for this route)" : ""}
            </dd>
          </>
        )}
      </dl>
      {osrm?.error && <div className="rb-notice" style={{ marginTop: 10 }}>{osrm.error}</div>}
      {notice && <div className="rb-notice" style={{ marginTop: 10 }}>{notice}</div>}

      <p style={{ margin: "10px 0 0", color: "var(--text-soft)", fontSize: 14 }}>
        {maps?.current
          ? `Map work in the background: ${label(maps.current)}${maps.step ? ` (${maps.step})` : ""}${maps.pending ? `, ${maps.pending} more waiting` : ""}. `
          : null}
        <a href="/maps" className="rb-link">
          Map status
        </a>
        {" · "}
        <a href="/maps/download" className="rb-link">
          Missing your area? Request a map
        </a>
      </p>
    </div>
  );
}
