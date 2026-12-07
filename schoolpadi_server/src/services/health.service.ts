export function readHealth() { return { status:'ok', service:'schoolpadi-server', timestamp:new Date().toISOString() } as const; }
