// webMenu/src/components/StatusBadge.jsx
import React from "react";
import { Clock, Flame, CheckCircle2, ShoppingBag, XCircle } from "lucide-react";

const STATUS_MAP = {
  pending: {
    bg: "#FEF3C7",
    text: "#B45309",
    border: "#FDE68A",
    label: "Pending",
    Icon: Clock,
  },
  cooking: {
    bg: "#EFF6FF",
    text: "#1D4ED8",
    border: "#BFDBFE",
    label: "Cooking",
    Icon: Flame,
  },
  completed: {
    bg: "#ECFDF5",
    text: "#047857",
    border: "#A7F3D0",
    label: "Ready",
    Icon: CheckCircle2,
  },
  delivered: {
    bg: "#F3F4F6",
    text: "#4B5563",
    border: "#E5E7EB",
    label: "Delivered",
    Icon: ShoppingBag,
  },
  cancelled: {
    bg: "#FEF2F2",
    text: "#B91C1C",
    border: "#FECACA",
    label: "Cancelled",
    Icon: XCircle,
  },
};

const STATUS_ALIASES = {
  preparing: "cooking",
  served: "completed",
};

export const StatusBadge = ({ status = "pending", size = "normal" }) => {
  const normalized = STATUS_ALIASES[status] || status;
  const config = STATUS_MAP[normalized] || STATUS_MAP.pending;
  const Icon = config.Icon;
  const isSmall = size === "small";

  return (
    <span
      style={{
        backgroundColor: config.bg,
        color: config.text,
        borderColor: config.border,
      }}
      className={`inline-flex items-center gap-1 rounded-full border font-bold capitalize ${
        isSmall ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
      }`}
    >
      <Icon className={isSmall ? "w-3 h-3" : "w-3.5 h-3.5"} />
      <span>{config.label}</span>
    </span>
  );
};
