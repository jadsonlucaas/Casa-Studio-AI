import { useState } from 'react'
import { TextField } from './TextField'

/** Campo de texto que só grava ao terminar a edição (evita um passo de histórico por letra). */
export function CommitTextField({
  label,
  value,
  onCommit,
  disabled,
  multiline,
  testID,
}: {
  label: string
  value: string
  onCommit: (v: string) => void
  disabled?: boolean
  multiline?: boolean
  testID?: string
}) {
  const [text, setText] = useState(value)
  const [prev, setPrev] = useState(value)
  // Valor alterado por fora (desfazer, outro painel): sincroniza o texto exibido.
  if (value !== prev) {
    setPrev(value)
    setText(value)
  }
  const commit = () => {
    if (text !== value) onCommit(text)
  }
  return (
    <TextField
      testID={testID}
      label={label}
      value={text}
      onChangeText={setText}
      onEndEditing={commit}
      onSubmitEditing={multiline ? undefined : commit}
      editable={!disabled}
      multiline={multiline}
      returnKeyType={multiline ? 'default' : 'done'}
      style={multiline ? { minHeight: 72, textAlignVertical: 'top' } : undefined}
    />
  )
}
