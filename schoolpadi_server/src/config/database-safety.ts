export interface DatabaseTarget {
  databaseName: string;
  host: string;
  allowSupabasePostgres: boolean;
}

const directSupabaseHost = /^db\.[a-z0-9]{20}\.supabase\.co$/;
const poolerSupabaseHost = /^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/;

export function isSupabaseHost(host: string): boolean {
  const normalizedHost = host.trim().toLowerCase().replace(/\.$/, '');
  return directSupabaseHost.test(normalizedHost) || poolerSupabaseHost.test(normalizedHost);
}

export function isDatabaseTargetAllowed(target: DatabaseTarget): boolean {
  if (target.databaseName.startsWith('schoolpadi_server_')) return true;
  return target.databaseName === 'postgres' && target.allowSupabasePostgres && isSupabaseHost(target.host);
}

export function assertDatabaseTargetAllowed(target: DatabaseTarget): void {
  if (isDatabaseTargetAllowed(target)) return;
  throw new Error('Refusing database operation: use a schoolpadi_server_ database name, or explicitly enable Supabase postgres access for a valid Supabase DB_HOST.');
}
