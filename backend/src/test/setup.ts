// Setup vitest : charge .env.test AVANT tout import de l'app (config lit process.env au chargement)
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(__dirname, "..", "..", ".env.test") });
