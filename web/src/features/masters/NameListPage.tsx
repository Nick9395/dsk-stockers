import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import { api, type NamedRecord } from "../../lib/api"
import { usePageHeader } from "../shell/pageHeader"
import { MasterActions } from "./MasterActions"
import { MasterFrame } from "./MasterFrame"
import type { NameMaster } from "./nameMasters"

export function NameListPage({ master }: { master: NameMaster }) {
  return (
    <MasterFrame>
      {() => <NameList master={master} />}
    </MasterFrame>
  )
}

function NameList({ master }: { master: NameMaster }) {
  const records = useQuery({
    queryKey: [master.collection],
    queryFn: () => api<Record<NameMaster["collection"], NamedRecord[]> & { active_count: number }>(master.apiPath),
    retry: false,
  })
  const count = records.data ? `${records.data.active_count} 件` : null
  usePageHeader(master.title, count)

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        {records.isPending ? (
          <p className="auth-page__lead">読み込み中</p>
        ) : records.isError || !records.data ? (
          <p className="auth-page__lead">{master.loadError}</p>
        ) : (
          <>
            {records.data[master.collection].length === 0 ? (
              <p className="auth-page__lead">{master.empty}</p>
            ) : (
              <>
                <ul className="account-list master-cards">
                  {records.data[master.collection].map((record) => (
                    <li key={record.id}>
                      <Link to={`${master.path}/${record.id}`}>
                        <strong>{record.name}</strong>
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
                    {records.data[master.collection].map((record) => (
                      <tr key={record.id}>
                        <td>
                          <Link to={`${master.path}/${record.id}`}>{record.name}</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
        <MasterActions createTo={`${master.path}/new`} createLabel={`${master.title}を登録`} backTo="/masters" backLabel="もどる" />
      </div>
    </div>
  )
}
