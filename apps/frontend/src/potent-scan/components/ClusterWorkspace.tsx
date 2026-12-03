import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AlertDescription, Card } from "src/global/design-system";
import { useChartGridKeyboardNavigation } from "src/global/hooks/use-chart-grid-keyboard-navigation";
import type { ClusterDetail } from "../api/potent-scan.client";
import { useRemoveClusterMember } from "../hooks/use-remove-cluster-member";
import { memberId, tierDates } from "../utils/member-stats";
import { AddClusterMemberForm } from "./AddClusterMemberForm";
import { ClusterHeader } from "./ClusterHeader";
import { ClusterInfoCard } from "./ClusterInfoCard";
import { ClusterMemberCard } from "./ClusterMemberCard";
import { ClusterMemberDetailPanel } from "./ClusterMemberDetailPanel";
import { ClusterProgressionChart } from "./ClusterProgressionChart";
import { ClustersBackLink } from "./ClustersBackLink";

export function ClusterWorkspace({ cluster }: { cluster: ClusterDetail }) {
  const scrollRootRef = useRef<HTMLDivElement>(null);
  const removeMember = useRemoveClusterMember(cluster.id);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const isTracking = cluster.status === "tracking";

  const dates = useMemo(() => tierDates(cluster.members), [cluster.members]);
  const memberIdGroups = useMemo(
    () => [cluster.members.map(memberId)],
    [cluster.members],
  );
  const selectedMember =
    cluster.members.find((member) => memberId(member) === pickedId) ??
    cluster.members.find((member) => member.removedAt === null) ??
    cluster.members[0];
  const selectedId = selectedMember ? memberId(selectedMember) : null;

  useChartGridKeyboardNavigation({
    tickerGroups: memberIdGroups,
    selectedTicker: selectedId,
    onTickerChange: setPickedId,
  });

  useEffect(() => {
    if (!pickedId) return;
    scrollRootRef.current
      ?.querySelector(`[data-ticker="${CSS.escape(pickedId)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [pickedId]);

  return (
    <div className="flex h-[calc(100vh-var(--app-top-offset))] w-full flex-col md:flex-row">
      <div
        ref={scrollRootRef}
        className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6 md:w-[55%] md:flex-none"
      >
        <ClustersBackLink />
        <ClusterHeader cluster={cluster} />
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Members
          </h2>
          {isTracking && <AddClusterMemberForm clusterId={cluster.id} />}
          {removeMember.error && (
            <Alert variant="danger">
              <AlertDescription>{removeMember.error.message}</AlertDescription>
            </Alert>
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {cluster.members.map((member) => {
              const id = memberId(member);
              return (
                <ClusterMemberCard
                  key={id}
                  member={member}
                  canRemove={isTracking}
                  isRemoving={removeMember.isPending}
                  scrollRootRef={scrollRootRef}
                  isSelected={id === selectedId}
                  onOpen={setPickedId}
                  onRemove={removeMember.mutate}
                />
              );
            })}
          </div>
        </section>
        <ClusterInfoCard cluster={cluster} />
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold">Progression</h2>
          <ClusterProgressionChart days={cluster.dailyTierCounts} />
        </Card>
      </div>

      <aside className="order-first h-[50vh] min-w-0 shrink-0 border-b border-slate-200 dark:border-slate-700/50 md:order-none md:h-auto md:flex-1 md:border-b-0 md:border-l">
        {selectedMember ? (
          <ClusterMemberDetailPanel
            key={selectedId}
            member={selectedMember}
            tierDates={dates}
          />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-sm text-slate-600 dark:text-slate-400">
            This cluster has no members yet.
          </div>
        )}
      </aside>
    </div>
  );
}
