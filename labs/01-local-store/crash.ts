/**
 * Lab 01, experiment 2: what a crash leaves behind.
 *
 * Question: if a terminal dies halfway through recording a sale, what is on disk?
 *
 * A sale is 4 writes:
 *   1. the sale row        (receipt, total)
 *   2. line 1              (Milo x2)
 *   3. line 2              (Sugar x1)
 *   4. the stock update    (Milo -2, Sugar -1)
 *
 * The parent process starts a child that does those writes slowly, and kills it
 * the moment it reports "wrote 2". Then the parent opens the database and checks it.
 *
 * Run:  pnpm --filter @labs/01-local-store crash
 */
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

type Mode = "no-tx" | "tx";
const DB_FILE = "crash.db";
const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// ======================= CHILD: the terminal recording a sale =======================
function recordSale(mode: Mode) {
  const db = new DatabaseSync(DB_FILE);
  db.exec("PRAGMA journal_mode = WAL");

  const steps: Array<() => void> = [
    () => db.prepare("INSERT INTO sales (id, receipt_no, total) VALUES ('s1', 'T1-000001', 1500)").run(),
    () => db.prepare("INSERT INTO sale_lines (sale_id, product_id, qty, unit_price) VALUES ('s1', 'milo', 2, 500)").run(),
    () => db.prepare("INSERT INTO sale_lines (sale_id, product_id, qty, unit_price) VALUES ('s1', 'sugar', 1, 500)").run(),
    () => db.prepare("UPDATE stock SET qty = qty - CASE product_id WHEN 'milo' THEN 2 WHEN 'sugar' THEN 1 END").run(),
  ];

  if (mode === "tx") db.exec("BEGIN");
  steps.forEach((step, i) => {
    step();
    console.log(`wrote ${i + 1}`); // the parent listens for this
    sleep(300);                    // give the parent time to kill us mid-sale
  });
  if (mode === "tx") db.exec("COMMIT");
  console.log("done");
}

// ======================= PARENT: the experiment =======================
function freshDatabase() {
  for (const f of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) rmSync(f, { force: true });
  const db = new DatabaseSync(DB_FILE);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE sales      (id TEXT PRIMARY KEY, receipt_no TEXT, total INTEGER);
    CREATE TABLE sale_lines (sale_id TEXT, product_id TEXT, qty INTEGER, unit_price INTEGER);
    CREATE TABLE stock      (product_id TEXT PRIMARY KEY, qty INTEGER);
    INSERT INTO stock VALUES ('milo', 10), ('sugar', 10);
  `);
  db.close();
}

function runChild(mode: Mode, killAfter: number | null): Promise<string> {
  return new Promise((resolve) => {
    const self = fileURLToPath(import.meta.url);
    const child = spawn(process.execPath, [...process.execArgv, self, "child", mode]);
    let killed = false;
    child.stdout.on("data", (buf: Buffer) => {
      if (killAfter !== null && !killed && buf.toString().includes(`wrote ${killAfter}`)) {
        killed = true;
        child.kill("SIGKILL"); // abrupt: no cleanup, no COMMIT, like pulling the plug on the app
      }
    });
    child.on("exit", () => resolve(killed ? `killed after write ${killAfter}` : "finished normally"));
  });
}

function inspect() {
  // Opening the database is when SQLite recovers: anything not committed is ignored.
  const db = new DatabaseSync(DB_FILE);
  const sale = db.prepare("SELECT * FROM sales").get() as { total: number } | undefined;
  const lines = db.prepare("SELECT product_id, qty, unit_price FROM sale_lines").all() as
    Array<{ product_id: string; qty: number; unit_price: number }>;
  const stock = db.prepare("SELECT product_id, qty FROM stock ORDER BY product_id").all() as
    Array<{ product_id: string; qty: number }>;
  db.close();

  const lineTotal = lines.reduce((sum, l) => sum + l.qty * l.unit_price, 0);
  const unitsSold = lines.reduce((sum, l) => sum + l.qty, 0);
  const unitsMissingFromStock = stock.reduce((sum, s) => sum + (10 - s.qty), 0);

  console.log(`  sale row : ${sale ? `yes, total ${sale.total}` : "no"}`);
  console.log(`  lines    : ${lines.length}  ${lines.map((l) => `${l.product_id} x${l.qty}`).join(", ")}`);
  console.log(`  stock    : ${stock.map((s) => `${s.product_id}=${s.qty}`).join(", ")}   (started at 10 each)`);

  const problems: string[] = [];
  if (sale && sale.total !== lineTotal) problems.push(`receipt says ${sale.total}, lines add up to ${lineTotal}`);
  if (unitsSold !== unitsMissingFromStock) problems.push(`lines sold ${unitsSold} units, stock went down by ${unitsMissingFromStock}`);
  console.log(problems.length ? `  ❌ INCONSISTENT: ${problems.join("; ")}` : "  ✅ consistent");
}

async function experiment() {
  const scenarios: Array<[string, Mode, number | null]> = [
    ["No transaction, crash after write 2", "no-tx", 2],
    ["One transaction, crash after write 2", "tx", 2],
    ["One transaction, no crash", "tx", null],
  ];
  for (const [title, mode, killAfter] of scenarios) {
    freshDatabase();
    const outcome = await runChild(mode, killAfter);
    console.log(`\n${title}  [${outcome}]`);
    inspect();
  }
  console.log();
}

if (process.argv[2] === "child") recordSale(process.argv[3] as Mode);
else await experiment();
