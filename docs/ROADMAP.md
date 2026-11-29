# Learning Roadmap

The goal is to understand sync engines well enough to design one for a multi-terminal POS. You get there by building a small one from scratch, one stage at a time, and breaking it on purpose.

## How to use this roadmap

Each stage has the same parts:

- **Concepts**: what to read and understand first.
- **Questions to answer**: write your answers in `docs/notes/NN-<stage>.md`. If you can't answer one in plain words, you're not done with the stage.
- **Build**: a lab in `labs/NN-*` first, then the clean version in `packages/`.
- **Break it**: a failure you cause on purpose and then explain.
- **Done when**: a concrete check.
- **POS lens**: why this stage matters for the team's POS.

Record any real design choice as an ADR in `docs/decisions/`.

Stages run in order. 0 to 6 are the core engine. 7 to 11 are what make it production-grade. 12 maps it all back to the POS.

```
 Part A: the core loop         Part B: production concerns        Part C: apply
 0 Why local-first             7  Partial sync and auth            12 POS mapping
 1 Local store                 8  Schema evolution
 2 Mutations and outbox        9  Scaling the server
 3 Time and ordering           10 Optimizations
 4 Push/pull protocol          11 Testing distributed behavior
 5 Conflict resolution
 6 Offline and failure
```

## Progress

- [ ] 0 Why local-first
- [ ] 1 Local store
- [ ] 2 Mutations and outbox
- [ ] 3 Time and ordering
- [ ] 4 Push/pull protocol
- [ ] 5 Conflict resolution
- [ ] 6 Offline and failure
- [ ] 7 Partial sync and auth
- [ ] 8 Schema evolution
- [ ] 9 Scaling the server
- [ ] 10 Optimizations
- [ ] 11 Testing distributed behavior
- [ ] 12 POS mapping

---

## Part A: the core loop

### Stage 0: Why local-first

**Concepts**
- The seven ideals of local-first software: fast, multi-device, offline, collaboration, longevity, privacy, user control.
- Request/response apps vs sync-engine apps. In a sync engine the UI reads and writes a local database, and syncing happens in the background.
- The spectrum: offline-capable cache, then server-authoritative sync (Linear, Replicache, Zero), then peer-to-peer CRDTs (Automerge, Yjs).
- What you give up: simplicity, strong consistency, and easy server-side validation.

**Questions to answer**
1. In one paragraph, what is a sync engine?
2. Why is "the app works offline" different from "the app is local-first"?
3. Where on the spectrum does a POS belong, and why? (Hint: money and stock need a referee.)

**Build**: none. Sketch the current POS request flow and mark every point where a network failure blocks a cashier.

**Done when**: you can explain to a teammate why a POS needs a sync engine and not just retries.

**POS lens**: a cashier must always be able to ring up a sale. That one requirement drives everything after this.

**Reading**
- Ink & Switch, *Local-first software: You own your data, in spite of the cloud* (2019).
- Tuomas Artman's talks on the Linear sync engine.
- The localfirst.fm podcast.

---

### Stage 1: The local store

**Concepts**
- The local database is the UI's source of truth. The UI never waits on the network.
- Storage options: SQLite (Node, mobile, desktop), IndexedDB and OPFS-backed SQLite (browser).
- Reactive queries: the UI subscribes to a query and re-renders when the underlying rows change.

**Questions to answer**
1. What has to be true about the local store for a crash mid-write not to corrupt it?
2. How does a reactive query know when to re-run? What is the naive approach and what does it cost?

**Build**: `packages/client/src/store.ts` and a naive `queries.ts` that re-runs every query on every write.

**Break it**: kill the process in the middle of a multi-row write. Is the data half-written?

**Done when**: a script reads 10,000 products from the local store and you've measured it against a network round-trip.

**POS lens**: product lookup and cart totals must be instant and must work with no network.

---

### Stage 2: Mutations and the outbox

**Concepts**
- Store *intent* ("sell 2 of SKU-123"), not just *results* ("stock = 8"). Named mutators make conflicts resolvable later.
- Optimistic updates: apply locally right away, then queue for the server.
- The outbox: a durable queue of pending mutations, written in the same transaction as the local change.
- Client-generated IDs (UUIDv7 or ULID) so you can create records offline.
- Every mutation gets a `clientId` and a monotonically increasing `mutationId`. This is the basis for idempotency.

**Questions to answer**
1. Why must the outbox write and the local data write share one transaction?
2. Why do server auto-increment IDs not work offline? What do receipt numbers become?
3. Intent vs state: show one conflict that state-based sync can't resolve and intent-based sync can.

**Build**: `core/ids.ts`, `core/operation.ts`, `client/outbox.ts`, `client/mutators.ts`.

**Break it**: in a lab version where the two writes are *not* in one transaction, crash between them. Show the lost mutation.

**Done when**: mutations survive a restart and come back out of the outbox in order.

**POS lens**: a completed sale must never be lost, even if the terminal reboots before it syncs.

---

### Stage 3: Time and ordering

**Concepts**
- Wall clocks drift and jump, so you can't use them to order events across machines.
- Lamport clocks give a total order consistent with causality, but carry no real time.
- Vector clocks detect concurrency, but grow with the number of nodes.
- Hybrid Logical Clocks (HLC) stay close to wall time, preserve causality, and fit in 64 bits. This is the usual choice.

**Questions to answer**
1. Two terminals' clocks are 3 minutes apart. Show a case where last-writer-wins by wall clock picks the wrong winner.
2. What does HLC guarantee, and what does it not?
3. In a server-authoritative design, do you even need client clocks for ordering? (Answer now, then revisit after Stage 4.)

**Build**: `core/clock.ts` with a Lamport clock, then an HLC, with property tests (monotonic, causal).

**Break it**: simulate a terminal whose clock is set a day ahead. What does each clock type do?

**Done when**: your HLC passes property tests under simulated clock skew.

**POS lens**: sale timestamps go on receipts and into tax reports. Keep "the time printed on the receipt" separate from "the order the system uses".

**Reading**
- Lamport, *Time, Clocks, and the Ordering of Events in a Distributed System* (1978).
- Kulkarni et al., *Logical Physical Clocks and Consistent Snapshots in Globally Distributed Databases* (2014), the HLC paper.

---

### Stage 4: The push/pull protocol

**Concepts**
- **Push**: the client sends its pending mutations. The server runs each one (validating it, maybe rejecting it), then appends the result to an ordered log.
- **Pull**: the client sends a cursor ("I have everything up to server version N") and gets back the changes since then.
- **Rebase**: after a pull, the client resets to server state and replays its still-pending mutations on top. This is the Replicache/Zero model.
- Server version (a log sequence number) vs per-row versions.
- Poke: a cheap "something changed, pull now" signal over WebSocket or SSE.

**Questions to answer**
1. Why does the client replay its mutations after a pull instead of merging state?
2. How does the client know a pending mutation was confirmed and can leave the outbox?
3. What is in the cursor, and what happens if the server loses it?

**Build**: `core/protocol.ts`, `server/log.ts`, `server/push.ts`, `server/pull.ts`, `client/sync-loop.ts`. Use an in-memory transport first, HTTP later.

**Break it**: two clients make changes while disconnected, then both sync. Do they converge? Write the convergence check as a test.

**Done when**: N clients making random mutations always end in identical state after syncing.

**POS lens**: the server is the referee for money and stock. Terminals propose changes and the server decides.

**Reading**
- Replicache docs, "How Replicache Works".
- Figma engineering blog, *How Figma's multiplayer technology works* (2019).

---

### Stage 5: Conflict resolution

**Concepts**
- Last-writer-wins (LWW), per record and per field.
- Commutative operations: increments and decrements merge naturally.
- CRDTs: G-counter, PN-counter, OR-set, LWW-register, sequence CRDTs. Know what they are, and when you don't need them.
- **Domain invariants**: some rules can't be merged away, like "stock can't go below zero" or "a payment can't be captured twice". The server mutator enforces them and decides what happens on violation: reject, accept with a flag, or compensate.

**Questions to answer**
1. Two offline terminals each sell the last unit. What *should* happen in the business, and how does your engine express that?
2. When is LWW fine? List three POS fields where it's fine and three where it's dangerous.
3. Why do server-authoritative engines rarely need full CRDTs?

**Build**: `core/merge.ts`, plus server-side mutators that enforce invariants and return typed rejections the UI can show.

**Break it**: run the oversell scenario. Make the result visible and explainable, not silent.

**Done when**: each POS entity has a written conflict policy (see `docs/POS-MAPPING.md`) and a test for it.

**POS lens**: this is where the business rules live. Spend the most time here.

**Reading**
- Shapiro et al., *A comprehensive study of Convergent and Commutative Replicated Data Types* (2011).
- Kleppmann, *Designing Data-Intensive Applications*, chapter 5 (Replication).

---

### Stage 6: Offline and failure handling

**Concepts**
- Exactly-once *effect* = at-least-once delivery + idempotency (dedupe by `clientId` + `mutationId`).
- Retry with exponential backoff and jitter.
- Partial failure: the server applied the push but the response never reached the client.
- Long offline periods: the outbox grows and the client falls far behind the log.
- Connection state in the UI ("offline, 14 sales pending").

**Questions to answer**
1. The response to a push is lost and the client retries. Walk through why nothing happens twice.
2. What should happen when a terminal comes back after 3 days offline?
3. What does the cashier need to see, and what should stay hidden?

**Build**: retries, backoff, and dedupe in `sync-loop.ts` and `server/push.ts`. Add a fault-injecting transport (drop, delay, duplicate, reorder).

**Break it**: run with 30% message loss and duplicate delivery. Prove nothing is applied twice.

**Done when**: the convergence test passes under the fault-injecting transport.

**POS lens**: a payment must never be applied twice. Idempotency is a correctness requirement here, not a nice-to-have.

---

## Part B: production concerns

### Stage 7: Partial sync and authorization

**Concepts**
- Clients sync a *subset* of the data: one store, one tenant, recent sales only. Engines call this shapes, partitions, buckets, or sync rules.
- Authorization on pull (what you may see) and on push (what you may change).
- When a row leaves your partition, it must be deleted locally.

**Questions to answer**
1. How does a terminal get only its own store's stock, but the whole product catalog?
2. A manager is demoted. How does their device lose access to data it already has?

**Build**: partition-aware `server/pull.ts`.

**Done when**: a terminal in store A never receives rows belonging to store B.

**POS lens**: multi-store tenants, and cashier vs manager permissions.

---

### Stage 8: Schema evolution and migrations

**Concepts**
- Old clients keep running while you deploy the new server.
- Version mutators instead of changing what an existing one means.
- Local database migrations on the client.
- Protocol versioning and a "client too old, please update" path.

**Questions to answer**
1. An old terminal pushes `addItem` v1 after the server only knows v2. What happens?
2. How do you add a required column without breaking offline clients?

**Build**: a lab that runs two client versions against one server.

**Done when**: you have a written migration policy (an ADR).

**POS lens**: you can't force every terminal in every shop to update at once.

---

### Stage 9: Scaling the server

**Concepts**
- What grows: connected clients, mutations per second, log size, fan-out.
- Fan-out: pokes over WebSocket/SSE, and pub/sub across server instances.
- Getting changes out of Postgres: polling vs logical replication (CDC).
- Log compaction and snapshots, so new clients bootstrap from a snapshot instead of replaying history.
- Tombstones and when to garbage-collect them.
- Sharding by tenant or store, since sync traffic rarely crosses tenants.

**Questions to answer**
1. Draw the architecture for 500 shops with 3 terminals each. Where is the bottleneck?
2. When is it safe to garbage-collect a tombstone?
3. What does a brand-new terminal download on first launch?

**Build**: `server/fanout.ts`, `server/compaction.ts`, and a load-test script in `labs/09-scale`.

**Done when**: you have measured numbers (clients, mutations/sec, p99 sync latency) and know which component breaks first.

**POS lens**: lunch-rush peaks, and end of day when every terminal syncs at once.

---

### Stage 10: Optimizations

**Concepts**
- Batching mutations per push; coalescing pokes.
- Delta sync vs full rows; compression.
- Incremental view maintenance for reactive queries, instead of re-running every query (compare with Stage 1).
- Indexing the local store for the queries the UI actually runs.
- Lazy and paged initial sync.

**Questions to answer**
1. Which optimization gave the biggest win in your measurements, and why?
2. Which one wasn't worth its complexity?

**Build**: measure first in `labs/10-optimizations`, then optimize only the top bottleneck.

**Done when**: every optimization has a before/after number in `docs/notes/10-optimizations.md`.

**POS lens**: cheap Android tablets, slow shop Wi-Fi, metered mobile data.

---

### Stage 11: Testing distributed behavior

**Concepts**
- Deterministic simulation: seeded randomness, a fake clock, and a fake network, all in one process.
- Property-based tests: "all clients converge", "no mutation applied twice", "server stock never goes negative".
- Replaying a failing seed to reproduce a bug exactly.

**Questions to answer**
1. Why do normal integration tests miss most sync bugs?
2. Which invariants define "correct" for your engine? List them.

**Build**: a simulator in `labs/11-simulation` that runs thousands of seeded scenarios.

**Done when**: the simulator finds at least one bug you didn't know about, and you fix it.

**Reading**
- Will Wilson, *Testing Distributed Systems w/ Deterministic Simulation* (Strange Loop 2014, on FoundationDB).
- The Jepsen analyses, for how real systems fail.

---

## Part C: apply it

### Stage 12: POS mapping

**Build**: `apps/pos-demo` runs a server and several simulated terminals through the scenarios in `docs/POS-MAPPING.md`.

**Done when**:
- Every POS entity has a conflict policy, a partition rule, and a test.
- You can write the ADR "Build our own sync engine vs adopt one (Zero, PowerSync, ElectricSQL, Replicache, ...)" backed by what you learned.
- You can present the design to the team.

---

## Existing engines to study along the way

Read their docs *after* you've built the matching stage yourself. They'll make much more sense then.

| Engine | Model | Study it for |
|---|---|---|
| Replicache / Zero (Rocicorp) | Server-authoritative, mutator replay | Stages 2, 4, 5 |
| Linear's sync engine | Server-authoritative, object graph | Stages 1, 4, 9 |
| ElectricSQL | Postgres to client "shapes" | Stages 7, 9 |
| PowerSync | Postgres and others to client SQLite, sync rules | Stages 1, 7 |
| Automerge, Yjs | Peer-to-peer CRDTs | Stage 5 (the other end of the spectrum) |
| Figma multiplayer | Server-authoritative, property-level LWW | Stages 4, 5 |
