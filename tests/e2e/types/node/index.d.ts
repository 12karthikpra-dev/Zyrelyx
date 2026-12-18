// Minimal Node.js type definitions for E2E tests when @types/node is not in package.json.
declare global {
  interface Buffer extends Uint8Array {
    toString(encoding?: string, start?: number, end?: number): string;
    equals(otherBuffer: Uint8Array): boolean;
    slice(start?: number, end?: number): Buffer;
    subarray(start?: number, end?: number): Buffer;
    readUInt8(offset?: number): number;
    readUInt32BE(offset?: number): number;
  }

  interface BufferConstructor {
    from(value: string | ArrayBufferLike | ArrayLike<number> | Uint8Array, encoding?: string): Buffer;
    alloc(size: number, fill?: string | number | Uint8Array, encoding?: string): Buffer;
    concat(list: readonly Uint8Array[], totalLength?: number): Buffer;
    isBuffer(obj: unknown): obj is Buffer;
  }

  var Buffer: BufferConstructor;

  namespace NodeJS {
    interface ProcessEnv {
      [key: string]: string | undefined;
    }
    interface Process {
      env: ProcessEnv;
      cwd(): string;
      platform: string;
      argv: string[];
      exit(code?: number): never;
    }
    interface ReadableStream {}
    interface WritableStream {}
  }

  var process: NodeJS.Process;
}

declare module 'node:fs' {
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string, encoding: 'utf8' | 'utf-8'): string;
  export function readFileSync(path: string): Buffer;
  export function writeFileSync(path: string, data: string | Uint8Array): void;
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function statSync(path: string): { size: number; isFile(): boolean; isDirectory(): boolean };
  export function readdirSync(path: string, options?: { withFileTypes?: boolean; recursive?: boolean }): any[];
}

declare module 'fs' {
  export * from 'node:fs';
  export class ReadStream {}
}

declare module 'node:path' {
  export function resolve(...paths: string[]): string;
  export function join(...paths: string[]): string;
  export function dirname(p: string): string;
  export function basename(p: string, ext?: string): string;
  export function extname(p: string): string;
  export function relative(from: string, to: string): string;
}

declare module 'path' {
  export * from 'node:path';
}

declare module 'node:os' {
  export function tmpdir(): string;
}

declare module 'node:crypto' {
  export function createHash(algorithm: string): {
    update(data: string | Uint8Array): any;
    digest(encoding: 'hex' | 'base64'): string;
  };
  export function randomUUID(): string;
}

declare module 'child_process' {
  export class ChildProcess {}
}

declare module 'stream' {
  export class Readable {}
}

export {};
