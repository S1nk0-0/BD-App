import Editor from '@monaco-editor/react'

interface Props {
  value: string
  onChange: (v: string) => void
}

export default function QueryEditor({ value, onChange }: Props) {
  return (
    <div className="editor">
      <Editor
        height="340px"
        defaultLanguage="sql"
        theme="vs-dark"
        value={value}
        onChange={(v) => onChange(v ?? '')}
        options={{
          minimap: { enabled: false },
          fontSize: 14,
          lineNumbers: 'on',
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 2,
          wordWrap: 'on'
        }}
      />
    </div>
  )
}
