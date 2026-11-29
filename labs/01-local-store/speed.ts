/**
 * Lab 01, experiment 1: why the UI reads local data.
 *
 * Question: how fast is a local SQLite read compared with asking a server?
 *
 * Part A: load 10,000 products, with and without one transaction around the inserts.
 * Part B: the reads a cashier does all day (scan a barcode, search by name),
 *         local vs a simulated network call.
 *
 * Run:  pnpm --filter @labs/01-local-store speed
 */
import { DatabaseSync } from "node:sqlite";
import { rmSync } from "node:fs";

const DB_FILE = "speed.db";
const PRODUCTS = 10_000;
const NO_TX_SAMPLE = 500; // inserting without a transaction is slow, so only do a sample

// ---------- setup ----------
for (const f of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) rmSync(f, { force: true });

const db = new DatabaseSync(DB_FILE);
// WAL (write-ahead log): writes go to a side log first, so readers aren't blocked by a writer
// and a crash can't leave the main file half-updated.
db.exec("PRAGMA journal_mode = WAL");
db.exec(`
  CREATE TABLE products (
    id    TEXT PRIMARY KEY,
    sku   TEXT NOT NULL UNIQUE,   -- UNIQUE also creates an index, which barcode lookups need
    name  TEXT NOT NULL,
    price INTEGER NOT NULL        -- money as integer minor units (pesewas/cents), never floats
  )
`);

const insert = db.prepare("INSERT INTO products (id, sku, name, price) VALUES (?, ?, ?, ?)");
const words = ["Milo", "Sugar", "Rice", "Oil", "Soap", "Bread", "Milk", "Tea", "Salt", "Beans"];
const product = (i: number) =>
  [`p${i}`, `SKU-${String(i).padStart(6, "0")}`, `${words[i % words.length]} ${i}`, 100 + (i % 5000)] as const;

const time = (fn: () => void) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};
const fmt = (ms: number) => (ms < 1 ? `${(ms * 1000).toFixed(1)} µs` : `${ms.toFixed(1)} ms`);

// ---------- Part A: writes ----------
// Without a transaction, SQLite wraps EVERY insert in its own transaction,
// and each one has to be made durable on disk before the next starts.
const noTx = time(() => {
  for (let i = 0; i < NO_TX_SAMPLE; i++) insert.run(...product(i));
});

// With one transaction, all inserts become durable together, once.
const withTx = time(() => {
  db.exec("BEGIN");
  for (let i = NO_TX_SAMPLE; i < PRODUCTS; i++) insert.run(...product(i));
  db.exec("COMMIT");
});

console.log("\nPart A: inserting products");
console.log(`  no transaction : ${fmt(noTx / NO_TX_SAMPLE)} per insert   (${NO_TX_SAMPLE} rows)`);
console.log(`  one transaction: ${fmt(withTx / (PRODUCTS - NO_TX_SAMPLE))} per insert   (${PRODUCTS - NO_TX_SAMPLE} rows)`);
console.log(`  speed-up       : ~${Math.round(noTx / NO_TX_SAMPLE / (withTx / (PRODUCTS - NO_TX_SAMPLE)))}x`);

// ---------- Part B: reads ----------
const bySku = db.prepare("SELECT * FROM products WHERE sku = ?");
const byName = db.prepare("SELECT * FROM products WHERE name LIKE ? LIMIT 20");

const N = 1_000;
const skuRead = time(() => {
  for (let i = 0; i < N; i++) bySku.get(`SKU-${String((i * 7) % PRODUCTS).padStart(6, "0")}`);
}) / N;
const nameSearch = time(() => {
  for (let i = 0; i < 100; i++) byName.all(`%${words[i % words.length]} 9%`);
}) / 100;

// A pretend server: same query, plus a realistic round-trip on shop Wi-Fi / mobile data.
const fakeNetwork = (latencyMs: number) =>
  new Promise((resolve) => setTimeout(() => resolve(bySku.get("SKU-000042")), latencyMs));

const networkTimes: number[] = [];
for (const latency of [80, 150, 300]) {
  const t = performance.now();
  await fakeNetwork(latency);
  networkTimes.push(performance.now() - t);
}

console.log("\nPart B: reads a cashier does");
console.log(`  local barcode lookup (indexed): ${fmt(skuRead)}`);
console.log(`  local name search (LIKE scan) : ${fmt(nameSearch)}`);
console.log(`  same lookup over network      : ${networkTimes.map(fmt).join(" / ")}  (good / ok / bad Wi-Fi)`);
console.log(`  local is ~${Math.round(networkTimes[1]! / skuRead).toLocaleString()}x faster than an "ok" network\n`);

db.close();
