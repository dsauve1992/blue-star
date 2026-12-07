import {
  PythonProtocolError,
  PythonScriptError,
  PythonScriptRunner,
} from '../../../../shared/services/python-script-runner';
import { PythonStockClassifierService } from './python-stock-classifier.service';

jest.mock('../../../../shared/services/python-script-runner', () => ({
  ...jest.requireActual<
    typeof import('../../../../shared/services/python-script-runner')
  >('../../../../shared/services/python-script-runner'),
  PythonScriptRunner: jest.fn(),
}));

const RESPONSE = {
  ticker: 'AAPL',
  sector: 'Technology',
  industry: 'Consumer Electronics',
  industryKey: 'consumer-electronics',
};

describe('PythonStockClassifierService', () => {
  let runJsonLine: jest.Mock;
  let service: PythonStockClassifierService;

  beforeEach(() => {
    runJsonLine = jest.fn();
    (PythonScriptRunner as unknown as jest.Mock).mockImplementation(() => ({
      runJsonLine,
    }));
    service = new PythonStockClassifierService();
  });

  it('passes the normalised ticker as a single argv entry', async () => {
    runJsonLine.mockResolvedValue(RESPONSE);

    const result = await service.classify(' aapl ');

    expect(runJsonLine).toHaveBeenCalledWith(['AAPL'], {
      timeoutMs: 30000,
      maxBufferBytes: 1024 * 1024,
    });
    expect(result).toEqual(RESPONSE);
  });

  it('rejects an invalid ticker without running the script', async () => {
    await expect(service.classify('AAPL; id')).rejects.toThrow(
      'Invalid ticker for classifier',
    );
    expect(runJsonLine).not.toHaveBeenCalled();
  });

  it('passes a leading-digit ticker as a single argv entry', async () => {
    runJsonLine.mockResolvedValue(RESPONSE);

    await service.classify('0700.HK');

    expect(runJsonLine).toHaveBeenCalledWith(['0700.HK'], expect.any(Object));
  });

  it.each(['-ABC', 'ABCDEFGHIJKLMNOPQ'])(
    'rejects %s without running the script',
    async (ticker) => {
      await expect(service.classify(ticker)).rejects.toThrow(
        'Invalid ticker for classifier',
      );
      expect(runJsonLine).not.toHaveBeenCalled();
    },
  );

  it('wraps a script failure', async () => {
    runJsonLine.mockRejectedValue(
      new PythonScriptError('exit 1', 1, false, '', 'err'),
    );

    await expect(service.classify('AAPL')).rejects.toThrow(
      'Python classifier failed for AAPL: exit 1',
    );
  });

  it.each([
    [
      'no-json-line',
      undefined,
      'Classifier returned invalid JSON for AAPL: nope',
    ],
    [
      'unparseable',
      undefined,
      'Classifier returned invalid JSON for AAPL: nope',
    ],
    ['script-error', 'boom', 'Python classifier failed for AAPL: boom'],
  ] as const)(
    'maps a %s protocol error',
    async (kind, scriptError, message) => {
      runJsonLine.mockRejectedValue(
        new PythonProtocolError(kind, 'nope', 0, '', scriptError),
      );

      await expect(service.classify('AAPL')).rejects.toThrow(message);
    },
  );
});
