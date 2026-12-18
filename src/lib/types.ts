// Shared types for Forcecode

export type Role = 'user' | 'assistant' | 'system'

export interface TextSegment {
  kind: 'text'
  text: string
}

export interface ToolSegment {
  kind: 'tool'
  id: string
  name: string
  args: Record<string, unknown>
  status: 'running' | 'ok' | 'error'
  result?: string
  durationMs?: number
}

export type ChatSegment = TextSegment | ToolSegment

export interface ChatMessage {
  id: string
  role: Role
  segments: ChatSegment[]
  ts: number
  /** provider that produced this message (for assistant messages) */
  providerLabel?: string
  /** set when this message is a recoverable error */
  error?: boolean
}

export interface VFile {
  type: 'file'
  content: string
  mtime: number
}

export interface VDir {
  type: 'dir'
  mtime: number
}

export type FSNode = VFile | VDir
/** Flat virtual filesystem: absolute path -> node. Root is '/'. */
export type VFS = Record<string, FSNode>

export interface TreeNode {
  name: string
  path: string
  type: 'file' | 'dir'
  children?: TreeNode[]
}

export type ProviderId = 'pollinations' | 'hackclub' | 'airforce' | 'demo'

export interface ProviderStatus {
  state: 'unknown' | 'checking' | 'ok' | 'fail'
  detail?: string
  label?: string
}

export interface ModelOption {
  id: string
  label: string
  description?: string
  fast?: boolean
}

export interface Settings {
  model: string
  temperature: number
  enabledProviders: Record<string, boolean>
  /** Optional Pollinations access token (never required) */
  pollinationsToken: string
  /** Fall back to a scripted offline demo when all providers fail */
  autoDemo: boolean
}

export interface TerminalLine {
  id: string
  level: 'info' | 'ok' | 'warn' | 'error' | 'agent'
  text: string
  ts: number
}

export interface GalleryImage {
  path: string
  url: string
  ts: number
}

export interface Toast {
  id: string
  text: string
  level: 'info' | 'ok' | 'error'
}

export const DEFAULT_SETTINGS: Settings = {
  model: 'gpt-oss-20b',
  temperature: 0.55,
  enabledProviders: { pollinations: true, hackclub: true, airforce: true },
  pollinationsToken: '',
  autoDemo: true,
}
