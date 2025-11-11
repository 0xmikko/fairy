import { auth, driver as createDriver } from "neo4j-driver";
import type {
  Driver,
  ManagedTransaction,
  Session,
  SessionConfig,
} from "neo4j-driver";

import { loadNeo4jConfig, type Neo4jConnectionConfig } from "@config/neo4j";

export class Neo4jClient {
  private readonly driver: Driver;

  private readonly sessionConfig: SessionConfig | undefined;

  private constructor(driver: Driver, sessionConfig: SessionConfig | undefined) {
    this.driver = driver;
    this.sessionConfig = sessionConfig;
  }

  public static async connect(): Promise<Neo4jClient> {
    const config = loadNeo4jConfig();
    const driver = createDriver(config.uri, auth.basic(config.username, config.password));
    await driver.verifyConnectivity();
    const sessionConfig = config.database === undefined ? undefined : { database: config.database };
    return new Neo4jClient(driver, sessionConfig);
  }

  public getDriver(): Driver {
    return this.driver;
  }

  public getSessionConfig(): SessionConfig | undefined {
    return this.sessionConfig;
  }

  public async runWrite<Result>(
    work: (transaction: ManagedTransaction) => Promise<Result>,
  ): Promise<Result> {
    const session = this.createSession();
    try {
      return await session.executeWrite(async (transaction) => work(transaction));
    } finally {
      await session.close();
    }
  }

  public async runRead<Result>(
    work: (transaction: ManagedTransaction) => Promise<Result>,
  ): Promise<Result> {
    const session = this.createSession();
    try {
      return await session.executeRead(async (transaction) => work(transaction));
    } finally {
      await session.close();
    }
  }

  public async close(): Promise<void> {
    await this.driver.close();
  }

  private createSession(): Session {
    if (this.sessionConfig === undefined) {
      return this.driver.session();
    }

    return this.driver.session(this.sessionConfig);
  }
}

export abstract class Neo4jRepository {
  protected readonly client: Neo4jClient;

  protected constructor(client: Neo4jClient) {
    this.client = client;
  }

  protected get driver(): Driver {
    return this.client.getDriver();
  }

  protected get sessionConfig(): SessionConfig | undefined {
    return this.client.getSessionConfig();
  }

  protected async runWrite<Result>(
    work: (transaction: ManagedTransaction) => Promise<Result>,
  ): Promise<Result> {
    return this.client.runWrite(work);
  }

  protected async runRead<Result>(
    work: (transaction: ManagedTransaction) => Promise<Result>,
  ): Promise<Result> {
    return this.client.runRead(work);
  }

  public async close(): Promise<void> {
    await this.client.close();
  }
}

export type { Neo4jConnectionConfig };

