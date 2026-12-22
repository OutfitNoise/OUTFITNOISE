export const STANDARD: string;
export const COOLIFY: string;
export const CONTRACT: Record<string, string>;
export function normaliseCoolify(text: string): string;
export function compare(standard: string, coolify: string): Promise<string[]>;
export function checkRequired(standard: string): Promise<{ count: number; problems: string[] }>;
