import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiError } from "../../lib/api"
import { FlashProvider, flashDurationMs, reportActionError, useFlash, type FlashTone } from "./flash"

function Harness() {
  const { show } = useFlash()
  return (
    <div>
      <button type="button" onClick={() => show("記録しました。", "create")}>
        作成
      </button>
      <button type="button" onClick={() => show("削除しました", "delete")}>
        削除
      </button>
      <button type="button" onClick={() => show("在庫を減らした記録があるため、先にその記録を削除してください", "failure")}>
        失敗
      </button>
    </div>
  )
}

function renderHarness() {
  return render(
    <FlashProvider>
      <Harness />
    </FlashProvider>,
  )
}

describe("操作結果の帯", () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it("作成の成功は深い緑で出て、4秒で消える", () => {
    vi.useFakeTimers()
    renderHarness()
    fireEvent.click(screen.getByRole("button", { name: "作成" }))
    const bar = screen.getByRole("button", { name: "記録しました。" })
    expect(bar.className).toContain("flash-bar--create")
    act(() => {
      vi.advanceTimersByTime(flashDurationMs)
    })
    expect(screen.queryByRole("button", { name: "記録しました。" })).toBeNull()
  })

  it("削除の成功は深い青で出る", () => {
    renderHarness()
    fireEvent.click(screen.getByRole("button", { name: "削除" }))
    expect(screen.getByRole("button", { name: "削除しました" }).className).toContain("flash-bar--delete")
  })

  it("入力の直しは帯にせず、通信失敗と削除の拒否は帯にする", () => {
    const shown: Array<[string, FlashTone]> = []
    let listed: string[] = []
    const show = (message: string, tone: FlashTone) => {
      shown.push([message, tone])
    }
    const setErrors = (errors: string[]) => {
      listed = errors
    }

    reportActionError(new ApiError(422, ["数量は0より大きく、小数第3位までの数で入力してください"]), "記録できませんでした。もう一度お試しください。", setErrors, show)
    expect(listed).toEqual(["数量は0より大きく、小数第3位までの数で入力してください"])
    expect(shown).toEqual([])

    reportActionError(new Error("offline"), "記録できませんでした。もう一度お試しください。", setErrors, show)
    expect(shown).toEqual([["記録できませんでした。もう一度お試しください。", "failure"]])

    reportActionError(
      new ApiError(422, ["在庫を減らした記録があるため、先にその記録を削除してください"]),
      "記録を削除できませんでした。もう一度お試しください。",
      setErrors,
      show,
      true,
    )
    expect(listed).toEqual(["在庫を減らした記録があるため、先にその記録を削除してください"])
    expect(shown[1]).toEqual(["在庫を減らした記録があるため、先にその記録を削除してください", "failure"])
  })

  it("失敗は赤のまま残り、クリックで閉じる", () => {
    vi.useFakeTimers()
    renderHarness()
    fireEvent.click(screen.getByRole("button", { name: "失敗" }))
    const bar = screen.getByRole("button", { name: "在庫を減らした記録があるため、先にその記録を削除してください" })
    expect(bar.className).toContain("flash-bar--failure")
    act(() => {
      vi.advanceTimersByTime(flashDurationMs)
    })
    expect(bar.isConnected).toBe(true)
    fireEvent.click(bar)
    expect(screen.queryByRole("button", { name: "在庫を減らした記録があるため、先にその記録を削除してください" })).toBeNull()
  })
})
