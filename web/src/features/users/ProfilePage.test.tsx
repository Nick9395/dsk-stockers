import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { ProfilePage } from "./ProfilePage"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => {
  class ApiError extends Error {
    status: number
    errors: string[]

    constructor(status: number, errors: string[]) {
      super(errors[0] ?? "操作に失敗しました。もう一度お試しください。")
      this.name = "ApiError"
      this.status = status
      this.errors = errors
    }
  }

  return { ApiError, api }
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter>{children}</MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<ProfilePage />, { wrapper: Wrapper })
}

describe("職員配属", () => {
  beforeEach(() => {
    api.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === "/me") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: "契約者",
            role: "admin",
            company_code: "company01",
            department_ids: [],
          },
        }
      }
      if (path === "/department_staff" && options?.method === "PATCH") {
        return {
          departments: [{ id: 1, name: "総務", staff_member_ids: [2] }],
          staff_members: [
            { id: 2, name: "山田" },
            { id: 3, name: "佐藤" },
          ],
        }
      }
      if (path === "/department_staff") {
        return {
          departments: [{ id: 1, name: "総務", staff_member_ids: [] }],
          staff_members: [
            { id: 2, name: "山田" },
            { id: 3, name: "佐藤" },
          ],
        }
      }
      if (path === "/profile" && options?.method === "PATCH") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: "倉庫長",
            role: "admin",
            company_code: "company01",
            department_ids: [],
          },
        }
      }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("部署へ職員を選んで所属を保存する", async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole("button", { name: "＋ 職員配属" }))
    const yamada = await screen.findByRole("checkbox", { name: "山田" })
    expect((yamada as HTMLInputElement).checked).toBe(false)
    await user.click(yamada)
    await user.click(screen.getByRole("button", { name: "所属職員を保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/department_staff", {
        method: "PATCH",
        body: { assignments: [{ department_id: 1, staff_member_ids: [2] }] },
      })
    })
    expect(await screen.findByText("所属職員を保存しました。")).toBeTruthy()
  })
})

describe("アカウント設定", () => {
  beforeEach(() => {
    api.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === "/me") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: "契約者",
            role: "admin",
            company_code: "company01",
            department_ids: [],
          },
        }
      }
      if (path === "/department_staff") {
        return { departments: [], staff_members: [] }
      }
      if (path === "/profile" && options?.method === "PATCH") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: "倉庫長",
            role: "admin",
            company_code: "company01",
            department_ids: [],
          },
        }
      }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("表示名を保存する", async () => {
    const user = userEvent.setup()
    renderPage()
    const name = await screen.findByLabelText("表示名（任意）")
    await user.clear(name)
    await user.type(name, "倉庫長")
    await user.click(screen.getByRole("button", { name: "表示名を保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/profile", { method: "PATCH", body: { display_name: "倉庫長" } })
    })
    expect(await screen.findByText("表示名を保存しました。")).toBeTruthy()
  })

  it("現在のパスワードを入れて新しいパスワードへ変える", async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole("button", { name: "＋ パスワード変更" }))
    await user.type(screen.getByLabelText("現在のパスワード"), "password12")
    await user.type(screen.getByLabelText("新しいパスワード"), "newpassword12")
    await user.type(screen.getByLabelText("新しいパスワード（確認）"), "newpassword12")
    await user.click(screen.getByRole("button", { name: "変更する" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/profile", {
        method: "PATCH",
        body: {
          current_password: "password12",
          password: "newpassword12",
          password_confirmation: "newpassword12",
        },
      })
    })
    expect(await screen.findByText("パスワードを変更しました。")).toBeTruthy()
  })
})
