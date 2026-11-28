# Fuzjay

**Continue your AI-agent work on any machine.**

[简体中文](./README.zh-CN.md)

Every project gets one shared *project brain*; each AI agent on each of your devices is one of its bodies. New laptop, business trip, selling your only machine, or a borrowed computer for an afternoon — open the project, say "continue", and pick up exactly where you left off.

> In ancient China, a tally was split in two and each party kept one half. When the halves met and matched perfectly, trust was established. Fuzjay gives each of your machines one half; together they make your work whole.

## Status
Early development. Not ready for use yet.

## Development
```bash
corepack enable pnpm
pnpm install
pnpm check   # types → lint → layering → structure → tests
```

## Repository layout
```
packages/   libraries
  std · protocol · crypto · contracts · core · adapter-kit · engine · api
  agents/*  storage/*  transport/*  platform/*
apps/       programs
  daemon · cli · mcp · hook-shim · desktop
scripts/    repository checks
```

## License
Apache License 2.0. See [LICENSE](LICENSE).
