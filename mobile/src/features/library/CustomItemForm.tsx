import { useState } from 'react'
import { View } from 'react-native'
import { Plus } from 'lucide-react-native'
import { CATALOG } from '@shared/domain/catalog'
import type { Unit } from '@shared/domain/schema'
import { Button, FieldRow, NumberField, Section, TextField } from '@/components/ui'
import { space } from '@/theme'
import { addCatalogItem } from './addItem'

/** Móvel personalizado (mesmo recurso do painel da web): nome e medidas livres, origem “criado pelo usuário”. */
export function CustomItemForm({ unit, roomId, onAdded }: { unit: Unit; roomId: string | null; onAdded: () => void }) {
  const [custom, setCustom] = useState({ name: 'Móvel personalizado', w: 1, d: 0.5, h: 0.8 })
  const entry = CATALOG.find((c) => c.id === 'movel_personalizado')
  if (!entry) return null
  const create = () => {
    const item = addCatalogItem(
      entry,
      { name: custom.name.trim() || 'Móvel personalizado', width: custom.w, depth: custom.d, height: custom.h, source: 'criado_usuario' },
      roomId,
    )
    if (item) onAdded()
  }
  return (
    <Section title="Móvel personalizado" style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
      <View style={{ gap: space.md }}>
        <TextField label="Nome" value={custom.name} onChangeText={(name) => setCustom({ ...custom, name })} testID="custom-name" />
        <FieldRow>
          <NumberField
            label="Largura"
            value={custom.w}
            unit={unit}
            min={0.01}
            max={20}
            onCommit={(w) => setCustom({ ...custom, w })}
            testID="custom-width"
          />
          <NumberField
            label="Profund."
            value={custom.d}
            unit={unit}
            min={0.01}
            max={20}
            onCommit={(d) => setCustom({ ...custom, d })}
            testID="custom-depth"
          />
          <NumberField
            label="Altura"
            value={custom.h}
            unit={unit}
            min={0.01}
            max={10}
            onCommit={(h) => setCustom({ ...custom, h })}
            testID="custom-height"
          />
        </FieldRow>
        <Button label="Criar móvel personalizado" icon={Plus} onPress={create} testID="add-custom" />
      </View>
    </Section>
  )
}
