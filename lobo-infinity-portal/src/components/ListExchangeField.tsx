export default function ListExchangeField({ defaultValue = '', onChange, required = false }: { required?: boolean; defaultValue?: string; onChange?: (value: string) => void }) {
  return (
    <label className="army-list-form-wide">
      <span>LLH Game Code ({required ? 'required' : 'optional'})</span>
      <input required={required} name="listExchangeCode" defaultValue={defaultValue} onChange={event => onChange?.(event.target.value)} maxLength={20} pattern="[Ll][Ll][Hh]-[A-Fa-f0-9]{16}" placeholder="LLH-0123456789ABCDEF" autoComplete="off" spellCheck={false} />
      <small>{required ? 'Season 2 requires the code from your locked lists. Use /list game status in Discord to find it. Leave both Army Code fields blank.' : 'If you saved both lists with /list game create and /list game join, enter that game’s code. The portal uses your locked lists for the report; you can leave both army-code fields blank. LLH exchanges the lists after the accepted report.'}</small>
    </label>
  )
}
