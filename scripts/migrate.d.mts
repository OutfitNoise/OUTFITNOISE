export function migrate(options: {
  connection: { host: string; port: number; database: string; user: string; password: string };
  roles: { name: string; password: string; schema: string }[];
  migrationsDir: string;
  log?: (message: string) => void;
}): Promise<void>;
