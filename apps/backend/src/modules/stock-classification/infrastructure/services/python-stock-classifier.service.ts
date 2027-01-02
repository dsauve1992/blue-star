import { Injectable, Logger } from '@nestjs/common';
import {
  CLASSIFIABLE_TICKER,
  RawStockClassification,
  StockClassifierService,
} from '../../domain/services/stock-classifier.service';
import {
  PythonProtocolError,
  PythonScriptError,
  PythonScriptRunner,
} from '../../../../shared/services/python-script-runner';

interface ClassifierJsonResponse {
  error?: string | null;
  ticker: string;
  sector: string;
  industry: string;
  industryKey: string;
}

@Injectable()
export class PythonStockClassifierService implements StockClassifierService {
  private readonly logger = new Logger(PythonStockClassifierService.name);
  private readonly runner = new PythonScriptRunner('screener', 'classifier.py');

  async classify(ticker: string): Promise<RawStockClassification> {
    const safeTicker = ticker.trim().toUpperCase();
    if (!CLASSIFIABLE_TICKER.test(safeTicker)) {
      throw new Error(`Invalid ticker for classifier: ${ticker}`);
    }

    let parsed: ClassifierJsonResponse;
    try {
      parsed = await this.runner.runJsonLine<ClassifierJsonResponse>(
        [safeTicker],
        { timeoutMs: 30000, maxBufferBytes: 1024 * 1024 },
      );
    } catch (error: unknown) {
      throw this.toClassifierError(error, safeTicker);
    }

    return {
      ticker: parsed.ticker,
      sector: parsed.sector,
      industry: parsed.industry,
      industryKey: parsed.industryKey,
    };
  }

  private toClassifierError(error: unknown, ticker: string): unknown {
    if (error instanceof PythonScriptError) {
      this.logger.error(
        `Classifier exec failed for ${ticker}: ${error.message}; stderr=${error.stderr}`,
      );
      return new Error(
        `Python classifier failed for ${ticker}: ${error.message}`,
      );
    }
    if (!(error instanceof PythonProtocolError)) return error;

    switch (error.kind) {
      case 'no-json-line':
      case 'unparseable':
        return new Error(
          `Classifier returned invalid JSON for ${ticker}: ${error.stdout.trim().substring(0, 200)}`,
        );
      case 'script-error':
        return new Error(
          `Python classifier failed for ${ticker}: ${error.scriptError}`,
        );
    }
  }
}
