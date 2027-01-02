import {
  PythonProtocolError,
  PythonScriptError,
  PythonScriptRunner,
} from '../../../../shared/services/python-script-runner';
import { PythonHeadlineSource } from './python-headline-source.service';

jest.mock('../../../../shared/services/python-script-runner', () => ({
  ...jest.requireActual<
    typeof import('../../../../shared/services/python-script-runner')
  >('../../../../shared/services/python-script-runner'),
  PythonScriptRunner: jest.fn(),
}));

describe('PythonHeadlineSource', () => {
  let runJsonLine: jest.Mock;

  beforeEach(() => {
    runJsonLine = jest.fn();
    jest
      .mocked(PythonScriptRunner)
      .mockImplementation(
        () => ({ runJsonLine }) as unknown as PythonScriptRunner,
      );
  });

  it('should map headlines per symbol and keep per-ticker fetch errors', async () => {
    runJsonLine.mockResolvedValue({
      headlines: {
        AAA: {
          items: [
            {
              title: 'AAA beats',
              publisher: 'Reuters',
              url: 'https://news.example.com/aaa',
              published_at: '2026-11-25T21:00:00Z',
            },
          ],
          error: null,
        },
        BBB: { items: [], error: 'Yahoo down' },
      },
    });

    const result = await new PythonHeadlineSource().fetch([
      'AAA',
      'BBB',
      'CCC',
    ]);

    expect(runJsonLine).toHaveBeenNthCalledWith(
      1,
      ['--tickers', 'AAA,BBB,CCC'],
      expect.any(Object),
    );
    expect(result).toEqual([
      {
        symbol: 'AAA',
        headlines: [
          {
            title: 'AAA beats',
            publisher: 'Reuters',
            url: 'https://news.example.com/aaa',
            publishedAt: '2026-11-25T21:00:00Z',
          },
        ],
        fetchError: null,
      },
      { symbol: 'BBB', headlines: [], fetchError: 'Yahoo down' },
      {
        symbol: 'CCC',
        headlines: [],
        fetchError: 'Missing from headline output',
      },
    ]);
  });

  it('should fail when the script fails', async () => {
    runJsonLine.mockRejectedValue(
      new PythonScriptError('boom', 1, false, '', 'ImportError: yfinance'),
    );

    await expect(new PythonHeadlineSource().fetch(['AAA'])).rejects.toThrow(
      'Headline fetch failed. Exit code: 1. Stderr: ImportError: yfinance',
    );
  });

  it.each([
    [
      'no-json-line',
      undefined,
      'Headline fetch returned no JSON. Output: noise',
    ],
    [
      'unparseable',
      undefined,
      'Headline fetch returned invalid JSON. Output: noise',
    ],
    ['script-error', 'rate limited', 'Headline fetch failed: rate limited'],
  ] as const)(
    'should map a %s protocol error',
    async (kind, scriptError, message) => {
      runJsonLine.mockRejectedValue(
        new PythonProtocolError(kind, 'noise', 0, '', scriptError),
      );

      await expect(new PythonHeadlineSource().fetch(['AAA'])).rejects.toThrow(
        message,
      );
    },
  );
});
