import type { DataRepository } from "./repository";
import {
  closeAllSqliteConnectionsForTest,
  SqliteDataRepository,
} from "./sqlite-repo";

export type { DataRepository };
export { closeAllSqliteConnectionsForTest, SqliteDataRepository };

export function getRepository(_cookieHeader = "", _setCookiesOut: string[] = []): DataRepository {
  return new SqliteDataRepository();
}
