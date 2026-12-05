import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { DatabaseService } from '../../../../../config/database.service';
import { ProposalRepository } from '../../../domain/repositories/proposal.repository.interface';
import { ProposalRepositoryImpl } from '../proposal.repository';
import { ClusterRepositoryImpl } from '../cluster.repository';
import { PROPOSAL_REPOSITORY } from '../../../constants/tokens';
import { ProposalRun } from '../../../domain/value-objects/cluster-proposal';
import { ClusterId } from '../../../domain/value-objects/cluster-id';
import { ProposalId } from '../../../domain/value-objects/proposal-id';
import { SessionDate } from '../../../domain/value-objects/session-date';
import { Cluster } from '../../../domain/entities/cluster';
import { Symbol } from '../../../../../shared/value-objects/symbol';
import { UuidGeneratorService } from '../../../../../shared/services/uuid-generator.service';
import {
  CLUSTER_ID,
  JOINED_AT,
  PROPOSAL_ID,
  cluster,
  clusterMember,
  memberId,
  proposal,
  proposedCluster,
} from '../../../test/fixtures';

describe('ProposalRepository Integration', () => {
  let module: TestingModule;
  let repository: ProposalRepository;
  let databaseService: DatabaseService;

  const SCAN_DATE = SessionDate.of('2026-11-25');
  const OTHER_ID = '77777777-7777-4777-8777-777777777777';
  const THIRD_ID = '88888888-8888-4888-8888-888888888888';
  const DECIDED_AT = new Date('2026-11-27T15:00:00.000Z');

  const run = (overrides: Partial<ProposalRun> = {}): ProposalRun => ({
    scanDate: SCAN_DATE,
    status: 'succeeded',
    model: 'claude-sonnet-5-5',
    proposalCount: 2,
    unclustered: [{ ticker: 'DDD', reason: 'Own earnings beat' }],
    dropped: ['Cluster "Too small": 2 valid member(s), needs 3'],
    usage: {
      inputTokens: 20000,
      outputTokens: 3000,
      webSearchRequests: 0,
      costUsd: 0.07,
    },
    error: null,
    startedAt: JOINED_AT,
    finishedAt: JOINED_AT,
    ...overrides,
  });

  const newCluster = proposal({
    content: {
      kind: 'new_cluster',
      cluster: proposedCluster({
        alternatives: [
          {
            kind: 'split',
            description: 'Two',
            clusters: [proposedCluster({ alternatives: undefined })],
          },
        ],
      }),
    },
  });
  const addition = proposal({
    id: ProposalId.of(OTHER_ID),
    content: {
      kind: 'addition',
      addition: {
        existingClusterId: CLUSTER_ID,
        existingClusterName: 'Nuclear',
        ticker: 'EEE',
        reason: 'Also SMR',
        source: null,
      },
    },
  });

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [await ConfigModule.forRoot({ isGlobal: true })],
      providers: [
        DatabaseService,
        { provide: PROPOSAL_REPOSITORY, useClass: ProposalRepositoryImpl },
      ],
    }).compile();
    await module.init();
    repository = module.get<ProposalRepository>(PROPOSAL_REPOSITORY);
    databaseService = module.get<DatabaseService>(DatabaseService);
  });

  afterAll(async () => {
    if (module) await module.close();
  });

  beforeEach(async () => {
    await databaseService.query('DELETE FROM potent_proposals');
    await databaseService.query('DELETE FROM potent_proposal_runs');
  });

  it('should round-trip proposals of both kinds with the run', async () => {
    await repository.replacePending([newCluster, addition], run());

    expect(await repository.findByScanDate(SCAN_DATE)).toEqual([
      newCluster,
      addition,
    ]);
    expect(await repository.findById(ProposalId.of(OTHER_ID))).toEqual(
      addition,
    );
    expect(await repository.findLatestSucceededRun(SCAN_DATE)).toEqual(run());
  });

  it('should replace pending proposals and keep decided ones on a rerun', async () => {
    await repository.replacePending([proposal(), addition], run());
    const rejected = proposal({ status: 'rejected', decidedAt: DECIDED_AT });
    expect(await repository.saveDecision(rejected)).toBe(true);
    const fresh = proposal({ id: ProposalId.of(THIRD_ID) });

    await repository.replacePending([fresh], run({ proposalCount: 1 }));

    expect(await repository.findByScanDate(SCAN_DATE)).toEqual([
      rejected,
      fresh,
    ]);
  });

  it('should store a decision with its clusters only while the proposal is pending', async () => {
    await repository.replacePending([proposal()], run());
    const accepted = proposal({
      status: 'accepted',
      appliedAlternative: 0,
      clusterIds: [ClusterId.of(CLUSTER_ID)],
      decidedAt: DECIDED_AT,
    });

    expect(await repository.saveDecision(accepted)).toBe(true);
    expect(
      await repository.saveDecision(
        proposal({ status: 'rejected', decidedAt: DECIDED_AT }),
      ),
    ).toBe(false);
    expect(await repository.findById(ProposalId.of(PROPOSAL_ID))).toEqual(
      accepted,
    );
  });

  describe('saveAcceptance', () => {
    const FIRST_ID = '99999999-9999-4999-8999-999999999999';
    const SECOND_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const CLUSTER_IDS = [FIRST_ID, SECOND_ID];

    const owned = (ticker: string, overrides = {}) =>
      clusterMember(ticker, { id: memberId(ticker, 7), ...overrides });
    const ownedCluster = (id: string, tickers: string[]) =>
      cluster({
        id: ClusterId.of(id),
        members: tickers.map((ticker) => owned(ticker)),
      });
    const accepted = (clusterIds: string[]) =>
      proposal({
        status: 'accepted',
        clusterIds: clusterIds.map((id) => ClusterId.of(id)),
        decidedAt: DECIDED_AT,
      });

    const countClusters = async (): Promise<number> => {
      const result = (await databaseService.query(
        'SELECT count(*)::int AS count FROM potent_clusters WHERE id = ANY($1)',
        [CLUSTER_IDS],
      )) as { rows: { count: number }[] };
      return result.rows[0].count;
    };
    const countMembers = async (): Promise<number> => {
      const result = (await databaseService.query(
        'SELECT count(*)::int AS count FROM potent_cluster_members WHERE cluster_id = ANY($1)',
        [CLUSTER_IDS],
      )) as { rows: { count: number }[] };
      return result.rows[0].count;
    };

    beforeEach(async () => {
      await databaseService.query(
        'DELETE FROM potent_cluster_members WHERE cluster_id = ANY($1)',
        [CLUSTER_IDS],
      );
      await databaseService.query(
        'DELETE FROM potent_clusters WHERE id = ANY($1)',
        [CLUSTER_IDS],
      );
    });

    afterAll(async () => {
      await databaseService.query(
        'DELETE FROM potent_cluster_members WHERE cluster_id = ANY($1)',
        [CLUSTER_IDS],
      );
      await databaseService.query(
        'DELETE FROM potent_clusters WHERE id = ANY($1)',
        [CLUSTER_IDS],
      );
    });

    it('should write the decision and the clusters with their members', async () => {
      await repository.replacePending([proposal()], run());

      const saved = await repository.saveAcceptance(accepted(CLUSTER_IDS), [
        ownedCluster(FIRST_ID, ['AAA']),
        ownedCluster(SECOND_ID, ['BBB', 'CCC']),
      ]);

      expect(saved).toBe(true);
      expect(await repository.findById(ProposalId.of(PROPOSAL_ID))).toEqual(
        accepted(CLUSTER_IDS),
      );
      expect(await countClusters()).toBe(2);
      expect(await countMembers()).toBe(3);
    });

    it('should leave the proposal pending and write no cluster when a cluster write fails', async () => {
      await repository.replacePending([proposal()], run());
      await new ClusterRepositoryImpl(databaseService).save(
        ownedCluster(FIRST_ID, ['AAA']),
      );
      const duplicateTicker = cluster({
        id: ClusterId.of(FIRST_ID),
        members: [owned('AAA', { id: memberId('AAA', 8) })],
      });

      await expect(
        repository.saveAcceptance(accepted([SECOND_ID, FIRST_ID]), [
          ownedCluster(SECOND_ID, ['CCC']),
          duplicateTicker,
        ]),
      ).rejects.toThrow();

      expect(await repository.findById(ProposalId.of(PROPOSAL_ID))).toEqual(
        proposal(),
      );
      expect(await countClusters()).toBe(1);
      expect(await countMembers()).toBe(1);
    });

    it('should add a member to a freshly loaded existing cluster', async () => {
      await repository.replacePending([proposal()], run());
      const clusters = new ClusterRepositoryImpl(databaseService);
      const load = async () =>
        (await clusters.findById(ClusterId.of(FIRST_ID))) as Cluster;
      await clusters.save(ownedCluster(FIRST_ID, ['AAA']));
      const renamed = await load();
      renamed.update({ name: 'Uranium' });
      await clusters.save(renamed);
      const existing = await load();
      jest
        .spyOn(UuidGeneratorService, 'generate')
        .mockReturnValueOnce(memberId('BBB', 7));
      existing.addMember({
        ticker: Symbol.of('BBB'),
        reason: null,
        catalyst: null,
        source: null,
      });

      const saved = await repository.saveAcceptance(accepted([FIRST_ID]), [
        existing,
      ]);

      expect(saved).toBe(true);
      expect(await countMembers()).toBe(2);
      expect((await load()).version).toBe(2);
    });

    it('should return false and write no cluster for an already decided proposal', async () => {
      await repository.replacePending([proposal()], run());
      const rejected = proposal({ status: 'rejected', decidedAt: DECIDED_AT });
      await repository.saveDecision(rejected);

      const saved = await repository.saveAcceptance(accepted([FIRST_ID]), [
        ownedCluster(FIRST_ID, ['AAA']),
      ]);

      expect(saved).toBe(false);
      expect(await repository.findById(ProposalId.of(PROPOSAL_ID))).toEqual(
        rejected,
      );
      expect(await countClusters()).toBe(0);
    });
  });

  it('should return the latest succeeded run, ignoring failures', async () => {
    await repository.replacePending([], run());
    await repository.recordRun(
      run({
        status: 'failed',
        proposalCount: 0,
        unclustered: [],
        dropped: [],
        error: 'refusal',
        finishedAt: DECIDED_AT,
      }),
    );

    expect(await repository.findLatestSucceededRun(SCAN_DATE)).toEqual(run());
    expect(
      await repository.findLatestSucceededRun(SessionDate.of('2026-11-26')),
    ).toBeNull();
  });
});
