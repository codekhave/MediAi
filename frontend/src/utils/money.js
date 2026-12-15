// Vigil prices are in Nigerian naira. Formatting only; nothing here charges anyone.
export const naira = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return '₦—'
  return '₦' + n.toLocaleString('en-NG', { maximumFractionDigits: 0 })
}
