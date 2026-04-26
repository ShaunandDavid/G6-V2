import { Badge } from "@xenteck/ui";
import type { LeadStatus } from "@xenteck/core";

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  const tone =
    status === "retained" || status === "booked"
      ? "success"
      : status === "disqualified" || status === "archived"
        ? "danger"
        : status === "triaged" || status === "qualified"
          ? "warning"
          : "neutral";

  return <Badge tone={tone}>{status.replaceAll("_", " ")}</Badge>;
}
