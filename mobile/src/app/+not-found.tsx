import { router, Stack } from 'expo-router'
import { Compass } from 'lucide-react-native'
import { Button, EmptyState } from '@/components/ui'

export default function NotFound() {
  return (
    <>
      <Stack.Screen options={{ title: 'Página não encontrada' }} />
      <EmptyState
        icon={Compass}
        title="Este endereço não existe"
        message="O link pode estar desatualizado ou o elemento foi removido."
        action={<Button label="Voltar para a planta" onPress={() => router.replace('/')} />}
      />
    </>
  )
}
