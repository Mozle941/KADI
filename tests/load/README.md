# Socket load harness

The harness starts one in-process Street server and connects 700 real Socket.IO websocket clients, grouped into 100 seven-player rooms. It starts the first game in every room and automatically rematches after each `game:over` until the run ends. It uses real wall-clock time and the server's normal turn timers.

Run from the repository root with Node 20+:

```sh
node --import tsx tests/load/run.ts
```

The fixed default duration is five minutes. `LOAD_DURATION_MS` is the only runtime-duration override and is intended for local smoke checks, for example:

```sh
LOAD_DURATION_MS=15000 node --import tsx tests/load/run.ts
```

The run emits JSON metrics and exits nonzero for any threshold failure. Because repository/package changes are prohibited for this task, the existing root `package.json` is unchanged; adding an `npm run load` alias would require changing it.
