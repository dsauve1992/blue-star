import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PythonProtocolError,
  PythonScriptError,
  PythonScriptRunner,
} from './python-script-runner';

const OPTIONS = { timeoutMs: 10000, maxBufferBytes: 1024 * 1024 };

describe('PythonScriptRunner', () => {
  let appDir: string;

  beforeEach(() => {
    appDir = mkdtempSync(join(tmpdir(), 'python-runner-'));
  });

  const originalEnv = {
    DB_PASSWORD: process.env.DB_PASSWORD,
    HTTPS_PROXY: process.env.HTTPS_PROXY,
  };

  afterEach(() => {
    rmSync(appDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  function runnerFor(source: string): PythonScriptRunner {
    writeFileSync(join(appDir, 'script.py'), source);
    return new PythonScriptRunner(appDir, 'script.py');
  }

  it('throws at construction when the script is missing', () => {
    expect(() => new PythonScriptRunner(appDir, 'missing.py')).toThrow(
      /Python script not found/,
    );
  });

  it('passes a shell-metacharacter argument as one literal argv entry', async () => {
    const pwned = join(appDir, 'pwned');
    const runner = runnerFor(
      'import json, sys\nprint(json.dumps(sys.argv[1:]))',
    );
    const argument = `AAPL; touch ${pwned}`;

    const { stdout } = await runner.run([argument, '--bars=5'], OPTIONS);

    expect(JSON.parse(stdout)).toEqual([argument, '--bars=5']);
    expect(existsSync(pwned)).toBe(false);
  });

  it('passes only allowlisted environment variables to the child', async () => {
    process.env.DB_PASSWORD = 'secret-sentinel';
    process.env.HTTPS_PROXY = 'http://proxy.sentinel:3128';
    const runner = runnerFor(
      'import json, os\nprint(json.dumps(dict(os.environ)))',
    );

    const { stdout } = await runner.run([], OPTIONS);

    const childEnv = JSON.parse(stdout) as Record<string, string>;
    expect(childEnv).not.toHaveProperty('DB_PASSWORD');
    expect(childEnv.PATH).toBe(process.env.PATH);
    expect(childEnv.HTTPS_PROXY).toBe('http://proxy.sentinel:3128');
    expect(childEnv.PYTHONUNBUFFERED).toBe('1');
  });

  it('reports a timeout', async () => {
    const runner = runnerFor('import time\ntime.sleep(30)');

    const error = await runner
      .run([], { ...OPTIONS, timeoutMs: 300 })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PythonScriptError);
    expect((error as PythonScriptError).timedOut).toBe(true);
  });

  it('carries exit code, stdout and stderr on a non-zero exit', async () => {
    const runner = runnerFor(
      'import sys\nprint("partial")\nprint("boom", file=sys.stderr)\nsys.exit(3)',
    );

    const error = await runner.run([], OPTIONS).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PythonScriptError);
    const scriptError = error as PythonScriptError;
    expect(scriptError.exitCode).toBe(3);
    expect(scriptError.timedOut).toBe(false);
    expect(scriptError.stdout.trim()).toBe('partial');
    expect(scriptError.stderr.trim()).toBe('boom');
  });

  describe('runJsonLine', () => {
    it('returns the JSON line found among log noise', async () => {
      const runner = runnerFor(
        'print("loading")\nprint(\'{"count": 2}\')\nprint("done")',
      );

      await expect(runner.runJsonLine([], OPTIONS)).resolves.toEqual({
        count: 2,
      });
    });

    it('reports a script error from an error line on a non-zero exit', async () => {
      const runner = runnerFor(
        'import sys\nprint(\'{"error": "no data"}\')\nprint("boom", file=sys.stderr)\nsys.exit(1)',
      );

      const error = await runner
        .runJsonLine([], OPTIONS)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PythonProtocolError);
      const protocolError = error as PythonProtocolError;
      expect(protocolError.kind).toBe('script-error');
      expect(protocolError.scriptError).toBe('no data');
      expect(protocolError.exitCode).toBe(1);
      expect(protocolError.stdout.trim()).toBe('{"error": "no data"}');
      expect(protocolError.stderr.trim()).toBe('boom');
    });

    it('resolves a usable line without an error on a non-zero exit', async () => {
      const runner = runnerFor(
        'import sys\nprint(\'{"count": 1}\')\nsys.exit(1)',
      );

      await expect(runner.runJsonLine([], OPTIONS)).resolves.toEqual({
        count: 1,
      });
    });

    it('rethrows the script error when a non-zero exit prints nothing', async () => {
      const runner = runnerFor(
        'import sys\nprint("boom", file=sys.stderr)\nsys.exit(2)',
      );

      const error = await runner
        .runJsonLine([], OPTIONS)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PythonScriptError);
      expect((error as PythonScriptError).exitCode).toBe(2);
    });

    it('reports a missing JSON line', async () => {
      const runner = runnerFor('print("no json here")');

      const error = await runner
        .runJsonLine([], OPTIONS)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PythonProtocolError);
      expect((error as PythonProtocolError).kind).toBe('no-json-line');
      expect((error as PythonProtocolError).exitCode).toBe(0);
    });

    it('reports a malformed JSON line', async () => {
      const runner = runnerFor('print("{not json}")');

      const error = await runner
        .runJsonLine([], OPTIONS)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PythonProtocolError);
      expect((error as PythonProtocolError).kind).toBe('unparseable');
    });

    it('rethrows a timeout even after a JSON line was printed', async () => {
      const runner = runnerFor(
        'import time\nprint(\'{"count": 1}\', flush=True)\ntime.sleep(30)',
      );

      const error = await runner
        .runJsonLine([], { ...OPTIONS, timeoutMs: 300 })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PythonScriptError);
      expect((error as PythonScriptError).timedOut).toBe(true);
    });
  });
});
