import { resetDatabase } from "./reset-db";

export default function setup() {
  resetDatabase(
    process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/portfolio_test",
  );
}
