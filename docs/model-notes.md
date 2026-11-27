# Model notes — DM endpoint (checked 27 Nov 2026)

`GET /api/v1/models/deepseek/deepseek-v4.1-flash-1017/endpoints`

| Field | Value |
| --- | --- |
| Model id | `deepseek/deepseek-v4.1-flash-1017` |
| Provider tag | `wafer/us` (Wafer, quantization mxfp4) |
| Price | $0.036 / M input, $0.50 / M output, cache read $0.01 / M |
| Context | 1,048,576 |
| Supported parameters | `response_format`, `structured_outputs`, `reasoning`, `reasoning_effort`, `temperature`, `tools`, `tool_choice`, `seed`, … |
| Implicit caching | yes |
| Latency (last 30 min) | p50 421 ms, p90 1.5 s |
| Other endpoints | Sail Research (two tags) — down at the time of checking |

**Consequences for the build**

- JSON Schema structured outputs work on Wafer, so the primary route is `response_format: json_schema, strict: true` with `require_parameters: true`. The forced-tool-call route was not needed.
- Reasoning is disabled for DM beats (`reasoning: { enabled: false }`): it adds latency and the eval passes without it.
- The system prompt and the `[CANON]` prefix stay byte-stable between calls so the provider's implicit cache can hit.
- Measured real cost: ~$0.0003 per beat (≈2.9k input / ≈0.55k output tokens), so a 150-beat evening costs about $0.05.
