import { useMemo } from 'react'
import { managerApi } from '../../api'
import InventoryManager from '../../components/InventoryManager'

// Manager Inventory page — dealership-scoped server-side (no dealership_id is ever
// sent). Window-sticker config is admin-only, so it isn't shown here.
export default function Inventory() {
  const fetcher = useMemo(() => ({
    summary: () => managerApi.invSummary(),
    imports: () => managerApi.invImports(),
    confirmSold: (id, mark) => managerApi.invConfirmSold(id, mark),
    priceLabels: () => managerApi.invPriceLabels(),
    savePriceLabels: (labels) => managerApi.invSavePriceLabels(labels),
    csvPreview: (file) => managerApi.invCsvPreview(file),
    csvSaveMapping: (m) => managerApi.invCsvSaveMapping(m),
    csvImport: (file, m) => managerApi.invCsvImport(file, m),
  }), [])

  return <InventoryManager fetcher={fetcher} isAdmin={false} />
}
