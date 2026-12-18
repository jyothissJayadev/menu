import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

export function CakePreview({ item, detail = false }) {
  const photos = item.previewImageUrls?.length ? item.previewImageUrls : [item.image];
  return <Gallery key={JSON.stringify(photos)} photos={photos} name={item.name} detail={detail} />;
}

function Gallery({ photos, name, detail }) {
  const frame = useRef(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState([]);
  const images = photos.filter(url => !failed.includes(url));
  const count = images.length;
  const active = index % (count || 1);

  useEffect(() => {
    if (count < 2 || paused) return;
    let timer;
    let visible = false;
    function schedule() {
      clearInterval(timer);
      if (visible && !document.hidden) {
        timer = setInterval(() => setIndex(i => (i + 1) % count), 3000);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer.observe(frame.current);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearInterval(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [count, paused]);

  function move(step) {
    setPaused(true);
    setIndex((active + step + count) % count);
  }

  if (!count) return <span className="text-sm text-secondary">{name}</span>;
  const control = "grid size-9 place-items-center rounded-full bg-white/90 shadow-sm text-foreground cursor-pointer";
  return (
    <div ref={frame} className={detail ? "relative w-full overflow-hidden" : "absolute inset-0 overflow-hidden"}>
      <div
        className="flex size-full transition-transform duration-500 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(-${active * 100}%)` }}
      >
        {images.map((url, i) => (
          <img
            key={url}
            src={url}
            alt={name}
            aria-hidden={active !== i}
            loading={detail ? "eager" : "lazy"}
            onError={() => setFailed(old => [...old, url])}
            className={detail
              ? "w-full shrink-0 max-h-[52vh] sm:max-h-[420px] object-contain"
              : "size-full shrink-0 object-cover"}
          />
        ))}
      </div>
      {count > 1 && (
        <>
          <span aria-hidden="true" className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1 rounded-full bg-black/45 px-2 py-1">
            {images.map((url, i) => (
              <span key={url} className={`size-1.5 rounded-full ${i === active ? "bg-white" : "bg-white/40"}`} />
            ))}
          </span>
          {detail && (
            <>
              <button type="button" className={`${control} absolute top-3.5 left-3.5`} aria-label={paused ? "Play photos" : "Pause photos"} onClick={() => setPaused(!paused)}>
                {paused ? <Play size={16} /> : <Pause size={16} />}
              </button>
              <button type="button" className={`${control} absolute left-3 top-1/2 -translate-y-1/2`} aria-label="Previous photo" onClick={() => move(-1)}>
                <ChevronLeft size={20} />
              </button>
              <button type="button" className={`${control} absolute right-3 top-1/2 -translate-y-1/2`} aria-label="Next photo" onClick={() => move(1)}>
                <ChevronRight size={20} />
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
