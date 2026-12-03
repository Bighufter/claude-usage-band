# usage-band

A Claude Code mod that puts your usage limits in the band above the prompt, side by side: **Current session** (the five-hour window) on the left and **This week** (the seven-day window) on the right. Each shows its label, when it resets, a blue meter and the percentage used. The figures are live: they come from the rate-limit windows Claude Code reports, and update whenever a window moves a whole point. Before the first reading, and after a window has reset, a window shows a dash.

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

The repository is private: you need access to it on GitHub, and GitHub set up on your computer.
