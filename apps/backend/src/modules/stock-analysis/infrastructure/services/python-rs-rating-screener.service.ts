import { Injectable } from '@nestjs/common';
import {
  RsRatingScreenerService,
  RsRatingResult,
} from '../../domain/services/rs-rating-screener.service';
import {
  PythonProtocolError,
  PythonScriptError,
  PythonScriptRunner,
} from '../../../../shared/services/python-script-runner';

interface PythonRsRatingItem {
  symbol: string;
  rs_rating: number;
  weighted_score: number;
}

interface PythonResponse {
  ratings: PythonRsRatingItem[];
  count: number;
  computed_at: string;
  error?: string;
}

@Injectable()
export class PythonRsRatingScreenerService implements RsRatingScreenerService {
  private readonly runner = new PythonScriptRunner(
    'screener',
    'rs_rating_service.py',
  );

  async fetchRsRatings(): Promise<RsRatingResult[]> {
    try {
      let result: PythonResponse;
      try {
        result = await this.runner.runJsonLine<PythonResponse>(
          ['--format=json', '--quiet'],
          { timeoutMs: 600000, maxBufferBytes: 10 * 1024 * 1024 },
        );
      } catch (error: unknown) {
        throw toScreenerError(error);
      }

      return result.ratings.map((item) => ({
        symbol: item.symbol,
        rsRating: item.rs_rating,
        weightedScore: item.weighted_score,
      }));
    } catch (error) {
      if (error instanceof PythonScriptError && error.timedOut) {
        throw new Error('RS rating screener execution timed out');
      }

      throw new Error(`Failed to execute RS rating screener: ${error}`);
    }
  }
}

function toScreenerError(error: unknown): unknown {
  if (error instanceof PythonScriptError && !error.timedOut) {
    return new Error(
      `RS rating screener failed. Exit code: ${error.exitCode ?? 'unknown'}. Stderr: ${error.stderr || '(empty)'}`,
    );
  }
  if (!(error instanceof PythonProtocolError)) return error;

  switch (error.kind) {
    case 'no-json-line':
      return new Error(
        `RS rating screener did not return valid JSON. Output: ${error.stdout.substring(0, 200)}`,
      );
    case 'unparseable':
      return new Error(
        `Failed to parse RS rating JSON output. Raw output: ${error.stdout.substring(0, 500)}`,
      );
    case 'script-error':
      return new Error(`RS rating screener error: ${error.scriptError}`);
  }
}
