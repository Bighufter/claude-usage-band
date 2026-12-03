export type Limit = { kind: string; percentUsed: number; resetsAt?: string }
// activeAt: when the session last changed between working and waiting (ms).
export type Peer = { name: string; isBusy: boolean; startedAt: number; activeAt: number; link?: string }

declare module 'claude-code' {
  interface PluginState {
    'usage-band': { limits: Limit[]; peers: Peer[] }
  }
}
