import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";

export function ClustersBackLink() {
  return (
    <Link
      to="/potent-scan?tab=clusters"
      className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
    >
      <ChevronLeft className="h-4 w-4" />
      Clusters
    </Link>
  );
}
