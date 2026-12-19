export type Stack = {
  url: string; prepare(values?: Record<string, string>): void; compose(...args: string[]): string; env(): Record<string, string>;
  up(): string; down(): string; id(service: string): string;
};
export function stack(project?: string, port?: number, image?: string): Stack;
