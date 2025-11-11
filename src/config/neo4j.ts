import { z } from "zod";

export type Neo4jConnectionConfig = {
  readonly uri: string;
  readonly username: string;
  readonly password: string;
  readonly database?: string;
};

const Neo4jEnvSchema = z.object({
  NEO4J_URI: z.string().min(1, { message: "NEO4J_URI is required." }),
  NEO4J_USERNAME: z.string().min(1, { message: "NEO4J_USERNAME is required." }),
  NEO4J_PASSWORD: z.string().min(1, { message: "NEO4J_PASSWORD is required." }),
  NEO4J_DATABASE: z
    .string()
    .min(1, { message: "NEO4J_DATABASE cannot be empty when defined." })
    .optional(),
});

let cachedConfig: Neo4jConnectionConfig | null = null;

export const loadNeo4jConfig = (): Neo4jConnectionConfig => {
  if (cachedConfig !== null) {
    return cachedConfig;
  }

  const parsed = Neo4jEnvSchema.parse({
    NEO4J_URI: process.env.NEO4J_URI,
    NEO4J_USERNAME: process.env.NEO4J_USERNAME,
    NEO4J_PASSWORD: process.env.NEO4J_PASSWORD,
    NEO4J_DATABASE: process.env.NEO4J_DATABASE,
  });

  const config: Neo4jConnectionConfig = {
    uri: parsed.NEO4J_URI,
    username: parsed.NEO4J_USERNAME,
    password: parsed.NEO4J_PASSWORD,
    database: parsed.NEO4J_DATABASE,
  };

  cachedConfig = config;
  return config;
};

