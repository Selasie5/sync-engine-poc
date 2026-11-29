# Glossary

Plain-word definitions. Add terms as you meet them.

| Term | Meaning |
|---|---|
| **Local-first** | The app's primary copy of data lives on the device. The network is used to share it, not to access it. |
| **Sync engine** | The machinery that keeps local copies and the server copy converging: local store, outbox, push/pull, conflict resolution. |
| **Optimistic update** | Showing a change in the UI before the server has confirmed it. |
| **Mutation / mutator** | A named, intent-carrying change (`sellItem(sku, qty)`). The mutator is the function that applies it. |
| **Outbox** | Durable queue of mutations not yet confirmed by the server. |
| **Push** | Client sends pending mutations to the server. |
| **Pull** | Client asks the server for changes since its cursor. |
| **Cursor / server version** | A position in the server's ordered change log. "I've seen everything up to here." |
| **Rebase** | After pulling, reset to server state and replay pending local mutations on top. |
| **Poke** | A tiny "something changed" message telling a client to pull. |
| **Convergence** | All replicas end up in the same state once they've seen the same changes. |
| **Idempotent** | Applying the same thing twice has the same effect as applying it once. |
| **LWW (last-writer-wins)** | Conflict rule: the write with the latest timestamp wins. Simple, and silently drops the other write. |
| **CRDT** | A data type whose concurrent updates always merge to the same result, without a central referee. |
| **Lamport clock** | A counter that gives events an order consistent with cause and effect. No real time. |
| **Vector clock** | One counter per node. Can tell whether two events were concurrent. |
| **HLC (hybrid logical clock)** | Wall-clock time plus a logical counter. Close to real time and still causally ordered. |
| **Tombstone** | A marker that a record was deleted, kept so the deletion can sync. |
| **Compaction** | Shrinking the change log by replacing old history with a snapshot. |
| **Partial sync / partition / shape** | Syncing only the subset of data a client is allowed and needs to see. |
| **Invariant** | A rule that must always hold, like "stock is never negative on the server". |
| **CDC (change data capture)** | Streaming a database's changes out as events, e.g. Postgres logical replication. |
| **Deterministic simulation** | Running the whole distributed system in one process with seeded randomness, so any failure can be replayed exactly. |
