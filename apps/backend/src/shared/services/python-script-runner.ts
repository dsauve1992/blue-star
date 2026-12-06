import { Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const CHILD_ENV_KEYS = new Set([
  'path',
  'home',
  'lang',
  'lc_all',
  'tz',
  'xdg_cache_home',
  'http_proxy',
  'https_proxy',
  'no_proxy',
  'ssl_cert_file',
  'requests_ca_bundle',
  'systemroot',
]);

function childEnv(): NodeJS.ProcessEnv {
  const allowed = Object.keys(process.env).filter((key) =>
    CHILD_ENV_KEYS.has(key.toLowerCase()),
  );
  return {
    ...Object.fromEntries(allowed.map((key) => [key, process.env[key]])),
    PYTHONUNBUFFERED: '1',
  };
}

export interface PythonScriptRunOptions {
  timeoutMs: number;
  maxBufferBytes: number;
}

export interface PythonScriptOutput {
  stdout: string;
  stderr: string;
}

interface ExecFileFailure extends Error {
  code?: number | string;
  killed?: boolean;
  signal?: string | null;
  stdout?: string;
  stderr?: string;
}

export class PythonScriptError extends Error {
  constructor(
    message: string,
    readonly exitCode: number | null,
    readonly timedOut: boolean,
    readonly stdout: string,
    readonly stderr: string,
  ) {
    super(message);
    this.name = 'PythonScriptError';
  }
}

export type PythonProtocolErrorKind =
  | 'no-json-line'
  | 'unparseable'
  | 'script-error';

export class PythonProtocolError extends Error {
  constructor(
    readonly kind: PythonProtocolErrorKind,
    readonly stdout: string,
    readonly exitCode: number | null,
    readonly stderr: string,
    readonly scriptError?: string,
  ) {
    super(kind);
    this.name = 'PythonProtocolError';
  }
}

export class PythonScriptRunner {
  private readonly logger = new Logger(PythonScriptRunner.name);
  private readonly appDirPath: string;
  private readonly scriptPath: string;
  private readonly pythonExecutable: string;

  constructor(
    appDir: string,
    private readonly script: string,
  ) {
    const workspaceRoot = resolve(process.cwd(), '..');
    this.appDirPath = resolve(workspaceRoot, appDir);
    this.scriptPath = join(this.appDirPath, script);

    if (!existsSync(this.scriptPath)) {
      throw new Error(`Python script not found at ${this.scriptPath}`);
    }

    const venvPython = join(this.appDirPath, 'venv', 'bin', 'python3');
    const venvPythonWindows = join(
      this.appDirPath,
      'venv',
      'Scripts',
      'python.exe',
    );

    if (existsSync(venvPython)) {
      this.pythonExecutable = venvPython;
    } else if (existsSync(venvPythonWindows)) {
      this.pythonExecutable = venvPythonWindows;
    } else {
      this.pythonExecutable = 'python3';
    }
  }

  async run(
    args: string[],
    { timeoutMs, maxBufferBytes }: PythonScriptRunOptions,
  ): Promise<PythonScriptOutput> {
    try {
      return await execFileAsync(
        this.pythonExecutable,
        [this.scriptPath, ...args],
        {
          cwd: this.appDirPath,
          timeout: timeoutMs,
          maxBuffer: maxBufferBytes,
          env: childEnv(),
        },
      );
    } catch (error: unknown) {
      const failure = error as ExecFileFailure;
      throw new PythonScriptError(
        failure.message,
        typeof failure.code === 'number' ? failure.code : null,
        failure.killed === true && failure.signal === 'SIGTERM',
        failure.stdout ?? '',
        failure.stderr ?? '',
      );
    }
  }

  async runJsonLine<T extends { error?: string | null }>(
    args: string[],
    options: PythonScriptRunOptions,
  ): Promise<T> {
    let stdout: string;
    let stderr: string;
    let exitCode: number | null = 0;

    try {
      ({ stdout, stderr } = await this.run(args, options));
    } catch (error: unknown) {
      if (!(error instanceof PythonScriptError) || error.timedOut) {
        throw error;
      }

      this.logger.error(
        `Python script ${this.script} exited ${error.exitCode ?? 'unknown'}`,
        { stderr: error.stderr.substring(0, 1000) },
      );

      if (!error.stdout.trim()) throw error;
      ({ stdout, stderr, exitCode } = error);
    }

    const jsonLine = stdout
      .trim()
      .split('\n')
      .find((line) => {
        const trimmed = line.trim();
        return trimmed.startsWith('{') && trimmed.endsWith('}');
      });

    if (!jsonLine) {
      throw new PythonProtocolError('no-json-line', stdout, exitCode, stderr);
    }

    let result: T;
    try {
      result = JSON.parse(jsonLine) as T;
    } catch {
      throw new PythonProtocolError('unparseable', stdout, exitCode, stderr);
    }

    if (result.error) {
      throw new PythonProtocolError(
        'script-error',
        stdout,
        exitCode,
        stderr,
        result.error,
      );
    }

    return result;
  }
}
