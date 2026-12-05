import { Inject, Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { CLUSTER_REPOSITORY, DAILY_BAR_PROVIDER } from '../constants/tokens';
import type { ClusterRepository } from '../domain/repositories/cluster.repository.interface';
import type { DailyBarProvider } from '../domain/services/daily-bar-provider.service';
import { ClusterId } from '../domain/value-objects/cluster-id';
import { SessionDate } from '../domain/value-objects/session-date';
import { InvariantError, NotFoundError } from '../domain/domain-errors';
import { Symbol } from '../../../shared/value-objects/symbol';

const RECENT_BARS_WINDOW_DAYS = 14;

export interface AddClusterMemberRequestDto {
  clusterId: ClusterId;
  ticker: Symbol;
}

@Injectable()
export class AddClusterMemberUseCase {
  constructor(
    @Inject(CLUSTER_REPOSITORY)
    private readonly repository: ClusterRepository,
    @Inject(DAILY_BAR_PROVIDER)
    private readonly dailyBarProvider: DailyBarProvider,
  ) {}

  async execute(request: AddClusterMemberRequestDto): Promise<void> {
    const cluster = await this.repository.findById(request.clusterId);
    if (!cluster) {
      throw new NotFoundError(`Cluster ${request.clusterId.value} not found`);
    }
    await this.assertHasRecentBars(request.ticker);
    cluster.addMember({
      ticker: request.ticker,
      reason: null,
      catalyst: null,
      source: null,
    });
    await this.repository.save(cluster);
  }

  private async assertHasRecentBars(ticker: Symbol): Promise<void> {
    const message = `No daily bars for ${ticker.value} in the last ${RECENT_BARS_WINDOW_DAYS} days: cannot track it`;
    const since = SessionDate.of(
      DateTime.utc()
        .minus({ days: RECENT_BARS_WINDOW_DAYS })
        .toFormat('yyyy-LL-dd'),
    );
    let barCount: number;
    try {
      barCount = (await this.dailyBarProvider.dailyBarsSince(ticker, since))
        .length;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new InvariantError(`${message} (${reason})`);
    }
    if (barCount === 0) throw new InvariantError(message);
  }
}
