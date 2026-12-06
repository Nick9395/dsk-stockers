import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import { api, type StorageLocation } from "../../lib/api"
import { usePageHeader } from "../shell/pageHeader"
import { MasterActions } from "./MasterActions"
import { MasterFrame } from "./MasterFrame"

type LocationList = {
  storage_locations: StorageLocation[]
  active_count: number
}

export function LocationsPage() {
  return (
    <MasterFrame>
      {() => <LocationListView />}
    </MasterFrame>
  )
}

function LocationListView() {
  const locations = useQuery({
    queryKey: ["storage-locations"],
    queryFn: () => api<LocationList>("/storage_locations"),
    retry: false,
  })
  const count = locations.data ? `${locations.data.active_count} 件` : null
  usePageHeader("保管場所", count)

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        {locations.isPending ? (
          <p className="auth-page__lead">読み込み中</p>
        ) : locations.isError || !locations.data ? (
          <p className="auth-page__lead">保管場所を読み込めませんでした。</p>
        ) : (
          <>
            {locations.data.storage_locations.length === 0 ? (
              <p className="auth-page__lead">保管場所はまだありません。</p>
            ) : (
              <>
                <ul className="account-list master-cards">
                  {locations.data.storage_locations.map((location) => (
                    <li key={location.id}>
                      <Link to={`/storage-locations/${location.id}`}>
                        <strong>{location.name}</strong>
                      </Link>
                    </li>
                  ))}
                </ul>
                <table className="master-table">
                  <thead>
                    <tr>
                      <th>名称</th>
                    </tr>
                  </thead>
                  <tbody>
                    {locations.data.storage_locations.map((location) => (
                      <tr key={location.id}>
                        <td>
                          <Link to={`/storage-locations/${location.id}`}>{location.name}</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
        <MasterActions createTo="/storage-locations/new" createLabel="保管場所を登録" backTo="/masters" backLabel="もどる" />
      </div>
    </div>
  )
}
