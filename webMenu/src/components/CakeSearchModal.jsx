import { useEffect, useRef, useState } from "react";
import { ScanLine, Video, Upload, Image as ImageIcon, X, Trash2, RefreshCw } from "lucide-react";
import { maskedCakeFile, searchCakePhoto, segmentCakePhoto } from "../api";
import { LiveCakeSearch } from "./LiveCakeSearch";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CakeSearchModal = ({ onClose }) => {
  const inputRef = useRef(null);
  const closeRef = useRef(null);
  const [upload, setUpload] = useState(null);
  const [live, setLive] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [searching, setSearching] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [segmentation, setSegmentation] = useState(null);
  const [selectedCake, setSelectedCake] = useState(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const url = upload?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [upload]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const busy = searching || detecting;
  const selectedFile = upload?.file || null;
  const previewUrl = upload?.previewUrl || "";

  const handleFile = (file) => {
    if (!file || busy) return;
    setResult(null);
    if (!IMAGE_TYPES.has(file.type)) {
      setError("Choose a JPEG, PNG, or WebP photo.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("Choose a photo no larger than 5 MB.");
      return;
    }
    setError("");
    setSegmentation(null);
    setSelectedCake(null);
    setShowOriginal(false);
    setUpload({ file, previewUrl: URL.createObjectURL(file) });
  };

  const handleInputChange = (e) => {
    const file = e.target.files?.[0];
    handleFile(file);
    e.target.value = "";
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  };

  const handleClear = () => {
    setUpload(null);
    setSegmentation(null);
    setSelectedCake(null);
    setShowOriginal(false);
    setResult(null);
    setError("");
  };

  const handleDetect = async () => {
    if (!selectedFile || busy) return;
    setDetecting(true);
    setResult(null);
    setError("");
    try {
      const data = await segmentCakePhoto(selectedFile);
      if (!data.cakes.length) {
        setError("No cake outlines found. Search with the original photo or try another image.");
        return;
      }
      setSegmentation(data);
      setSelectedCake(data.cakes[0]);
      setShowOriginal(false);
    } catch (err) {
      setError(err.name === "AbortError"
        ? "Finding outlines took too long. You can still search with the original photo."
        : err.message || "Could not find cake outlines.");
    } finally {
      setDetecting(false);
    }
  };

  const handleSearch = async (useMask) => {
    if (!selectedFile || busy) return;
    setSearching(true);
    setResult(null);
    setError("");
    try {
      const data = await searchCakePhoto(useMask ? maskedCakeFile(selectedCake) : selectedFile);
      if (data?.status !== "not_found" && !(data?.status === "matched" && data.cake)) {
        throw new Error("Cake search returned an unexpected response. Please try again.");
      }
      setResult(data);
    } catch (err) {
      setError(err.status === 404
        ? "Cake search is unavailable on this server."
        : err.message || "Cake search failed. Please try again.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-foreground/60 backdrop-blur-xs transition-opacity animate-in fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cake-search-title"
    >
      <div
        className="relative bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-divider-light shadow-[0_12px_32px_rgba(26,16,43,0.22)] overflow-hidden flex flex-col max-h-[90vh] animate-in slide-in-from-bottom-6 sm:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-divider-light flex items-center justify-between gap-3 bg-primary-soft/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center shrink-0 shadow-xs">
              <ScanLine className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="cake-search-title"
                className="font-extrabold text-base text-foreground leading-tight truncate"
              >
                Find a cake
              </h2>
              <p className="text-[11px] font-medium text-secondary truncate">
                {live ? "Show a cake to your camera" : "Select or drop a cake photo from your device"}
              </p>
            </div>
          </div>

          <button
            type="button"
            ref={closeRef}
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-white hover:bg-surface-alt border border-divider-light text-secondary flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2 px-5 pt-3">
          <button type="button" aria-pressed={!live} onClick={() => setLive(false)} className="rounded-lg px-3 py-2 text-xs font-bold text-primary-dark aria-pressed:bg-primary-light">
            Upload photo
          </button>
          <button type="button" aria-pressed={live} disabled={busy} onClick={() => setLive(true)} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-primary-dark aria-pressed:bg-primary-light disabled:opacity-60">
            <Video className="size-4" /> Live camera
          </button>
        </div>
        {live ? <LiveCakeSearch /> : (
          <>
            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto">
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleInputChange}
                className="hidden"
              />

              {previewUrl ? (
                <div className="space-y-3">
                  {segmentation ? (
                    <div className="space-y-3">
                      <div className="flex justify-center rounded-2xl border border-divider-light bg-surface-alt">
                        <div className="relative max-w-full">
                          <img
                            src={showOriginal ? previewUrl : `data:image/jpeg;base64,${segmentation.preview}`}
                            alt={showOriginal ? "Original cake photo" : "Cake photo with outlines"}
                            className="block w-auto max-w-full max-h-64 rounded-2xl"
                          />
                          {!showOriginal && segmentation.cakes.map((cake) => (
                            <button
                              key={cake.id}
                              type="button"
                              aria-label={`Select cake ${cake.id}`}
                              aria-pressed={selectedCake.id === cake.id}
                              disabled={busy}
                              onClick={() => { setSelectedCake(cake); setResult(null); setError(""); }}
                              style={{ left: `${cake.center[0] * 100}%`, top: `${cake.center[1] * 100}%`, backgroundColor: cake.color }}
                              className="absolute -translate-x-1/2 -translate-y-1/2 size-9 rounded-full font-bold text-slate-950 border-2 border-white aria-pressed:border-slate-950 cursor-pointer"
                            >
                              {cake.id}
                            </button>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowOriginal(!showOriginal)}
                        className="text-xs font-bold text-primary-dark underline underline-offset-4 cursor-pointer"
                      >
                        {showOriginal ? "Show cake outlines" : "Show original photo"}
                      </button>
                      <figure className="flex items-center gap-3 rounded-xl border border-divider-light p-2">
                        <img
                          src={`data:image/jpeg;base64,${selectedCake.crop}`}
                          alt={`Masked cake ${selectedCake.id}`}
                          className="size-36 rounded-lg object-contain"
                        />
                        <figcaption className="text-sm font-bold text-foreground">Masked cake {selectedCake.id}</figcaption>
                      </figure>
                    </div>
                  ) : (
                    <>
                      <div className="rounded-2xl overflow-hidden bg-surface-alt border border-divider-light aspect-4/3">
                        <img src={previewUrl} alt={selectedFile.name} className="w-full h-full object-contain" />
                      </div>
                      <button
                        type="button"
                        onClick={handleDetect}
                        disabled={busy}
                        aria-busy={detecting}
                        className="inline-flex items-center gap-2 rounded-lg border border-primary-border px-3 py-2 text-xs font-bold text-primary-dark hover:bg-primary-soft disabled:opacity-60 cursor-pointer"
                      >
                        <ScanLine className="size-4" />
                        {detecting ? "Finding outlines…" : "Find cake outlines"}
                      </button>
                    </>
                  )}

                  <div className="flex items-center justify-between gap-3 bg-primary-soft/70 border border-primary-border rounded-xl px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ImageIcon className="w-4 h-4 text-primary shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">
                          {selectedFile?.name}
                        </p>
                        {selectedFile?.size ? (
                          <p className="text-[11px] text-secondary">
                            {formatFileSize(selectedFile.size)}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        disabled={busy}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-primary-light border border-primary-border text-primary-dark text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Change</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClear}
                        disabled={busy}
                        aria-label="Remove image"
                        className="p-1.5 rounded-lg bg-white hover:bg-danger-light border border-divider text-danger transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`w-full rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-3 ${
                    isDragging
                      ? "border-primary bg-primary-light/60 scale-[0.99]"
                      : "border-primary-border-strong bg-primary-soft/50 hover:bg-primary-soft hover:border-primary"
                  }`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-primary-light text-primary flex items-center justify-center border border-primary-border">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-extrabold text-foreground">
                      Click to upload an image
                    </p>
                    <p className="text-xs text-secondary">
                      or drag and drop a photo here (PNG, JPG, WEBP)
                    </p>
                  </div>
                  <span className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs font-extrabold shadow-xs">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Choose File</span>
                  </span>
                </button>
              )}

              {error && (
                <p role="alert" className="text-xs font-semibold text-danger bg-danger-light border border-danger/20 rounded-xl px-3 py-2">
                  {error}
                </p>
              )}
              {result && (
                <section role="status" className="space-y-1 rounded-xl border border-primary-border bg-primary-soft px-4 py-3">
                  {result.status === "matched" ? (
                    <>
                      <h3 className="font-extrabold text-foreground">{result.cake.name}</h3>
                      <p className="text-sm text-secondary">{result.cake.description}</p>
                      <p className="text-sm font-bold text-primary">
                        {currency.format(result.cake.price_per_kg_paise / 100)} per kg
                      </p>
                    </>
                  ) : (
                    <>
                      <h3 className="font-extrabold text-foreground">No match found</h3>
                      <p className="text-sm text-secondary">Try another photo with the whole cake in view.</p>
                    </>
                  )}
                </section>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t border-divider-light bg-canvas/60 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-surface-alt border border-divider text-secondary text-xs font-bold transition-colors cursor-pointer"
              >
                Close
              </button>
              {selectedCake && (
                <button
                  type="button"
                  onClick={() => handleSearch(false)}
                  disabled={busy}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-surface-alt border border-divider text-secondary text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  Search original
                </button>
              )}
              {previewUrl && (
                <button
                  type="button"
                  onClick={() => handleSearch(Boolean(selectedCake))}
                  disabled={busy}
                  aria-busy={searching}
                  className="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-extrabold shadow-[0_3px_10px_rgba(62,15,141,0.22)] transition-all active:scale-95 cursor-pointer"
                >
                  {searching ? "Searching…" : selectedCake ? "Search with this mask" : "Search for cake"}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
