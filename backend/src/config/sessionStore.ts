// Store de sessions PostgreSQL partagé entre Express et l'auth WebSocket
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { config } from "./index";

const PgSession = connectPgSimple(session);
export const sessionStore = new PgSession({ conString: config.databaseUrl, createTableIfMissing: true });
