import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it } from "vitest"
import { formatDisplayDate, todayInTokyo } from "../../lib/tokyoDate"
import { DateField } from "./DateField"

afterEach(() => {
  cleanup()
})

describe("日付カレンダー", () => {
  it("選んだ日を確定して閉じ、6週ぶんのマスを出す", async () => {
    const user = userEvent.setup()
    let value = "2026-02-01"
    const view = render(<DateField value={value} onChange={(next) => (value = next)} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2026-02-01") }))
    expect(screen.getByRole("dialog").textContent).toContain("2026年(令和8年)2月")
    expect(view.container.querySelectorAll("[data-date]")).toHaveLength(42)

    view.rerender(<DateField value={value} onChange={(next) => (value = next)} />)
    await user.click(screen.getByRole("button", { name: "前月" }))
    expect(screen.getByRole("dialog").textContent).toContain("2026年(令和8年)1月")
    expect(view.container.querySelectorAll("[data-date]")).toHaveLength(42)

    await user.click(screen.getByRole("button", { name: formatDisplayDate("2026-01-15") }))
    expect(value).toBe("2026-01-15")
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("閉じるでは日付を変えない", async () => {
    const user = userEvent.setup()
    const onChange = viChange()
    render(<DateField value="2026-12-14" onChange={onChange.fn} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2026-12-14") }))
    await user.click(screen.getByRole("button", { name: "閉じる" }))
    expect(onChange.calls).toEqual([])
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("今日を押すと東京の今日を入れる", async () => {
    const user = userEvent.setup()
    const onChange = viChange()
    render(<DateField value="2026-12-01" onChange={onChange.fn} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2026-12-01") }))
    await user.click(screen.getByRole("button", { name: "今日" }))
    expect(onChange.calls).toEqual([todayInTokyo()])
  })

  it("上限より先の日は選べない", async () => {
    const user = userEvent.setup()
    const onChange = viChange()
    render(<DateField max="2000-01-01" value="2000-01-01" onChange={onChange.fn} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2000-01-01") }))
    expect(screen.getByRole("dialog").textContent).toContain("2000年(平成12年)1月")
    expect(screen.getByRole("button", { name: formatDisplayDate("2000-01-02") }).hasAttribute("disabled")).toBe(true)
    expect(screen.getByRole("button", { name: "今日" }).hasAttribute("disabled")).toBe(true)
    expect(onChange.calls).toEqual([])
  })

  it("Escapeでは日付を変えない", async () => {
    const user = userEvent.setup()
    const onChange = viChange()
    render(<DateField value="2026-12-14" onChange={onChange.fn} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2026-12-14") }))
    await user.keyboard("{Escape}")
    expect(onChange.calls).toEqual([])
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("年の移動と元号の境を見出しに出す", async () => {
    const user = userEvent.setup()
    const view = render(<DateField value="2026-12-14" onChange={() => undefined} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2026-12-14") }))
    await user.click(screen.getByRole("button", { name: "翌年" }))
    expect(screen.getByRole("dialog").textContent).toContain("2027年(令和9年)12月")
    await user.click(screen.getByRole("button", { name: "前年" }))
    await user.click(screen.getByRole("button", { name: "前年" }))
    expect(screen.getByRole("dialog").textContent).toContain("2025年(令和7年)12月")
    await user.click(screen.getByRole("button", { name: "閉じる" }))

    view.rerender(<DateField value="2019-01-15" onChange={() => undefined} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2019-01-15") }))
    expect(screen.getByRole("dialog").textContent).toContain("2019年(平成31年)1月")
    await user.click(screen.getByRole("button", { name: "閉じる" }))

    view.rerender(<DateField value="2019-05-01" onChange={() => undefined} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2019-05-01") }))
    expect(screen.getByRole("dialog").textContent).toContain("2019年(令和1年)5月")
  })

  it("指定しないで空に戻す", async () => {
    const user = userEvent.setup()
    const onChange = viChange()
    render(<DateField allowEmpty value="2026-12-14" onChange={onChange.fn} />)
    await user.click(screen.getByRole("button", { name: formatDisplayDate("2026-12-14") }))
    await user.click(screen.getByRole("button", { name: "指定しない" }))
    expect(onChange.calls).toEqual([""])
  })
})

function viChange() {
  const calls: string[] = []
  return { calls, fn: (value: string) => calls.push(value) }
}
