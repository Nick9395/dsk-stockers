import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { StepNumber } from "./StepNumber"

afterEach(() => {
  cleanup()
})

function Harness({ allowZero = false, initial = "" }: { allowZero?: boolean; initial?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <label>
      数量
      <StepNumber label="数量" value={value} onChange={setValue} allowZero={allowZero} />
    </label>
  )
}

describe("増減の操作", () => {
  it("印と上下キーで1ずつ変わり、読めない文字では変わらない", async () => {
    const user = userEvent.setup()
    render(<Harness initial="1.5" />)
    const input = screen.getByRole("textbox", { name: "数量" })
    const increase = screen.getByRole("button", { name: "増やす" })

    expect(increase.querySelector(".step-number__chevron--up")).toBeTruthy()
    expect(increase.textContent).toBe("")

    await user.click(increase)
    expect((input as HTMLInputElement).value).toBe("2.5")
    await user.keyboard("{ArrowDown}")
    expect((input as HTMLInputElement).value).toBe("1.5")

    await user.clear(input)
    await user.type(input, "1.")
    await user.keyboard("{ArrowUp}")
    expect((input as HTMLInputElement).value).toBe("1.")
  })

  it("ホイールはフォーカスがあるときだけ変える", () => {
    render(<Harness initial="2" />)
    const input = screen.getByRole("textbox", { name: "数量" })

    fireEvent.wheel(input, { deltaY: -10 })
    expect((input as HTMLInputElement).value).toBe("2")

    input.focus()
    fireEvent.wheel(input, { deltaY: -10 })
    expect((input as HTMLInputElement).value).toBe("3")
    fireEvent.wheel(input, { deltaY: 10 })
    expect((input as HTMLInputElement).value).toBe("2")
  })
})