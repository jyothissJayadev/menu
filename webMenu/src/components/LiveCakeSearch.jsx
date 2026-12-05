import { useEffect, useRef, useState } from "react";
import { maskedCakeFile, scanLiveCake, searchCakePhoto } from "../api";

const SAMPLE_INTERVAL = 250;
const STABILITY_THRESHOLD = 10;
const MAX_FRAME_WAIT = 1500;
const STALE_OUTLINE_THRESHOLD = 42;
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
  if (error.name === "NotAllowedError") return "Allow camera access, or upload a photo instead.";
  if (error.name === "NotFoundError") return "No camera found. You can upload a photo instead.";
  return "Couldn't start the camera. Check that it isn't in use, or upload a photo.";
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
  const [prediction, setPrediction] = useState(null);
  const selectedCake = scene?.cakes.find(({ id }) => id === selectedId);
  const match = selectedCake?.match
    ? { data: selectedCake.match }
    : selectedCake?.match_error
      ? { error: selectedCake.match_error }
      : prediction?.scene === scene && prediction?.id === selectedId ? prediction : null;

  useEffect(() => {
    const controller = new AbortController();
    const video = videoRef.current;
    const sample = document.createElement("canvas");
    sample.width = sample.height = 24;
    const sampler = sample.getContext("2d", { willReadFrequently: true });
    const frame = document.createElement("canvas");
    const painter = frame.getContext("2d");
    let stream;
    let timer;
    let previous;
    let lastSent;
    let waitingSince = null;
    let scanMode = "live";

    function schedule() {
      if (!controller.signal.aborted) timer = window.setTimeout(scan, SAMPLE_INTERVAL);
    }

    function readSample() {
      sampler.drawImage(video, 0, 0, sample.width, sample.height);
      return sampler.getImageData(0, 0, sample.width, sample.height).data;
    }

    async function requestScan(blob) {
      try {
        return await scanLiveCake(blob, controller.signal, scanMode);
      } catch (error) {
        if (scanMode !== "live" || error.status !== 404 || controller.signal.aborted) throw error;
        scanMode = "segment";
        return scanLiveCake(blob, controller.signal, scanMode);
      }
    }

    async function scan() {
      if (document.hidden || video.readyState < 2) {
        previous = null;
        waitingSince = null;
        schedule();
        return;
      }
      const current = readSample();
      if (rescan.current) {
        lastSent = null;
        previous = null;
        waitingSince = null;
        rescan.current = false;
      }
      const stable = previous && difference(previous, current) < STABILITY_THRESHOLD;
      previous = current;

      const sceneChange = lastSent ? difference(lastSent, current) : Infinity;
      if (sceneChange < NEW_SCENE_THRESHOLD) {
        waitingSince = null;
        schedule();
        return;
      }

      if (sceneChange >= STALE_OUTLINE_THRESHOLD) setScene(null);
      const now = performance.now();
      waitingSince ??= now;
      if (!stable && now - waitingSince < MAX_FRAME_WAIT) {
        setStatus("Hold the camera steady");
        schedule();
        return;
      }

      lastSent = current;
      waitingSince = null;
      setStatus("Identifying cakes…");
      try {
        const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
        frame.width = Math.round(video.videoWidth * scale);
        frame.height = Math.round(video.videoHeight * scale);
        painter.drawImage(video, 0, 0, frame.width, frame.height);
        const blob = await new Promise(resolve => frame.toBlob(resolve, "image/jpeg", 0.85));
        if (controller.signal.aborted) return;
        if (!blob) throw new Error("Couldn't capture a frame. Try scanning again.");
        const data = await requestScan(blob);
        if (controller.signal.aborted || rescan.current) return;
        if (document.hidden || difference(current, readSample()) >= STALE_OUTLINE_THRESHOLD) {
          lastSent = null;
          previous = null;
          setScene(null);
          setStatus("Hold the camera steady");
        } else if (data.cakes.length) {
          setSelectedId(data.cakes[0].id);
          setScene({ cakes: data.cakes, matches: new Map() });
          setStatus(data.cakes.length > 1 ? "Tap an outline marker to identify another cake" : "Cake outlined");
        } else {
          setScene(null);
          setStatus("No cake outlined. Try another angle or scan again.");
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setStatus(error.name === "TimeoutError" ? "The scan timed out. Try scanning again." : error.message);
        }
      } finally {
        schedule();
      }
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraFailed(true);
        setStatus("Live camera needs HTTPS or localhost. You can upload a photo instead.");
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
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    };
  }, [session]);

  useEffect(() => {
    if (!selectedCake || selectedCake.match || selectedCake.match_error) return;
    const controller = new AbortController();
    const id = selectedCake.id;
    async function identify() {
      try {
        const data = scene.matches.get(id)
          ?? await searchCakePhoto(maskedCakeFile(selectedCake), controller.signal);
        if (controller.signal.aborted) return;
        scene.matches.set(id, data);
        setPrediction({ scene, id, data });
      } catch (error) {
        if (!controller.signal.aborted) setPrediction({ scene, id, error: error.message });
      }
    }
    identify();
    return () => controller.abort();
  }, [scene, selectedCake]);

  return (
    <div className="p-5 space-y-3 overflow-y-auto">
      <div className="flex justify-center rounded-xl bg-neutral-950 overflow-hidden">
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
                  <g key={`${cake.id}-${index}`}>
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
                  onClick={() => setSelectedId(cake.id)}
                  style={{ left: `${cake.center[0] * 100}%`, top: `${cake.center[1] * 100}%`, backgroundColor: cake.color }}
                  className="absolute z-20 -translate-x-1/2 -translate-y-1/2 size-9 rounded-full border-2 border-white aria-pressed:border-slate-950 font-bold text-slate-950 cursor-pointer"
                >
                  {cake.id}
                </button>
              ))}
            </>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p role="status" className="text-xs text-secondary">{status}</p>
        <button
          type="button"
          onClick={() => {
            setScene(null);
            setPrediction(null);
            if (cameraFailed) {
              setCameraFailed(false);
              setStatus("Opening camera…");
              setSession(value => value + 1);
            } else {
              rescan.current = true;
              setStatus("Hold the camera steady");
            }
          }}
          className="shrink-0 rounded-lg border border-divider px-3 py-2 text-xs font-bold text-primary-dark cursor-pointer"
        >
          {cameraFailed ? "Retry camera" : "Scan again"}
        </button>
      </div>
      {selectedCake && (
        <section aria-live="polite" className="flex items-center gap-3 rounded-xl border border-divider-light p-2">
          <img src={`data:image/jpeg;base64,${selectedCake.crop}`} alt={`Live masked cake ${selectedId}`} className="size-24 rounded-lg" />
          <div className="text-sm">
            <p className="font-bold text-foreground">{match?.data?.cake?.name ?? `Masked cake ${selectedId}`}</p>
            <p className="text-xs text-secondary">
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
