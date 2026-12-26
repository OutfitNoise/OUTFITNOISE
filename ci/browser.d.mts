export const JOBS: Record<string, string[]>;
type Parts = Record<string, string[]>;
export const PARTS: { e2e: Parts; a11y: Parts };
export const EXTENDED: string[];
export function partsOf(job: string, extended?: boolean): Parts | null;
