import { Injectable } from '@nestjs/common';
import { ConsolidationScreenerService } from '../../domain/services/consolidation-screener.service';
import { ConsolidationResult } from '../../domain/value-objects/consolidation-result';
import {
  PythonProtocolError,
  PythonScriptError,
  PythonScriptRunner,
} from '../../../../shared/services/python-script-runner';

interface PythonConsolidationItem {
  symbol: string;
  is_new: boolean;
  ticker_full_name: string;
}

interface PythonResponse {
  daily: PythonConsolidationItem[];
  weekly: PythonConsolidationItem[];
  dailyCount: number;
  weeklyCount: number;
  error?: string;
}

@Injectable()
export class PythonConsolidationScreenerService
  implements ConsolidationScreenerService
{
  private readonly runner = new PythonScriptRunner('screener', 'main.py');

  async analyzeConsolidations(options: { type: 'daily' | 'weekly' }): Promise<{
    daily: ConsolidationResult[];
    weekly: ConsolidationResult[];
  }> {
    const type = options.type;

    try {
      let result: PythonResponse;
      try {
        result = await this.runner.runJsonLine<PythonResponse>(
          ['--format=json', `--type=${type}`, '--quiet'],
          { timeoutMs: 600000, maxBufferBytes: 10 * 1024 * 1024 },
        );
      } catch (error: unknown) {
        throw toScreenerError(error);
      }

      return {
        daily: result.daily.map((item) =>
          ConsolidationResult.of({
            symbol: item.symbol,
            isNew: item.is_new,
            tickerFullName: item.ticker_full_name,
            timeframe: 'daily',
          }),
        ),
        weekly: result.weekly.map((item) =>
          ConsolidationResult.of({
            symbol: item.symbol,
            isNew: item.is_new,
            tickerFullName: item.ticker_full_name,
            timeframe: 'weekly',
          }),
        ),
      };
    } catch (error) {
      if (error instanceof PythonScriptError && error.timedOut) {
        throw new Error('Python screener execution timed out');
      }

      if (error instanceof SyntaxError) {
        throw new Error(
          `Failed to parse Python screener output: ${error.message}`,
        );
      }

      throw new Error(`Failed to execute Python screener: ${error}`);
    }
  }
}

function toScreenerError(error: unknown): unknown {
  if (error instanceof PythonScriptError && !error.timedOut) {
    const errorDetails = [
      `Exit code: ${error.exitCode ?? 'unknown'}`,
      `Stdout: ${error.stdout || '(empty)'}`,
      `Stderr: ${error.stderr || '(empty)'}`,
      `Error message: ${error.message || 'No message'}`,
    ].join('\n');

    return new Error(`Python screener failed to execute.\n${errorDetails}`);
  }
  if (!(error instanceof PythonProtocolError)) return error;

  switch (error.kind) {
    case 'no-json-line': {
      const errorMessage =
        error.stdout
          .trim()
          .split('\n')
          .find((line) => line.toLowerCase().includes('error')) ||
        error.stdout.trim();
      return new Error(
        `Python screener did not return valid JSON. Output: ${errorMessage.substring(0, 200)}`,
      );
    }
    case 'unparseable':
      return new Error(
        `Failed to parse Python screener JSON output. Raw output: ${error.stdout.substring(0, 500)}`,
      );
    case 'script-error':
      return new Error(`Python screener error: ${error.scriptError}`);
  }
}
