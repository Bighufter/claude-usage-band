# usage-band

![The band: usage meters for the current session and this week, with a button for each running session](assets/band.svg)

*Illustration with made-up session names and figures.*

A Claude Code mod that puts your usage limits in the band above the prompt, side by side: **Current session** (the five-hour window) on the left and **This week** (the seven-day window) on the right. Each shows its label, when it resets, a blue meter and the percentage used. The figures are live: they come from the rate-limit windows Claude Code reports, and update whenever a window moves a whole point. Before the first reading, and after a window has reset, a window shows a dash.

Under the meters, every Claude Code session running on this Mac gets its own button, side by side, with ● while it is working and ○ while it waits for you. Pressing a button opens that session in the Claude desktop app. A session that has waited for an hour leaves the band; a working one always shows. The buttons take at most two rows: when not all fit, the working and most recently used sessions stay, and `+N` counts the rest. The list comes from Claude Code's own session registry (`~/.claude/sessions/*.json`), an internal format that may change; the `.key` files beside it are never read.

The mod also hides the band rows of the `ponytail` and `session-band` plugins, which it replaces.

Usage limits are only reported on a Claude subscription; elsewhere both windows show a dash.

## Install

At the prompt of a terminal session:

```
/plugin install usage-band --marketplace Bighufter/claude-usage-band
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```bash
claude plugin install usage-band --marketplace Bighufter/claude-usage-band
```
