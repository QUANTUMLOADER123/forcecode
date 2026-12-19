// Self-hosted Monaco: workers bundled by Vite (no CDN dependency).

import * as monaco from 'monaco-editor'
import { loader } from '@monaco-editor/react'
import editorWorker from 'monaco-editor/editor/editor.worker?worker'
import jsonWorker from 'monaco-editor/language/json/json.worker?worker'
import cssWorker from 'monaco-editor/language/css/css.worker?worker'
import htmlWorker from 'monaco-editor/language/html/html.worker?worker'
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker'

const globalRef = globalThis as typeof globalThis & { MonacoEnvironment?: monaco.Environment }

globalRef.MonacoEnvironment = {
  getWorker(_moduleId: string, label: string): Worker {
    switch (label) {
      case 'json':
        return new jsonWorker()
      case 'css':
      case 'scss':
      case 'less':
        return new cssWorker()
      case 'html':
      case 'handlebars':
      case 'razor':
        return new htmlWorker()
      case 'typescript':
      case 'javascript':
        return new tsWorker()
      default:
        return new editorWorker()
    }
  },
}

monaco.editor.defineTheme('fc-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '4b5f7d', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'c792ea' },
    { token: 'string', foreground: 'a5e075' },
    { token: 'number', foreground: 'f78c6c' },
    { token: 'type', foreground: '82aaff' },
    { token: 'identifier', foreground: 'e6edf7' },
    { token: 'delimiter', foreground: '89a4c4' },
  ],
  colors: {
    'editor.background': '#0a0e15',
    'editor.foreground': '#e6edf7',
    'editor.lineHighlightBackground': '#101722',
    'editor.lineHighlightBorder': '#00000000',
    'editorLineNumber.foreground': '#33415c',
    'editorLineNumber.activeForeground': '#7dd3fc',
    'editorCursor.foreground': '#22d3ee',
    'editor.selectionBackground': '#155e7566',
    'editor.inactiveSelectionBackground': '#155e7533',
    'editorIndentGuide.background1': '#161d2b',
    'editorIndentGuide.activeBackground1': '#26324a',
    'editorBracketMatch.background': '#22d3ee22',
    'editorBracketMatch.border': '#22d3ee77',
    'editorWidget.background': '#0e141d',
    'editorWidget.border': '#1a2231',
    'input.background': '#0b0f16',
    'input.border': '#1a2231',
    'list.hoverBackground': '#131a26',
    'editorSuggestWidget.background': '#0e141d',
    'editorSuggestWidget.border': '#1a2231',
    'editorOverviewRuler.border': '#00000000',
    'scrollbarSlider.background': '#26324a66',
    'scrollbarSlider.hoverBackground': '#26324aaa',
    'scrollbarSlider.activeBackground': '#26324add',
  },
})

loader.config({ monaco })

export { monaco }
