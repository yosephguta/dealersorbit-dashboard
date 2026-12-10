import { managerApi } from '../../api'
import VideosSentView from '../../components/VideosSentView'

// Manager Videos Sent page (page 3). Every share link from the team in the window,
// with a per-rep summary and a play modal (fresh presigned URL). Dealership-scoped
// server-side.
export default function VideosSent() {
  return (
    <VideosSentView
      fetcher={managerApi.shares}
      playFetcher={(id) => managerApi.playShare(id)}
    />
  )
}
