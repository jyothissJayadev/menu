// webMenu/src/components/StatusBadge.jsx
import React from "react";
import { Clock, Flame, CheckCircle2, ShoppingBag, XCircle } from "lucide-react";

const STATUS_MAP = {
  pending: {
    bg: "#FDF6E4",
    text: "#8F520B",
    border: "#F3DCAA",
    label: "Pending",
    Icon: Clock,
  },
  cooking: {
    bg: "#EEF4FE",
    text: "#1E4DB7",
    border: "#C8DCFB",
    label: "Baking",
    Icon: Flame,
  },
  completed: {
    bg: "#EAF7F1",
    text: "#0F6F4E",
    border: "#B3E6D1",
    label: "Ready",
    Icon: CheckCircle2,
  },
  delivered: {
    bg: "#F3F2F6",
    text: "#4E475F",
    border: "#DFDCE8",
    label: "Delivered",
    Icon: ShoppingBag,
  },
  cancelled: {
    bg: "#FDECEC",
    text: "#B42323",
    border: "#F9C9C9",
    label: "Cancelled",
    Icon: XCircle,
  },
};

const STATUS_ALIASES = {
  preparing: "cooking",
  served: "completed",
  ready: "completed",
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
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${
        isSmall ? "px-2.5 py-0.5 text-xs" : "px-3 py-1 text-xs"
      }`}
    >
      <Icon className={isSmall ? "w-3 h-3" : "w-3.5 h-3.5"} />
      <span>{config.label}</span>
    </span>
  );
};
