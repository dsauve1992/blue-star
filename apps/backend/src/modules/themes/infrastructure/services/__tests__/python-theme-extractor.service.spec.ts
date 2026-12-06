import { Logger } from '@nestjs/common';
import {
  PythonScriptError,
  PythonScriptRunner,
} from '../../../../../shared/services/python-script-runner';
import { PythonThemeExtractorService } from '../python-theme-extractor.service';

const mockRun = jest.fn();

jest.mock('../../../../../shared/services/python-script-runner', () => {
  const actual = jest.requireActual<
    typeof import('../../../../../shared/services/python-script-runner')
  >('../../../../../shared/services/python-script-runner');
  return {
    ...actual,
    PythonScriptRunner: jest.fn().mockImplementation(() => ({ run: mockRun })),
  };
});

const succeedWith = (stdout: string, stderr = '') =>
  mockRun.mockResolvedValue({ stdout, stderr });

const failWith = (
  stdout: string,
  stderr: string,
  options: { exitCode?: number | null; timedOut?: boolean } = {},
) =>
  mockRun.mockRejectedValue(
    new PythonScriptError(
      'Command failed',
      options.exitCode === undefined ? 1 : options.exitCode,
      options.timedOut ?? false,
      stdout,
      stderr,
    ),
  );

describe('PythonThemeExtractorService', () => {
  let service: PythonThemeExtractorService;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    service = new PythonThemeExtractorService();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    mockRun.mockReset();
  });

  it('parses the JSON on stdout and does not warn on stderr progress lines', async () => {
    succeedWith(
      '[{"theme":"AI","tickers":["NVDA","AMD"]}]',
      [
        '🔍 Fetching themes from stocktitan.net...',
        '✅ Found 1 themes',
        '📊 Processing theme 1/1: AI...',
        '   ✅ Found 1 tickers',
      ].join('\n'),
    );

    await expect(service.extractThemes()).resolves.toEqual([
      { theme: 'AI', tickers: ['NVDA', 'AMD'] },
    ]);
    expect(PythonScriptRunner).toHaveBeenCalledWith(
      'theme_extractor',
      'main.py',
    );
    expect(mockRun).toHaveBeenCalledWith([], {
      timeoutMs: 600_000,
      maxBufferBytes: 10 * 1024 * 1024,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns on other stderr output', async () => {
    succeedWith('[{"theme":"AI","tickers":["NVDA"]}]', 'rate limited');

    await service.extractThemes();

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('rate limited'));
  });

  it('warns the per-theme error and rate-limit lines but not the progress lines', async () => {
    succeedWith(
      '[{"theme":"AI","tickers":["NVDA"]},{"theme":"Nuclear","tickers":[]}]',
      [
        '🔍 Fetching themes from stocktitan.net...',
        '✅ Found 2 themes',
        '📊 Processing theme 1/2: AI...',
        '   ✅ Found 1 tickers',
        '📊 Processing theme 2/2: Nuclear...',
        '   ⏳ Rate limited, waiting 10s before retry 1/4...',
        '   ❌ Error extracting tickers for Nuclear: Failed to fetch https://www.stocktitan.net/stocks/themes/nuclear: 403 Client Error: Forbidden',
      ].join('\n'),
    );

    await service.extractThemes();

    expect(warn).toHaveBeenCalledTimes(1);
    const [message] = warn.mock.calls[0] as [string];
    expect(message).toContain('Error extracting tickers for Nuclear');
    expect(message).toContain('Rate limited');
    expect(message).not.toContain('Found 2 themes');
    expect(message).not.toContain('Processing theme');
  });

  it('warns a 404 error line that embeds "Not Found"', async () => {
    succeedWith(
      '[{"theme":"Nuclear","tickers":[]}]',
      '   ❌ Error extracting tickers for Nuclear: Failed to fetch https://www.stocktitan.net/stocks/themes/nuclear: 404 Client Error: Not Found for url: https://www.stocktitan.net/stocks/themes/nuclear',
    );

    await service.extractThemes();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Error extracting tickers for Nuclear'),
    );
  });

  it('warns the error line of a theme named Foundry but not its progress line', async () => {
    succeedWith(
      '[{"theme":"Foundry","tickers":[]}]',
      [
        '📊 Processing theme 1/1: Foundry...',
        '   ❌ Error extracting tickers for Foundry: boom',
      ].join('\n'),
    );

    await service.extractThemes();

    expect(warn).toHaveBeenCalledTimes(1);
    const [message] = warn.mock.calls[0] as [string];
    expect(message).toContain('Error extracting tickers for Foundry');
    expect(message).not.toContain('Processing theme');
  });

  it('extracts the JSON array from surrounding stdout text', async () => {
    succeedWith('loading model...\n[{"theme":"AI","tickers":["NVDA"]}]\ndone');

    await expect(service.extractThemes()).resolves.toEqual([
      { theme: 'AI', tickers: ['NVDA'] },
    ]);
  });

  it('reports a timeout', async () => {
    failWith('', '', { exitCode: null, timedOut: true });

    await expect(service.extractThemes()).rejects.toThrow(
      'Python theme extractor timed out after 600s',
    );
  });

  it('fails with stderr when the script exits non-zero with no output', async () => {
    failWith('', 'boom');

    await expect(service.extractThemes()).rejects.toThrow(
      'Python theme extractor failed: Command failed; stderr=boom',
    );
  });

  it('still parses usable stdout when the script exits non-zero', async () => {
    failWith('[{"theme":"AI","tickers":["NVDA"]}]', 'late failure');

    await expect(service.extractThemes()).resolves.toEqual([
      { theme: 'AI', tickers: ['NVDA'] },
    ]);
  });

  it('fails when stdout contains no JSON array', async () => {
    succeedWith('nothing useful here');

    await expect(service.extractThemes()).rejects.toThrow(
      'did not return valid JSON',
    );
  });

  it('fails when the bracketed output is not valid JSON', async () => {
    succeedWith('[{not json}]');

    await expect(service.extractThemes()).rejects.toThrow(
      'Failed to parse Python theme extractor JSON output',
    );
  });
});
