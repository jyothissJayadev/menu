export function PickupStatus({ stock }) {
  if (!(stock > 0)) return null;

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-semibold text-emerald-800">
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5">
        <span className="size-1.5 rounded-full bg-emerald-600" />
        Live
      </span>
      Ready for pickup
    </div>
  );
}
