import { Inject, Injectable } from '@nestjs/common';
import { ANTHROPIC_MESSAGES } from '../../constants/tokens';
import {
  ClusterProposalError,
  ClusterProposalInput,
  ClusterProposalResult,
  ClusterProposer,
  SessionResearch,
} from '../../domain/services/cluster-proposer.service';
import {
  ALTERNATIVE_KINDS,
  ClusterProposalSet,
} from '../../domain/value-objects/cluster-proposal';
import type { AnthropicMessages } from './anthropic-messages.client';
import { CLAUDE_SONNET_5_5, textOf, usageOf } from './anthropic-pricing';

export const CLUSTERING_MODEL = CLAUDE_SONNET_5_5;
const MAX_OUTPUT_TOKENS = 16000;

const SYSTEM_PROMPT = `You group the biggest gainers of the last few US trading sessions into theme clusters, using research on why each stock moved.
Each hit lists the sessions it was among the gainers, with that session's catalyst. sessionDate is the current session; the others are the sessions just before it.
A cluster needs a shared catalyst: one event or development that moved every member (a policy decision, a contract award, a read-through from a peer's earnings, a commodity move). A shared business or industry alone is not a cluster.
Company-specific news that happens at the same time is not a shared catalyst: each member's own earnings, guidance, analyst action or deal is its own catalyst, even when they fall in the same reporting window. Group such moves only when the research names one common driver behind all of them (for example the same demand trend cited by every member), and give that driver as the shared catalyst.
Propose a new cluster only when at least 3 tickers share its catalyst. A theme often takes a few sessions to show, so a new cluster may combine hits from different sessions, but it must include at least one hit of the current session. A ticker may belong to two clusters when two catalysts both apply to it.
A tracked cluster is a theme that outlives the catalyst that revealed it. Propose a hit of the current session as an addition to a tracked cluster, by the cluster's id, when its business belongs to that theme and it moved on positive news consistent with the theme, even when that news is its own (earnings, guidance) rather than the cluster's original catalyst. A single hit is enough for an addition. Prefer an addition over a new cluster when a hit fits a tracked theme.
When the grouping of a new cluster is debatable, give alternatives: a split into narrower clusters, or a merge with another proposed cluster, each listing the resulting clusters in full.
Put every hit of the current session that is in no new cluster and no addition in unclustered, with the reason. Leave hits of earlier sessions out of unclustered.
Use only tickers from the hits and from the tracked clusters' members. Every source is a URL copied exactly from the research or the tracked clusters; never invent one, and use null when there is none.`;

const MEMBER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ticker', 'reason', 'catalystToday', 'source'],
  properties: {
    ticker: { type: 'string' },
    reason: { type: 'string' },
    catalystToday: { type: 'string' },
    source: { anyOf: [{ type: 'string' }, { type: 'null' }] },
  },
};

const CLUSTER_PROPERTIES = {
  name: { type: 'string' },
  description: { type: 'string' },
  sharedCatalyst: { type: 'string' },
  sources: { type: 'array', items: { type: 'string' } },
  members: { type: 'array', items: MEMBER_SCHEMA },
};

const CLUSTER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: Object.keys(CLUSTER_PROPERTIES),
  properties: CLUSTER_PROPERTIES,
};

const ALTERNATIVE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'description', 'clusters'],
  properties: {
    kind: { type: 'string', enum: [...ALTERNATIVE_KINDS] },
    description: { type: 'string' },
    clusters: { type: 'array', items: CLUSTER_SCHEMA },
  },
};

export const PROPOSALS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['newClusters', 'additions', 'unclustered'],
  properties: {
    newClusters: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [...Object.keys(CLUSTER_PROPERTIES), 'alternatives'],
        properties: {
          ...CLUSTER_PROPERTIES,
          alternatives: { type: 'array', items: ALTERNATIVE_SCHEMA },
        },
      },
    },
    additions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['existingClusterId', 'ticker', 'reason', 'source'],
        properties: {
          existingClusterId: { type: 'string' },
          ticker: { type: 'string' },
          reason: { type: 'string' },
          source: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        },
      },
    },
    unclustered: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ticker', 'reason'],
        properties: {
          ticker: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
  },
};

interface PromptHit {
  ticker: string;
  business: string;
  sessions: {
    sessionDate: string;
    catalyst: string;
    catalystType: string;
    source: string | null;
  }[];
}

function hitsOf(research: SessionResearch[]): PromptHit[] {
  const byTicker = new Map<string, PromptHit>();
  const oldestFirst = [...research].sort((a, b) =>
    a.sessionDate.value.localeCompare(b.sessionDate.value),
  );
  for (const { sessionDate, research: items } of oldestFirst) {
    for (const item of items) {
      const hit = byTicker.get(item.symbol) ?? {
        ticker: item.symbol,
        business: item.business,
        sessions: [],
      };
      hit.business = item.business;
      hit.sessions.push({
        sessionDate: sessionDate.value,
        catalyst: item.catalystToday,
        catalystType: item.catalystType,
        source: item.source,
      });
      byTicker.set(item.symbol, hit);
    }
  }
  return [...byTicker.values()];
}

function promptOf(input: ClusterProposalInput): string {
  return JSON.stringify({
    sessionDate: input.scanDate.value,
    hits: hitsOf(input.research),
    trackedClusters: input.trackedClusters.map((cluster) => ({
      id: cluster.id,
      name: cluster.name,
      sharedCatalyst: cluster.sharedCatalyst,
      sources: cluster.sources,
      activeMembers: cluster.activeMembers,
    })),
  });
}

@Injectable()
export class AnthropicClusterProposer implements ClusterProposer {
  readonly model = CLUSTERING_MODEL.model;

  constructor(
    @Inject(ANTHROPIC_MESSAGES)
    private readonly messages: AnthropicMessages,
  ) {}

  async propose(input: ClusterProposalInput): Promise<ClusterProposalResult> {
    const message = await this.messages.create({
      model: CLUSTERING_MODEL.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: promptOf(input) }],
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: PROPOSALS_SCHEMA },
      },
    });
    const usage = usageOf(CLUSTERING_MODEL, message);

    if (message.stop_reason !== 'end_turn') {
      throw new ClusterProposalError(
        `Clustering stopped with ${message.stop_reason}`,
        usage,
      );
    }
    try {
      return {
        proposals: JSON.parse(textOf(message)) as ClusterProposalSet,
        usage,
      };
    } catch {
      throw new ClusterProposalError('Clustering returned invalid JSON', usage);
    }
  }
}
