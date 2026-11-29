# Labs

Throwaway experiments, one folder per roadmap stage, e.g. `labs/03-clocks/`.

Rules:
- A lab answers one question from the roadmap. Write the question at the top of its README.
- Labs can be messy. When an idea proves out, move the clean version into `packages/`.
- Keep a short "what I learned" note at the end of each lab README, then link it from `docs/notes/`.

Suggested folders (create them as you reach each stage):

| Folder | Question |
|---|---|
| `00-why-local-first` | What breaks in a normal REST POS when the network drops? |
| `01-local-store` | How fast are reads from local SQLite vs a network round-trip? |
| `02-outbox` | Can I lose a mutation if the process dies mid-write? |
| `03-clocks` | Why do wall clocks give the wrong order across two terminals? |
| `04-push-pull` | What is the smallest protocol that converges two clients? |
| `05-conflicts` | What happens to stock when two offline terminals sell the last item? |
| `06-offline` | Does a retried push ever apply twice? |
| `07-partial-sync` | How do I sync only one store's data to its terminals? |
| `08-migrations` | What happens when an old client pushes to a new schema? |
| `09-scale` | Where does the server fall over with 1,000 terminals? |
| `10-optimizations` | How much do batching and deltas actually save? |
| `11-simulation` | Can a seeded random test find a convergence bug? |
