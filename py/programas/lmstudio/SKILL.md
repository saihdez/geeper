---
name: cli-anything-lmstudio
description: LM Studio for agents - list, load, unload and download local models, start the server, ask a model.
---

# cli-anything-lmstudio

Wraps LM Studio's own `lms` command. Always put `--json` first.

- `cli-anything-lmstudio --json status`: server on/off and loaded models.
- `cli-anything-lmstudio --json models [--llm]`: downloaded models; use the `model` key in other commands.
- `cli-anything-lmstudio --json loaded`: models in memory.
- `cli-anything-lmstudio --json load <model> [--context-length N] [--gpu off|max|0.5] [--ttl S]`
- `cli-anything-lmstudio --json load <model> --estimate-only`: memory needed, without loading.
- `cli-anything-lmstudio --json unload <identifier>` or `unload --all`.
- `cli-anything-lmstudio --json server start|stop`
- `cli-anything-lmstudio --json ask <model> "<question>" [--system "..."]`
- `cli-anything-lmstudio --json download <owner/model[@quant]>`

Only one model fits comfortably in the GPU at a time: unload the current one before loading another.
