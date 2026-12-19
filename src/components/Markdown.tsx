import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface Props {
  text: string
  className?: string
}

/** Sanitized markdown renderer (react-markdown never injects raw HTML). */
export function Markdown({ text, className = '' }: Props) {
  if (!text) return null
  return (
    <div className={`fc-md ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  )
}
