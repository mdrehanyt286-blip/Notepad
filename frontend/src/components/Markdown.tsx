import { useState } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Check, Copy } from 'lucide-react'

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(code)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }
  return (
    <div className="group relative my-3 overflow-hidden rounded-xl border border-white/10 bg-[#030612]">
      <div className="flex items-center justify-between border-b border-white/5 px-3 py-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{language || 'code'}</span>
        <button
          onClick={copy}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] text-slate-400 transition hover:bg-white/10 hover:text-white"
          aria-label="Copy code"
        >
          {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-xs leading-relaxed text-slate-200">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  )
}

const components: Components = {
  code(props) {
    const className = typeof props.className === 'string' ? props.className : ''
    const text = String(props.children ?? '').replace(/\n$/, '')
    const language = /language-([\w+-]+)/.exec(className)?.[1] ?? ''
    const isBlock = Boolean(language) || text.includes('\n') || className.includes('block')
    if (isBlock) return <CodeBlock language={language} code={text} />
    return (
      <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.85em] text-gold-light" {...props}>
        {text}
      </code>
    )
  },
  pre({ children }) {
    return <>{children}</>
  },
  a({ children, href }) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className="text-blue-300 underline decoration-blue-400/40 underline-offset-2 hover:text-blue-200">
        {children}
      </a>
    )
  },
  ul({ children }) {
    return <ul className="my-2 list-disc space-y-1 pl-5 text-slate-200">{children}</ul>
  },
  ol({ children }) {
    return <ol className="my-2 list-decimal space-y-1 pl-5 text-slate-200">{children}</ol>
  },
  h1({ children }) {
    return <h1 className="mb-2 mt-4 text-lg font-semibold text-white">{children}</h1>
  },
  h2({ children }) {
    return <h2 className="mb-2 mt-4 text-base font-semibold text-white">{children}</h2>
  },
  h3({ children }) {
    return <h3 className="mb-2 mt-3 text-sm font-semibold text-white">{children}</h3>
  },
  blockquote({ children }) {
    return <blockquote className="my-3 border-l-2 border-gold/60 bg-gold/5 px-3 py-1 text-slate-300">{children}</blockquote>
  },
  table({ children }) {
    return (
      <div className="my-3 overflow-x-auto rounded-lg border border-white/10">
        <table className="w-full text-left text-xs text-slate-200">{children}</table>
      </div>
    )
  },
  th({ children }) {
    return <th className="border-b border-white/10 bg-white/5 px-3 py-2 font-medium">{children}</th>
  },
  td({ children }) {
    return <td className="border-b border-white/5 px-3 py-2">{children}</td>
  },
}

export function Markdown({ content, className = '' }: { content: string; className?: string }) {
  return (
    <div className={`text-sm leading-relaxed text-slate-200 ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content || ''}
      </ReactMarkdown>
    </div>
  )
}
