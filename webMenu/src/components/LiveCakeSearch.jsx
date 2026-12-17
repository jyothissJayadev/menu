import { useEffect, useRef, useState } from "react";
import { maskedCakeFile, scanLiveCake, searchCakePhoto } from "../api";

import { SIZE, trackCake } from "./cakeTracking";

const SAMPLE_INTERVAL = 65;
const STABILITY_THRESHOLD = 10;
const MAX_FRAME_WAIT = 300;
const NEW_SCENE_THRESHOLD = 18;
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

function difference(first, second) {
  let total = 0;
  for (let index = 0; index < first.length; index += 4) {
    total += Math.abs(first[index] - second[index]);
    total += Math.abs(first[index + 1] - second[index + 1]);
    total += Math.abs(first[index + 2] - second[index + 2]);
  }
  return total / (first.length * 0.75);
}

function cameraError(error) {
  if (error.name === "NotAllowedError") return "Allow camera access in your browser, then retry.";
  if (error.name === "NotFoundError") return "No camera found. Connect a camera, then retry.";
  return "Couldn't start the camera. Check that it isn't in use, then retry.";
}

export function LiveCakeSearch() {
  const videoRef = useRef(null);
  const rescan = useRef(false);
  const [session, setSession] = useState(0);
  const [scene, setScene] = useState(null);
  const [videoAspect, setVideoAspect] = useState(4 / 3);
  const [selectedId, setSelectedId] = useState(null);
  const [status, setStatus] = useState("Opening camera…");
  const [cameraFailed, setCameraFailed] = useState(false);
  const selection = useRef(null);
  const [offsets, setOffsets] = useState({});
  const selectedCake = scene?.cakes.find(({ id }) => id === selectedId);
  const match = scene?.results.get(selectedId) ??
    (scene?.pendingId === selectedId ? scene?.pendingLabel : null);

  function select(id) {
    selection.current = id;
    setSelectedId(id);
  }

  useEffect(() => {
    const controller = new AbortController();
    const video = videoRef.current;
    const sample = document.createElement("canvas");
    sample.width = sample.height = SIZE;
    const sampler = sample.getContext("2d", { willReadFrequently: true });
    const frame = document.createElement("canvas");
    const painter = frame.getContext("2d");
    let stream;
    let timer;
    let previous;
    let active;
    let positions = {};
    let request;
    let requestCake;
    const scans = [];
    let generation = 0;
    let lastSent;
    let nextScan = 0;
    let lastScan = 0;
    let retryAfter = 0;
    let waitingSince = null;
    let scanMode = "live?outline_only=true";

    function schedule() {
      if (!controller.signal.aborted) timer = window.setTimeout(scan, SAMPLE_INTERVAL);
    }

    function readSample() {
      sampler.drawImage(video, 0, 0, sample.width, sample.height);
      return sampler.getImageData(0, 0, sample.width, sample.height).data;
    }

    async function requestScan(blob, signal) {
      try {
        return await scanLiveCake(blob, signal, scanMode);
      } catch (error) {
        if (scanMode === "segment" || error.status !== 404 || signal.aborted) throw error;
        scanMode = "segment";
        return scanLiveCake(blob, signal, scanMode);
      }
    }

    function clearScene() {
      request?.abort();
      generation++;
      active = null;
      lastSent = null;
      positions = {};
      waitingSince = null;
      setScene(null);
    }

    function track(source, current, cakes, range) {
      const updated = {};
      let error = 0;
      for (const cake of cakes) {
        const result = trackCake(source, current, cake, positions[cake.id], range);
        if (!result) {
          if (cake.id === selection.current && source === active?.source) return null;
          continue;
        }
        updated[cake.id] = result.offset;
        error = Math.max(error, result.error);
      }
      return Object.keys(updated).length ? { updated, error } : null;
    }

    function center(cake) {
      const shift = positions[cake.id] ?? [0, 0];
      return cake.center.map((value, index) => value + shift[index] / SIZE);
    }

    function showDetections(cakes, source) {
      const old = active?.cakes.find(cake => cake.id === selection.current);
      const oldCenter = old && center(old);
      const oldMatch = active?.results.get(selection.current);
      positions = {};
      const tracked = cakes.length && track(source, readSample(), cakes, 9);
      if (!tracked) {
        clearScene();
        if (!cakes.length) lastSent = source;
        setStatus(cakes.length ? "Finding cakes…" : "No cake found. Try another angle.");
        return;
      }
      positions = tracked.updated;
      setOffsets(positions);
      // Carry a label only across an unambiguous, nearby detection.
      cakes = cakes.filter(cake => positions[cake.id]);
      const nearby = oldCenter ? cakes.filter(cake => {
        const [x, y] = center(cake);
        return Math.hypot(x - oldCenter[0], y - oldCenter[1]) < 0.12;
      }) : [];
      const chosen = nearby.length === 1 ? nearby[0] : cakes[0];
      const results = new Map();
      if (chosen.match) results.set(chosen.id, { data: chosen.match });
      active = {
        cakes, source, results, pendingId: chosen.id,
        pendingLabel: nearby.length === 1 && oldMatch?.data?.cake ? oldMatch : null,
      };
      select(chosen.id);
      setScene(active);
      setStatus(cakes.length > 1 ? "Tap a marker to identify another cake" : "Cake outlined");
    }

    async function detect(current, token, signal) {
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      frame.width = Math.round(video.videoWidth * scale);
      frame.height = Math.round(video.videoHeight * scale);
      painter.drawImage(video, 0, 0, frame.width, frame.height);
      const blob = await new Promise(resolve => frame.toBlob(resolve, "image/jpeg", 0.75));
      if (controller.signal.aborted || token !== generation) return;
      if (!blob) throw new Error("Couldn't capture a frame. Try scanning again.");
      const data = await requestScan(blob, signal);
      if (controller.signal.aborted || token !== generation || rescan.current || document.hidden) return;
      showDetections(data.cakes, current);
    }

    async function identify(cake, token, signal) {
      const data = await searchCakePhoto(maskedCakeFile(cake), signal);
      if (controller.signal.aborted || token !== generation || rescan.current) return;
      const results = new Map(active.results).set(cake.id, { data });
      active = { ...active, results, pendingLabel: null };
      setScene(active);
    }

    async function run(current, cake) {
      request = new AbortController();
      requestCake = cake?.id;
      const { signal } = request;
      const timeout = window.setTimeout(() => request?.abort(new DOMException("Scan timed out", "TimeoutError")), 10000);
      const token = generation;
      const start = performance.now();
      try {
        if (cake) await identify(cake, token, signal);
        else await detect(current, token, signal);
      } catch (error) {
        if (controller.signal.aborted || token !== generation || (cake && cake.id !== selection.current)) return;
        const message = error.name === "TimeoutError" ? "Scan timed out. Try again." : error.message;
        retryAfter = performance.now() + (error.status === 429 ? 10000 : 3000);
        if (cake) {
          const results = new Map(active.results).set(cake.id, { error: message });
          active = { ...active, results, pendingLabel: null };
          setScene(active);
        } else {
          lastSent = current;
        }
        setStatus(message);
      } finally {
        clearTimeout(timeout);
        request = null;
        requestCake = null;
        if (import.meta.env.DEV) console.debug(cake ? "Cake match" : "Cake outline", Math.round(performance.now() - start), "ms");
      }
    }

    function scan() {
      schedule();
      if (document.hidden || video.readyState < 2) {
        if (previous) clearScene();
        previous = null;
        return;
      }
      const current = readSample();
      const now = performance.now();
      if (rescan.current) {
        clearScene();
        nextScan = retryAfter = 0;
        rescan.current = false;
      }
      const stable = previous && difference(previous, current) < STABILITY_THRESHOLD;
      previous = current;
      let drift = 0;
      if (active) {
        const tracked = track(active.source, current, active.cakes, 4);
        if (!tracked) {
          clearScene();
          setStatus("Finding cakes…");
        } else {
          drift = tracked.error;
          const moved = active.cakes.some(({ id }) => {
            const next = tracked.updated[id];
            return !next || next[0] !== positions[id][0] || next[1] !== positions[id][1];
          });
          if (moved) {
            positions = tracked.updated;
            if (Object.keys(positions).length !== active.cakes.length) {
              active = { ...active, cakes: active.cakes.filter(cake => positions[cake.id]) };
              setScene(active);
            }
            setOffsets(positions);
          }
        }
      }
      if (requestCake && requestCake !== selection.current) request.abort();
      if (request || now < retryAfter) return;
      if (active) {
        const selected = active.cakes.find(cake => cake.id === selection.current);
        if (selected && !active.results.has(selected.id)) {
          void run(null, selected);
          return;
        }
        // Verify changed views quietly without repeatedly uploading a still scene.
        if (now - lastScan < 3500 || (drift < 16 && difference(active.source, current) < NEW_SCENE_THRESHOLD)) return;
      } else if (lastSent && difference(lastSent, current) < 9) {
        return;
      }
      waitingSince ??= now;
      if (now < nextScan || (!stable && now - waitingSince < MAX_FRAME_WAIT)) return;
      waitingSince = null;
      lastScan = now;
      // Leave room for identification calls under the shared 60 requests/minute limit.
      while (scans.length && scans[0] < now - 60000) scans.shift();
      if (scans.length >= 26) {
        setStatus("Taking a short pause before scanning again…");
        return;
      }
      scans.push(now);
      nextScan = now + 450;
      if (!active) setStatus("Finding cakes…");
      void run(current);
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraFailed(true);
        setStatus("Live camera requires HTTPS or localhost.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 960 }, height: { ideal: 720 } },
        });
        if (controller.signal.aborted) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (controller.signal.aborted) return;
        setStatus("Point the camera at a cake");
        scan();
      } catch (error) {
        stream?.getTracks().forEach(track => track.stop());
        if (!controller.signal.aborted) {
          setCameraFailed(true);
          setStatus(cameraError(error));
        }
      }
    }

    start();
    return () => {
      controller.abort();
      request?.abort();
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    };
  }, [session]);

  return (
    <div className="p-5 space-y-3.5 overflow-y-auto">
      <div className="flex justify-center rounded-2xl bg-foreground overflow-hidden ring-1 ring-divider">
        <div
          className="relative isolate"
          style={{ width: `min(100%, ${42 * videoAspect}vh)`, aspectRatio: videoAspect }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Live cake camera"
            onResize={(event) => {
              const { videoWidth, videoHeight } = event.currentTarget;
              if (videoWidth && videoHeight) setVideoAspect(videoWidth / videoHeight);
            }}
            className="absolute inset-0 z-0 size-full object-fill"
          />
          {!!scene && (
            <>
              <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 z-10 size-full pointer-events-none">
                {scene.cakes.flatMap(cake => (cake.outlines ?? []).map((path, index) => (
                  <g key={`${cake.id}-${index}`} transform={`translate(${offsets[cake.id].map(n => n * 1000 / SIZE).join(" ")})`}>
                    <polygon
                      points={path.map(([x, y]) => `${x * 1000},${y * 1000}`).join(" ")}
                      stroke="#171717"
                      strokeWidth={cake.id === selectedId ? 7 : 5}
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      fill="none"
                    />
                    <polygon
                      points={path.map(([x, y]) => `${x * 1000},${y * 1000}`).join(" ")}
                      stroke={cake.color}
                      strokeWidth={cake.id === selectedId ? 4 : 3}
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      fill={cake.id === selectedId ? cake.color : "none"}
                      fillOpacity={0.16}
                    />
                  </g>
                )))}
              </svg>
              {scene.cakes.map(cake => (
                <button
                  key={cake.id}
                  type="button"
                  aria-label={`Identify live cake ${cake.id}`}
                  aria-pressed={cake.id === selectedId}
                  onClick={() => select(cake.id)}
                  style={{ left: `${(cake.center[0] + offsets[cake.id][0] / SIZE) * 100}%`, top: `${(cake.center[1] + offsets[cake.id][1] / SIZE) * 100}%`, backgroundColor: cake.color }}
                  className="absolute z-20 -translate-x-1/2 -translate-y-1/2 size-9 rounded-full border-2 border-white aria-pressed:border-foreground font-bold text-foreground cursor-pointer shadow-sm"
                >
                  {cake.id}
                  {cake.id === selectedId && match?.data?.cake && (
                    <span className="absolute top-full mt-1 left-1/2 -translate-x-1/2 rounded-lg bg-black/80 text-white text-xs px-2 py-1 whitespace-nowrap pointer-events-none">
                      {match.data.cake.name} · {currency.format(match.data.cake.price_per_kg_paise / 100)}/kg
                    </span>
                  )}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p role="status" className="text-xs font-medium text-secondary">{status}</p>
        <button
          type="button"
          onClick={() => {
            setScene(null);
            if (cameraFailed) {
              setCameraFailed(false);
              setStatus("Opening camera…");
              setSession(value => value + 1);
            } else {
              rescan.current = true;
              setStatus("Finding cakes…");
            }
          }}
          className="shrink-0 rounded-full bg-surface-alt hover:bg-primary-light border border-divider px-3.5 py-1.5 text-xs font-semibold text-primary-dark transition-colors cursor-pointer"
        >
          {cameraFailed ? "Retry camera" : "Scan again"}
        </button>
      </div>

      {selectedCake && (
        <section aria-live="polite" className="flex items-center gap-3.5 rounded-2xl bg-surface-alt/70 border border-divider p-2.5">
          <img
            src={`data:image/jpeg;base64,${selectedCake.crop}`}
            alt={`Cake ${selectedId}`}
            className="size-20 rounded-xl object-cover shrink-0 border border-divider-light"
          />
          <div className="min-w-0">
            <p className="font-display font-semibold text-base text-foreground truncate">
              {match?.data?.cake?.name ?? `Cake ${selectedId}`}
            </p>
            <p className="text-xs font-medium text-secondary mt-0.5 tabular-nums">
              {match?.error ?? (match?.data?.cake
                ? `${currency.format(match.data.cake.price_per_kg_paise / 100)} per kg`
                : match ? "No match found. Try another angle." : "Identifying cake…")}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
