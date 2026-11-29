# sync-engine-poc

A learning project: build a local-first sync engine from first principles, break it on purpose, and understand it well enough to design the one for our multi-terminal POS.

This is **not** a library to ship. It's a place to learn the concepts (local stores, outboxes, logical clocks, push/pull, conflict resolution, partial sync, scaling, and testing), with every idea tested against real POS scenarios.

## Status

Scaffold only. No engine code yet. Every source file is a stub that says which roadmap stage fills it in.

## Start here

1. [docs/ROADMAP.md](docs/ROADMAP.md): the 13-stage learning path. Each stage has concepts, questions, a build, a "break it" exercise, and a done check.
2. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the target design and what each folder is for.
3. [docs/POS-MAPPING.md](docs/POS-MAPPING.md): how each POS entity should sync, plus the failure scenarios to test.
4. [docs/GLOSSARY.md](docs/GLOSSARY.md): terms in plain words.

## Layout

```
packages/core     pure logic: ids, clocks, operations, protocol, merge rules
packages/client   terminal runtime: local store, mutators, outbox, sync loop
packages/server   referee: change log, push/pull handlers, fan-out, compaction
apps/pos-demo     simulated shop: one server, several terminals, scripted scenarios
labs/             throwaway experiments, one per stage
docs/             roadmap, architecture, POS mapping, ADRs, stage notes
```

## Tech

TypeScript (strict), pnpm workspaces, Vitest. Node 22+.

```sh
pnpm install
pnpm test
pnpm typecheck
```

## Working rules

- Learn in `labs/`, promote to `packages/` only once you understand it.
- Answer each stage's questions in `docs/notes/` before moving on.
- Any real design choice gets an ADR in `docs/decisions/`.
- Every claim about correctness gets a test. Every claim about performance gets a number.
