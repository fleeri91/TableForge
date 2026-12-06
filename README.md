# TableForge (Travtavlan)

A planning board for Swedish harness-racing pools (V75, V86, GS75, V64, V5,
V4). Mark the horses you like in each race and get a ranked list per race.
Everything runs in the browser: tables are saved in localStorage and shared
as links.

## Development

Requires [Bun](https://bun.sh).

```sh
bun install
bun run dev    # http://localhost:5173
bun run test
bun run build
```

Share links that have already been sent must keep working. If the tests in
`src/lib/share.test.ts` fail, your change breaks them.
