import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ForgotPasswordPage } from "./ForgotPasswordPage"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => ({ api }))

describe("パスワード忘れ", () => {
  beforeEach(() => {
    api.mockImplementation(async (path: string, options?: { method?: string; body?: { email?: string } }) => {
      if (path === "/password" && options?.method === "POST") {
        return { message: "メールを送信しました。届いたリンクからパスワードを再設定してください。" }
      }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("メールアドレスを送ると、送信した案内を出す", async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>,
    )
    await user.type(screen.getByLabelText("メールアドレス"), "owner@example.com")
    await user.click(screen.getByRole("button", { name: "メールを送る" }))
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "メールを送信しました。届いたリンクからパスワードを再設定してください。",
    )
    expect(api).toHaveBeenCalledWith("/password", { method: "POST", body: { email: "owner@example.com" } })
  })
})
