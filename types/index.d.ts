export type Limit = { kind: string; percentUsed: number; resetsAt?: string }
export type Peer = { name: string; isBusy: boolean; startedAt: number; link?: string }

declare module 'claude-code' {
  interface PluginState {
    'usage-band': { limits: Limit[]; peers: Peer[] }
  }
}
