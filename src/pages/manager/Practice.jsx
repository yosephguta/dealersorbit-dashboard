import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { managerApi } from '../../api'
import PracticeOverview from '../../components/PracticeOverview'
import { errText } from '../../components/ui'

// Manager Practice page (page 2 + the most-viewed cars section). Dealership-scoped
// server-side. The add-on button starts a Stripe Checkout that returns here with
// ?practice_added=1; "Manage" opens the Stripe Customer Portal.
export default function Practice() {
  const [params] = useSearchParams()
  const added = params.get('practice_added') === '1'

  const onAddPractice = useCallback(() => managerApi.practiceCheckout(), [])
  const onManage = useCallback(async () => {
    try {
      const { url } = await managerApi.billingPortal()
      if (url) window.location.href = url
    } catch (e) {
      alert(errText(e) || 'Could not open billing.')
    }
  }, [])

  return (
    <PracticeOverview
      fetcher={managerApi.practice}
      topCarsFetcher={managerApi.topCars}
      repLink={(id) => `/manager/team/${id}`}
      onAddPractice={onAddPractice}
      onManage={onManage}
      addedFlag={added}
    />
  )
}
