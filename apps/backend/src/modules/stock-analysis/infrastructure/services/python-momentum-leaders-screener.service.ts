import { Injectable } from '@nestjs/common';
import {
  MomentumLeadersScan,
  MomentumLeadersScreenerService,
} from '../../domain/services/momentum-leaders-screener.service';
import {
  PythonProtocolError,
  PythonScriptError,
  PythonScriptRunner,
} from '../../../../shared/services/python-script-runner';

interface PythonLeader {
  symbol: string;
  exchange: string;
  sector: string;
  perf_1m: number;
  perf_3m: number;
  perf_6m: number;
  adr_pct: number;
  rank_1m: number;
  rank_3m: number;
  rank_6m: number;
  rs_score: number;
  top_1m: boolean;
  top_3m: boolean;
  top_6m: boolean;
}

interface PythonResponse {
  scan_date: string;
  universe_size: number;
  leader_count: number;
  leaders: PythonLeader[];
  error?: string;
}

@Injectable()
export class PythonMomentumLeadersScreenerService
  implements MomentumLeadersScreenerService
{
  private readonly runner = new PythonScriptRunner(
    'screener',
    'momentum_leaders_service.py',
  );

  async fetchMomentumLeaders(): Promise<MomentumLeadersScan> {
    let result: PythonResponse;
    try {
      result = await this.runner.runJsonLine<PythonResponse>(
        ['--format=json', '--quiet'],
        { timeoutMs: 600000, maxBufferBytes: 10 * 1024 * 1024 },
      );
    } catch (error: unknown) {
      throw toScreenerError(error);
    }

    return {
      scanDate: result.scan_date,
      universeSize: result.universe_size,
      leaders: result.leaders.map((item) => ({
        symbol: item.symbol,
        exchange: item.exchange,
        sector: item.sector || null,
        perf1M: item.perf_1m,
        perf3M: item.perf_3m,
        perf6M: item.perf_6m,
        adrPct: item.adr_pct,
        rank1M: item.rank_1m,
        rank3M: item.rank_3m,
        rank6M: item.rank_6m,
        rsScore: item.rs_score,
        top1M: item.top_1m,
        top3M: item.top_3m,
        top6M: item.top_6m,
      })),
    };
  }
}

function toScreenerError(error: unknown): unknown {
  if (error instanceof PythonScriptError) {
    return error.timedOut
      ? new Error('Momentum leaders screener execution timed out')
      : new Error(
          `Momentum leaders screener failed. Exit code: ${error.exitCode ?? 'unknown'}. Stderr: ${error.stderr || '(empty)'}`,
        );
  }
  if (!(error instanceof PythonProtocolError)) return error;

  switch (error.kind) {
    case 'no-json-line':
      return new Error(
        `Momentum leaders screener did not return valid JSON. Output: ${error.stdout.substring(0, 200)}`,
      );
    case 'unparseable':
      return new Error(
        `Failed to parse momentum leaders JSON output. Raw output: ${error.stdout.substring(0, 500)}`,
      );
    case 'script-error':
      return new Error(`Momentum leaders screener error: ${error.scriptError}`);
  }
}
