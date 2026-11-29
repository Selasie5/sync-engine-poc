# Architecture and Project Layout

This is the *target* shape of the engine. Every box starts as a stub and gets built during the roadmap stage noted next to it.

## The mental model

```
                 TERMINAL (client)                                   SERVER
 ┌───────────────────────────────────────────────┐      ┌──────────────────────────────────┐
 │  UI                                           │      │                                  │
 │   │ reads (instant)       ▲ re-render         │      │  push handler  (S4, S5, S6)      │
 │   ▼                       │                   │      │   ├─ dedupe by clientId+mutId    │
 │  queries.ts  (S1, S10) ───┘                   │      │   ├─ run server mutator          │
 │   ▲                                           │      │   ├─ enforce invariants          │
 │   │ local writes                              │      │   └─ append to log               │
 │  store.ts  (S1)  ◄── one transaction ──┐      │ push │                                  │
 │   ▲                                    │      │ ───► │  log.ts   ordered changes  (S4)  │
 │   │ apply optimistically               │      │      │   └─ server version = cursor     │
 │  mutators.ts  (S2) ──────────► outbox.ts (S2) │      │                                  │
 │                                        │      │ pull │  pull handler  (S4, S7)          │
 │  sync-loop.ts  (S4, S6)  ◄─────────────┘      │ ◄─── │   └─ changes since cursor,       │
 │   ├─ push pending mutations                   │      │      filtered to the partition   │
 │   ├─ pull since cursor                        │ poke │                                  │
 │   ├─ rebase: server state + replay pending    │ ◄─── │  fanout.ts  (S9)                 │
 │   └─ retry / backoff / reconnect              │      │  compaction.ts  (S9)             │
 └───────────────────────────────────────────────┘      └──────────────────────────────────┘
                         shared: @sync/core  (ids, clock, operation, protocol, merge)
```

**The write path**: UI calls a mutator. The mutator writes to the local store and the outbox in one transaction, and the UI updates immediately. The sync loop later pushes the outbox to the server.

**The read path**: the UI only ever reads the local store. The server's changes arrive through pull and land in the local store, which triggers the reactive queries.

**Who decides**: the server. Clients *propose* mutations; the server's copy of each mutator is the one that counts. This is the server-authoritative model (Replicache, Zero, Linear). It's the right default for a POS because money and stock need one referee.

## Folder layout

```
sync-engine-poc/
├── README.md
├── package.json              pnpm workspace root, shared scripts
├── pnpm-workspace.yaml
├── tsconfig.base.json        strict TS settings shared by every package
├── tsconfig.json             project references for `tsc -b`
├── vitest.config.ts          one test runner for the whole repo
│
├── packages/                 the engine itself, clean code only
│   ├── core/                 @sync/core: pure logic, no I/O, runs anywhere
│   │   └── src/
│   │       ├── ids.ts        S2  client IDs, mutation IDs, entity IDs
│   │       ├── operation.ts  S2  what a mutation looks like
│   │       ├── clock.ts      S3  Lamport and HLC
│   │       ├── protocol.ts   S4  push/pull message shapes
│   │       └── merge.ts      S5  conflict-resolution strategies
│   │
│   ├── client/               @sync/client: runs on the terminal
│   │   └── src/
│   │       ├── store.ts      S1  local persistent store
│   │       ├── queries.ts    S1  reactive queries (optimized in S10)
│   │       ├── mutators.ts   S2  optimistic writes
│   │       ├── outbox.ts     S2  durable pending-mutation queue
│   │       └── sync-loop.ts  S4  push, pull, rebase (hardened in S6)
│   │
│   └── server/               @sync/server: the referee
│       └── src/
│           ├── log.ts        S4  authoritative ordered change log
│           ├── push.ts       S4  apply mutations (invariants in S5, dedupe in S6)
│           ├── pull.ts       S4  serve changes (partitions in S7)
│           ├── fanout.ts     S9  pokes to connected clients
│           └── compaction.ts S9  snapshots and tombstone GC
│
├── apps/
│   └── pos-demo/             S12 simulated store: server + N terminals + scenarios
│       └── src/
│           ├── schema.ts     products, stock, carts, sales, payments, shifts
│           ├── scenarios.ts  scripted failure scenarios
│           └── index.ts
│
├── labs/                     messy, one folder per stage, throwaway
│   └── README.md             list of suggested labs and the question each answers
│
└── docs/
    ├── ROADMAP.md            the learning path (start here)
    ├── ARCHITECTURE.md       this file
    ├── POS-MAPPING.md        how each POS entity syncs and resolves conflicts
    ├── GLOSSARY.md           terms, in plain words
    ├── decisions/            ADRs: one file per real design choice
    └── notes/                your answers to each stage's questions
```

## Why it's split this way

- **`core` has no I/O.** Clocks, IDs, and merge rules are pure functions, so you can test them exhaustively and run them in a simulator (Stage 11).
- **`client` and `server` depend only on `core`**, never on each other. The protocol in `core/protocol.ts` is the only contract between them, which is how it will be in the real POS.
- **`labs/` vs `packages/`.** Labs are for learning by breaking things. Code only moves into `packages/` once you understand it. That keeps the engine readable enough to show the team.
- **`apps/pos-demo`** is where the engine meets real POS rules. If something is awkward to express there, that's a finding worth writing down.

## Open decisions

To settle as ADRs when you reach the relevant stage:

| Decision | Stage | Options |
|---|---|---|
| Local store for the Node POC | 1 | `better-sqlite3`, `node:sqlite`, in-memory map first |
| ID format | 2 | UUIDv7, ULID |
| Ordering source | 3, 4 | Server version only, HLC, both |
| Transport | 4 | In-memory first, then HTTP + WebSocket or SSE |
| Server database | 4, 9 | In-memory, SQLite, Postgres |
| Oversell policy | 5 | Reject, accept and flag, accept and backorder |
| Build vs adopt | 12 | Own engine, Zero, PowerSync, ElectricSQL, other |
