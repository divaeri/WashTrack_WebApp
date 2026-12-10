import pg from "pg";
import "dotenv/config";

const { Pool } = pg;

// Prefer one DATABASE_URL; otherwise use separate DB_* variables.
let connectionString = process.env.DATABASE_URL;

// Remove ?sslmode=... from the URL so the ssl option below is the one that applies.
if (connectionString) {
  try {
    const url = new URL(connectionString);
    url.searchParams.delete("sslmode");
    connectionString = url.toString();
  } catch {
    // keep the original string if it can't be parsed
  }
}

const config = connectionString
  ? { connectionString }
  : {
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      port: Number(process.env.DB_PORT) || 5432,
    };

const isLocal = /localhost|127\.0\.0\.1/.test(connectionString || process.env.DB_HOST || "");

export const pool = new Pool({
  ...config,
  ssl: isLocal ? false : { rejectUnauthorized: false }, // online databases need SSL
  max: 5,
});

pool.on("error", (error) => console.error("Database pool error:", error));
