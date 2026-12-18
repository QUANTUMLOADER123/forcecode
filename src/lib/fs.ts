// Virtual filesystem — flat map of absolute paths, immutable-style helpers.

import type { FSNode, TreeNode, VFS } from './types'

export function normalizePath(input: string): string {
  let p = (input || '').trim().replace(/\\/g, '/')
  if (!p) return '/'
  if (!p.startsWith('/')) p = '/' + p
  const parts: string[] = []
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue
    if (seg === '..') {
      parts.pop()
      continue
    }
    parts.push(seg)
  }
  return '/' + parts.join('/')
}

export function parentPath(path: string): string {
  const p = normalizePath(path)
  const idx = p.lastIndexOf('/')
  if (idx <= 0) return '/'
  return p.slice(0, idx) || '/'
}

export function baseName(path: string): string {
  const p = normalizePath(path)
  if (p === '/') return '/'
  return p.slice(p.lastIndexOf('/') + 1)
}

export function extName(path: string): string {
  const base = baseName(path)
  const idx = base.lastIndexOf('.')
  return idx > 0 ? base.slice(idx + 1).toLowerCase() : ''
}

export function createVFS(): VFS {
  return { '/': { type: 'dir', mtime: Date.now() } }
}

export function exists(vfs: VFS, path: string): boolean {
  return normalizePath(path) in vfs
}

export function isDir(vfs: VFS, path: string): boolean {
  return vfs[normalizePath(path)]?.type === 'dir'
}

export function readFile(vfs: VFS, path: string): string | null {
  const node = vfs[normalizePath(path)]
  return node && node.type === 'file' ? node.content : null
}

function ensureDirs(vfs: VFS, path: string): void {
  const p = normalizePath(path)
  const parts = p.split('/').filter(Boolean)
  let cur = ''
  for (let i = 0; i < parts.length - 1; i++) {
    cur += '/' + parts[i]
    const node = vfs[cur]
    if (!node) vfs[cur] = { type: 'dir', mtime: Date.now() }
    else if (node.type === 'file') vfs[cur] = { type: 'dir', mtime: Date.now() }
  }
}

export function writeFile(vfs: VFS, path: string, content: string): VFS {
  const p = normalizePath(path)
  if (p === '/') return vfs
  const next: VFS = { ...vfs }
  ensureDirs(next, p)
  const prev = next[p]
  next[p] = { type: 'file', content, mtime: Date.now() }
  void prev
  return next
}

export function deletePath(vfs: VFS, path: string): VFS {
  const p = normalizePath(path)
  if (p === '/') return vfs
  const next: VFS = {}
  const prefix = p + '/'
  for (const [key, node] of Object.entries(vfs)) {
    if (key === p || key.startsWith(prefix)) continue
    next[key] = node
  }
  return next
}

export function renamePath(vfs: VFS, from: string, to: string): VFS {
  const src = normalizePath(from)
  const dst = normalizePath(to)
  if (src === dst || src === '/' || !vfs[src]) return vfs
  const next: VFS = {}
  const prefix = src + '/'
  for (const [key, node] of Object.entries(vfs)) {
    if (key === src) {
      ensureDirs(next, dst)
      next[dst] = node
    } else if (key.startsWith(prefix)) {
      const rest = key.slice(prefix.length)
      const newKey = dst + '/' + rest
      ensureDirs(next, newKey)
      next[newKey] = node
    } else {
      next[key] = node
    }
  }
  return next
}

/** Build a sorted tree from the flat map. */
export function buildTree(vfs: VFS): TreeNode[] {
  const root: TreeNode = { name: '/', path: '/', type: 'dir', children: [] }
  const dirIndex: Record<string, TreeNode> = { '/': root }

  const paths = Object.keys(vfs)
    .filter((p) => p !== '/')
    .sort((a, b) => a.localeCompare(b))

  for (const path of paths) {
    const node = vfs[path]
    const parentDir = parentPath(path)
    const parent = dirIndex[parentDir] || root
    if (!parent.children) parent.children = []
    if (node.type === 'dir') {
      const dirNode: TreeNode = { name: baseName(path), path, type: 'dir', children: [] }
      parent.children.push(dirNode)
      dirIndex[path] = dirNode
    } else {
      parent.children.push({ name: baseName(path), path, type: 'file' })
    }
  }

  const sortRec = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    nodes.forEach((n) => n.children && sortRec(n.children))
  }
  sortRec(root.children || [])
  return root.children || []
}

export function listFiles(vfs: VFS): string[] {
  return Object.keys(vfs)
    .filter((p) => vfs[p].type === 'file')
    .sort((a, b) => a.localeCompare(b))
}

export function vfsStats(vfs: VFS): { files: number; dirs: number; bytes: number } {
  let files = 0
  let dirs = 0
  let bytes = 0
  for (const node of Object.values(vfs)) {
    if (node.type === 'file') {
      files++
      bytes += node.content.length
    } else dirs++
  }
  return { files, dirs, bytes }
}

/** Plain-text listing used by the agent's list_files tool. */
export function listFilesText(vfs: VFS): string {
  const files = listFiles(vfs)
  if (files.length === 0) return '(workspace is empty)'
  return files.join('\n')
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function languageOf(path: string): string {
  switch (extName(path)) {
    case 'js':
    case 'mjs':
      return 'javascript'
    case 'jsx':
      return 'javascript'
    case 'ts':
      return 'typescript'
    case 'tsx':
      return 'typescript'
    case 'json':
      return 'json'
    case 'html':
    case 'htm':
      return 'html'
    case 'css':
      return 'css'
    case 'scss':
      return 'scss'
    case 'md':
      return 'markdown'
    case 'py':
      return 'python'
    case 'sh':
      return 'shell'
    case 'svg':
      return 'xml'
    case 'xml':
      return 'xml'
    case 'yml':
    case 'yaml':
      return 'yaml'
    default:
      return 'plaintext'
  }
}

export function nodeKind(node: FSNode | undefined): 'file' | 'dir' | 'missing' {
  if (!node) return 'missing'
  return node.type
}
