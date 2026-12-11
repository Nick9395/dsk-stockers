import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it } from "vitest"
import { HintTip } from "./HintTip"

afterEach(cleanup)

const tip = "このURLからログインすると会社コードの入力を省くことができます"

describe("ヒント", () => {
  it("ホバーで開き、離すと閉じる", async () => {
    const user = userEvent.setup()
    render(<HintTip text={tip} />)
    const button = screen.getByRole("button", { name: "ヒント" })
    expect(screen.queryByRole("tooltip")).toBeNull()

    await user.hover(button)
    expect(screen.getByRole("tooltip").textContent).toBe(tip)
    expect(button.className).toContain("is-open")

    await user.unhover(button)
    expect(screen.queryByRole("tooltip")).toBeNull()
    expect(button.className).not.toContain("is-open")
  })

  it("クリックで固定し、もう一度押すか外を押すかEscapeで閉じる", async () => {
    const user = userEvent.setup()
    render(
      <div>
        <HintTip text={tip} />
        <button type="button">外</button>
      </div>,
    )
    const button = screen.getByRole("button", { name: "ヒント" })

    await user.click(button)
    expect(screen.getByRole("tooltip").textContent).toBe(tip)
    await user.unhover(button)
    expect(screen.getByRole("tooltip")).toBeTruthy()
    expect(button.className).toContain("is-open")

    await user.keyboard("{Escape}")
    expect(screen.queryByRole("tooltip")).toBeNull()

    await user.click(button)
    await user.click(button)
    expect(screen.queryByRole("tooltip")).toBeNull()

    await user.click(button)
    await user.click(screen.getByRole("button", { name: "外" }))
    expect(screen.queryByRole("tooltip")).toBeNull()
  })
})
