import {
  getDbClient,
  withDbTransaction
} from "./client";
import { createRuntimeRepositories } from "./demo-repositories";
import {
  createDrizzleRepositories,
  type PlatformRepositories
} from "./repositories";
import {
  createDrizzlePublicTenantRepository,
  createRuntimePublicTenantRepository,
  type PublicTenantRepository
} from "./tenant-repositories";

export type RepositoryMode = "database" | "demo";

type RepositoryOptions = {
  mode: RepositoryMode;
  connectionString?: string;
};

function requireConnectionString(options: RepositoryOptions): string {
  if (!options.connectionString) {
    throw new Error("DATABASE_URL is required when repository mode is database");
  }

  return options.connectionString;
}

export function getPlatformRepositories(options: RepositoryOptions): PlatformRepositories {
  if (options.mode === "demo") {
    return createRuntimeRepositories();
  }

  const db = getDbClient(requireConnectionString(options));
  return createDrizzleRepositories(db);
}

export function getPublicTenantRepository(options: RepositoryOptions): PublicTenantRepository {
  if (options.mode === "demo") {
    return createRuntimePublicTenantRepository();
  }

  const db = getDbClient(requireConnectionString(options));
  return createDrizzlePublicTenantRepository(db);
}

export async function withPlatformRepositoriesTransaction<T>(
  options: RepositoryOptions,
  handler: (repositories: PlatformRepositories) => Promise<T>
): Promise<T> {
  if (options.mode === "demo") {
    return handler(createRuntimeRepositories());
  }

  const db = getDbClient(requireConnectionString(options));
  return withDbTransaction(db, async (tx) => handler(createDrizzleRepositories(tx)));
}
