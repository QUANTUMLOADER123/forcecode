import { describe, expect, it } from 'vitest'
import {
  buildTree,
  createVFS,
  deletePath,
  exists,
  formatSize,
  listFiles,
  listFilesText,
  normalizePath,
  parentPath,
  readFile,
  renamePath,
  vfsStats,
  writeFile,
  languageOf,
} from './fs'

describe('normalizePath', () => {
  it('adds leading slash and strips trailing', () => {
    expect(normalizePath('a/b')).toBe('/a/b')
    expect(normalizePath('/a/b/')).toBe('/a/b')
    expect(normalizePath('/')).toBe('/')
  })

  it('resolves . and ..', () => {
    expect(normalizePath('/a/./b/../c')).toBe('/a/c')
    expect(normalizePath('../etc/passwd')).toBe('/etc/passwd')
  })

  it('collapses duplicate slashes', () => {
    expect(normalizePath('//a//b')).toBe('/a/b')
  })
})

describe('virtual FS', () => {
  it('writes files and creates parent dirs', () => {
    let vfs = createVFS()
    vfs = writeFile(vfs, '/src/deep/app.js', 'console.log(1)')
    expect(exists(vfs, '/src')).toBe(true)
    expect(exists(vfs, '/src/deep')).toBe(true)
    expect(readFile(vfs, '/src/deep/app.js')).toBe('console.log(1)')
    expect(readFile(vfs, '/missing')).toBeNull()
  })

  it('overwrites existing files', () => {
    let vfs = createVFS()
    vfs = writeFile(vfs, '/a.txt', 'one')
    vfs = writeFile(vfs, '/a.txt', 'two')
    expect(readFile(vfs, '/a.txt')).toBe('two')
    expect(listFiles(vfs)).toEqual(['/a.txt'])
  })

  it('deletes files and directory subtrees', () => {
    let vfs = createVFS()
    vfs = writeFile(vfs, '/src/a.js', '1')
    vfs = writeFile(vfs, '/src/b/c.js', '2')
    vfs = writeFile(vfs, '/keep.js', '3')
    vfs = deletePath(vfs, '/src')
    expect(exists(vfs, '/src')).toBe(false)
    expect(exists(vfs, '/src/b/c.js')).toBe(false)
    expect(readFile(vfs, '/keep.js')).toBe('3')
  })

  it('renames files and directory subtrees', () => {
    let vfs = createVFS()
    vfs = writeFile(vfs, '/old/a.js', '1')
    vfs = writeFile(vfs, '/old/b/c.js', '2')
    vfs = renamePath(vfs, '/old', '/new')
    expect(readFile(vfs, '/new/a.js')).toBe('1')
    expect(readFile(vfs, '/new/b/c.js')).toBe('2')
    expect(exists(vfs, '/old')).toBe(false)
  })

  it('builds a sorted tree with dirs first', () => {
    let vfs = createVFS()
    vfs = writeFile(vfs, '/zebra.txt', 'z')
    vfs = writeFile(vfs, '/alpha/a.txt', 'a')
    vfs = writeFile(vfs, '/mid.txt', 'm')
    const tree = buildTree(vfs)
    expect(tree.map((n) => n.name)).toEqual(['alpha', 'mid.txt', 'zebra.txt'])
    expect(tree[0].children?.map((n) => n.name)).toEqual(['a.txt'])
  })

  it('reports stats and text listing', () => {
    let vfs = createVFS()
    vfs = writeFile(vfs, '/a.txt', 'hello')
    vfs = writeFile(vfs, '/dir/b.txt', 'hi!')
    const stats = vfsStats(vfs)
    expect(stats.files).toBe(2)
    expect(stats.dirs).toBeGreaterThanOrEqual(2) // root + /dir
    expect(stats.bytes).toBe(8)
    expect(listFilesText(vfs)).toBe('/a.txt\n/dir/b.txt')
  })

  it('never deletes the root', () => {
    let vfs = createVFS()
    vfs = writeFile(vfs, '/a', '1')
    vfs = deletePath(vfs, '/')
    expect(listFiles(vfs)).toEqual(['/a'])
  })

  it('parentPath works', () => {
    expect(parentPath('/a/b/c')).toBe('/a/b')
    expect(parentPath('/a')).toBe('/')
    expect(parentPath('/')).toBe('/')
  })

  it('formatSize', () => {
    expect(formatSize(512)).toBe('512 B')
    expect(formatSize(2048)).toBe('2.0 KB')
    expect(formatSize(3 * 1024 * 1024)).toBe('3.0 MB')
  })

  it('languageOf maps extensions', () => {
    expect(languageOf('/a/b.ts')).toBe('typescript')
    expect(languageOf('/a/b.html')).toBe('html')
    expect(languageOf('/a/b.unknown')).toBe('plaintext')
  })
})
