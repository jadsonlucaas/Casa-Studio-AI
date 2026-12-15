import { fireEvent, render, screen } from '@testing-library/react-native'
import { NumberField } from '@/components/ui/NumberField'

describe('NumberField', () => {
  it('converte da unidade exibida para metros e aceita vírgula', async () => {
    const onCommit = jest.fn()
    await render(<NumberField label="Largura" value={1.3} unit="cm" onCommit={onCommit} testID="w" />)
    const input = screen.getByTestId('w')
    expect(input.props.value).toBe('130')
    await fireEvent(input, 'focus')
    await fireEvent.changeText(input, '150,5')
    await fireEvent(input, 'endEditing')
    expect(onCommit).toHaveBeenCalledWith(1.505)
  })

  it('rejeita valores fora do intervalo com mensagem', async () => {
    const onCommit = jest.fn()
    await render(<NumberField label="Largura" value={1} unit="m" min={0.1} max={3} onCommit={onCommit} testID="w" />)
    const input = screen.getByTestId('w')
    await fireEvent.changeText(input, '5')
    await fireEvent(input, 'endEditing')
    expect(onCommit).not.toHaveBeenCalled()
    expect(screen.getByText(/Máximo: 3,00 m/)).toBeTruthy()
  })

  it('rejeita texto não numérico', async () => {
    const onCommit = jest.fn()
    await render(<NumberField label="Altura" value={2.6} onCommit={onCommit} testID="h" />)
    await fireEvent.changeText(screen.getByTestId('h'), 'abc')
    await fireEvent(screen.getByTestId('h'), 'endEditing')
    expect(onCommit).not.toHaveBeenCalled()
    expect(screen.getByText('Digite um número válido.')).toBeTruthy()
  })
})
