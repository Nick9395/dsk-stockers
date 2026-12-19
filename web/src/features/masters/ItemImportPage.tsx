import { useState, type ChangeEvent, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { apiBlob, apiForm } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { reportActionError, useFlash } from "../shell/flash"
import { HintTip } from "../shell/HintTip"
import { usePageHeader } from "../shell/pageHeader"
import { masterButtonClass } from "./MasterActions"
import { MasterFrame } from "./MasterFrame"

const importButtonClass = `${masterButtonClass} disabled:cursor-wait disabled:opacity-60`
// ファイル選択・取り込む・もどるは、他の画面の操作ボタンと同じ160px幅に揃える。
const importActionClass = `${importButtonClass} min-w-40`
const templateHint = "ExcelまたはCSVを使って、物品をまとめて登録します。様式をダウンロードしてデータを貼り付けてください。"
const importHint = "ファイル選択を押してデータをコピペした様式を選び、取り込みボタンを押してください"

export function ItemImportPage() {
  return (
    <MasterFrame>
      {() => <ItemImport />}
    </MasterFrame>
  )
}

function ItemImport() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { show } = useFlash()
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  usePageHeader("インポート")

  async function download(kind: "xlsx" | "csv") {
    setErrors([])
    try {
      const blob = await apiBlob(`/item_import_template?kind=${kind}`)
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = kind === "xlsx" ? "物品の様式.xlsx" : "物品の様式.csv"
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      reportActionError(error, "様式をダウンロードできませんでした。もう一度お試しください。", setErrors, show)
    }
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null
    setErrors([])
    if (!selected) {
      setFile(null)
      return
    }
    const name = selected.name.toLowerCase()
    if (!name.endsWith(".xlsx") && !name.endsWith(".csv")) {
      event.target.value = ""
      setFile(null)
      setErrors([".xlsx または .csv を選んでください"])
      return
    }
    setFile(selected)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || submitting) return
    setErrors([])
    setSubmitting(true)
    const body = new FormData()
    body.append("file", file)
    try {
      const result = await apiForm<{ imported_count: number }>("/item_imports", body)
      await queryClient.invalidateQueries({ queryKey: ["items"] })
      show(`${result.imported_count}件の物品データを取り込みました`, "create")
      navigate("/items")
    } catch (error) {
      reportActionError(error, "物品を取り込めませんでした。もう一度お試しください。", setErrors, show)
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        <h2 className="auth-form__heading" aria-labelledby="import-template-title">
          <span className="hint-heading">
            <span id="import-template-title">様式ダウンロード</span>
            <HintTip text={templateHint} />
          </span>
        </h2>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button className={importButtonClass} type="button" onClick={() => void download("xlsx")}>
            Excel様式ダウンロード
          </button>
          <button className={importButtonClass} type="button" onClick={() => void download("csv")}>
            CSV様式ダウンロード
          </button>
        </div>
        <div className="mt-6 border-t border-heading" />
        <form className="mt-6 flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
          <h2 className="auth-form__heading" aria-labelledby="import-data-title">
            <span className="hint-heading">
              <span id="import-data-title">データ取り込み</span>
              <HintTip text={importHint} />
            </span>
          </h2>
          <ErrorList errors={errors} />
          <p className="auth-page__lead">{file ? file.name : "ファイル未選択"}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <label className={importActionClass}>
              ファイル選択
              <input className="import-file-input" type="file" accept=".xlsx,.csv" onChange={choose} />
            </label>
            <button
              className={`${masterButtonClass} min-w-40 disabled:!cursor-wait disabled:!border-heading disabled:!bg-heading disabled:!text-white disabled:!opacity-100`}
              type="submit"
              disabled={!file || submitting}
            >
              取り込む
            </button>
            <Link className={importActionClass} to="/items">
              もどる
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
