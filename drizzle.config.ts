import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  out: "./drizzle",
  schema: "./src/db/schema.ts",
  dialect: "postgresql",
  tablesFilter: [
    "users",
    "fichas",
    "escudo_mestre",
    "cronica_subgrupos",
    "rolagens_publicas",
    "rolagens_privadas",
    "rolagens_jogadores_publicas",
    "master_quadros_investigacao",
  ],
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
