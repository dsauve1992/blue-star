import { useState } from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
} from "src/global/design-system";
import type {
  NewClusterProposal,
  ProposedMember,
  Tier,
} from "../api/potent-scan.client";
import { useAcceptProposal } from "../hooks/use-accept-proposal";
import { useRejectProposal } from "../hooks/use-reject-proposal";
import {
  CreatedClusterLinks,
  ProposalStatusBadge,
  type CreatedClusterLink,
} from "./ProposalDecision";
import { ProposalEditForm } from "./ProposalEditForm";
import { SourceLink } from "./SourceLink";
import { TierBadge } from "./TierBadge";

export interface MergeOverlap {
  cluster: CreatedClusterLink;
  tickers: string[];
}

interface NewClusterProposalCardProps {
  proposal: NewClusterProposal;
  createdClusters: CreatedClusterLink[];
  mergeOverlaps: MergeOverlap[];
  tierBySymbol: Map<string, Tier | null>;
  hitSymbols: string[];
}

const LABEL_CLASS =
  "text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400";
const HEADER_CLASS = `p-1.5 ${LABEL_CLASS}`;

function MembersTable({
  members,
  tierBySymbol,
}: {
  members: ProposedMember[];
  tierBySymbol: Map<string, Tier | null>;
}) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm text-slate-900 dark:text-slate-100">
          <thead>
            <tr>
              <th className={`${HEADER_CLASS} text-left`}>Ticker</th>
              <th className={`${HEADER_CLASS} text-left`}>Tier</th>
              <th className={`${HEADER_CLASS} text-left`}>Reason</th>
              <th className={`${HEADER_CLASS} text-left`}>Catalyst today</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr
                key={member.ticker}
                className="border-t border-slate-200 align-top dark:border-slate-700"
              >
                <td className="p-1.5 font-mono font-semibold">
                  {member.ticker}
                </td>
                <td className="p-1.5">
                  <TierBadge tier={tierBySymbol.get(member.ticker) ?? null} />
                </td>
                <td className="p-1.5 text-slate-700 dark:text-slate-300">
                  {member.reason}
                </td>
                <td className="p-1.5 text-slate-700 dark:text-slate-300">
                  {member.catalystToday}
                  {member.source && (
                    <div className="text-xs">
                      <SourceLink source={member.source} />
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-slate-200 text-sm text-slate-900 dark:divide-slate-700 dark:text-slate-100 md:hidden">
        {members.map((member) => (
          <li key={member.ticker} className="space-y-1 py-2">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold">{member.ticker}</span>
              <TierBadge tier={tierBySymbol.get(member.ticker) ?? null} />
            </div>
            <p className="break-words text-slate-700 dark:text-slate-300">
              {member.reason}
            </p>
            <div className="break-words text-slate-700 dark:text-slate-300">
              <span className={LABEL_CLASS}>Catalyst today</span>{" "}
              {member.catalystToday}
              {member.source && (
                <div className="text-xs">
                  <SourceLink source={member.source} />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function NewClusterProposalCard({
  proposal,
  createdClusters,
  mergeOverlaps,
  tierBySymbol,
  hitSymbols,
}: NewClusterProposalCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirmingReject, setIsConfirmingReject] = useState(false);
  const accept = useAcceptProposal(proposal.id);
  const reject = useRejectProposal(proposal.id);
  const isPending = proposal.status === "pending";
  const isBusy = accept.isPending || reject.isPending;
  const error = accept.error ?? reject.error;

  return (
    <article>
      <Card className="space-y-4 p-6">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                {proposal.name}
              </h3>
              <ProposalStatusBadge status={proposal.status} />
              {proposal.status === "edited" && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Edited, see cluster for final members
                </span>
              )}
              {proposal.appliedAlternative !== null && (
                <Badge variant="outline">
                  Applied{" "}
                  {proposal.alternatives[proposal.appliedAlternative]?.kind}{" "}
                  alternative
                </Badge>
              )}
            </div>
            <CreatedClusterLinks clusters={createdClusters} />
          </div>
          {isPending && !isEditing && isConfirmingReject && (
            <div
              className="flex flex-wrap items-center gap-2 rounded-md border border-danger-200 bg-danger-50 px-3 py-2 dark:border-danger-800 dark:bg-danger-950"
              onKeyDown={(event) => {
                if (event.key === "Escape") setIsConfirmingReject(false);
              }}
            >
              <span className="text-sm text-danger-800 dark:text-danger-200">
                Reject this proposal?
              </span>
              <Button
                autoFocus
                size="sm"
                variant="destructive"
                disabled={isBusy}
                onClick={() => reject.mutate()}
              >
                Confirm reject
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setIsConfirmingReject(false)}
              >
                Keep
              </Button>
            </div>
          )}
          {isPending && !isEditing && !isConfirmingReject && (
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={isBusy}
                onClick={() => accept.mutate({})}
              >
                Accept
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                onClick={() => setIsEditing(true)}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={isBusy}
                onClick={() => setIsConfirmingReject(true)}
              >
                Reject
              </Button>
            </div>
          )}
        </header>

        {proposal.description && (
          <p className="text-sm text-slate-700 dark:text-slate-300">
            {proposal.description}
          </p>
        )}
        <dl className="grid grid-cols-1 gap-x-3 gap-y-1 text-sm md:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-slate-500 dark:text-slate-400">Catalyst</dt>
          <dd className="text-slate-900 dark:text-slate-100">
            {proposal.sharedCatalyst}
          </dd>
          {proposal.sources.length > 0 && (
            <>
              <dt className="text-slate-500 dark:text-slate-400">Sources</dt>
              <dd>
                <ul className="space-y-0.5">
                  {proposal.sources.map((source) => (
                    <li key={source}>
                      <SourceLink source={source} />
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          )}
        </dl>

        {isPending &&
          mergeOverlaps.map((overlap) => (
            <Alert key={overlap.cluster.id} variant="warning">
              <AlertDescription>
                The applied merge created{" "}
                <span className="font-medium">{overlap.cluster.name}</span> with{" "}
                <span className="font-mono">{overlap.tickers.join(", ")}</span>{" "}
                from this proposal. Reject it if the merge covers it.
              </AlertDescription>
            </Alert>
          ))}

        {isEditing && isPending ? (
          <ProposalEditForm
            proposal={proposal}
            hitSymbols={hitSymbols}
            isPending={accept.isPending}
            onAccept={(edit) =>
              accept.mutate({ edit }, { onSuccess: () => setIsEditing(false) })
            }
            onCancel={() => setIsEditing(false)}
          />
        ) : (
          <MembersTable
            members={proposal.members}
            tierBySymbol={tierBySymbol}
          />
        )}

        {proposal.alternatives.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Alternatives
            </h4>
            {proposal.alternatives.map((alternative, index) => (
              <div
                key={index}
                className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-dashed border-slate-300 p-2 dark:border-slate-600"
              >
                <div className="space-y-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{alternative.kind}</Badge>
                    <span className="text-slate-700 dark:text-slate-300">
                      {alternative.description}
                    </span>
                    {proposal.appliedAlternative === index && (
                      <Badge variant="success">Applied</Badge>
                    )}
                  </div>
                  <ul className="space-y-0.5 text-slate-600 dark:text-slate-400">
                    {alternative.clusters.map((cluster) => (
                      <li key={cluster.name}>
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {cluster.name}
                        </span>
                        :{" "}
                        <span className="font-mono">
                          {cluster.members.map((m) => m.ticker).join(", ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                {isPending && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => accept.mutate({ alternativeIndex: index })}
                  >
                    Apply
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {error && (
          <Alert variant="danger">
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        )}
      </Card>
    </article>
  );
}
