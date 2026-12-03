# CLI and agents

Covers the nullnotes CLI, the named-pipe server it talks to, the terminal browser, the agent skills plugin, the embedded editor and the Null IDE extension.

- [The nullnotes CLI](nullnotes-cli.md): the JSON command surface, workspace resolution and exit codes.
- [Pipe server and app lifecycle](pipe-server.md): the named pipe, the command allowlist, headless launch and idle quit.
- [Terminal browser](cli-tui.md): `nullnotes tui`, its views, keys and the rules for writes from a terminal.
- [Agent skills plugin](agent-skills.md): the four `null-notes` skills and the drift test that keeps them true.
- [Embedded editor](embed.md): `mountEditor`, the host contract and the stand-ins the embed build uses.
- [Null IDE extension and its check](ide-extension.md): `npm run check:extension`, and the commands the IDE does not handle.
- [Agent canvas](agent-canvas.md): `.canvas` files an agent fills in one labelled pass at a time.
