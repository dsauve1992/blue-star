import { Badge } from "src/global/design-system";
import type { ClusterPhase } from "../api/potent-scan.client";

const PHASES = {
  broadening: {
    label: "Broadening",
    variant: "success",
    hint: "More members lead than five sessions ago: money is still arriving.",
  },
  saturated: {
    label: "Saturated",
    variant: "warning",
    hint: "Most members lead at the peak after a rise, with no new leaders: the group may be crowded.",
  },
  steady: {
    label: "Steady",
    variant: "secondary",
    hint: "As many members lead as five sessions ago.",
  },
  draining: {
    label: "Draining",
    variant: "danger",
    hint: "Fewer members lead than five sessions ago: the group is rolling over.",
  },
} as const;

const NO_PHASE_HINT = "Needs six sessions of tier history.";

export function PhaseBadge({ phase }: { phase: ClusterPhase | null }) {
  if (!phase) {
    return (
      <span className="text-slate-400" title={NO_PHASE_HINT}>
        —
      </span>
    );
  }
  const { label, variant, hint } = PHASES[phase];
  return (
    <Badge variant={variant} title={hint}>
      {label}
    </Badge>
  );
}
