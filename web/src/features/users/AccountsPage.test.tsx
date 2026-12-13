import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { AccountsPage } from "./AccountsPage"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../../lib/api")>("../../lib/api")
  return { ...actual, api }
})

vi.mock("qrcode", () => ({
  default: { toDataURL: async () => "data:image/png;base64,qq" },
}))

const accounts = [
  {
    id: 1,
    role: "admin",
    email: "owner@example.com",
    login_id: null,
    display_name: "契約者",
    department_ids: [],
  },
  {
    id: 2,
    role: "recorder",
    email: null,
    login_id: "ward0002",
    display_name: null,
    department_ids: [],
  },
]

afterEach(cleanup)

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter>
            {children}
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<AccountsPage />, { wrapper: Wrapper })
}

describe("ユーザー管理", () => {
  beforeEach(() => {
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/me") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: "契約者",
            role: "admin",
            company_code: "warehouse1",
            department_ids: [],
          },
        }
      }
      if (path === "/accounts" && options?.method === "POST") {
        return { account: { id: 3 } }
      }
      if (path === "/accounts") {
        return {
          accounts,
          limit: 100,
          active_count: accounts.length,
          login_url: "http://localhost:5173/login/warehouse1",
        }
      }
      throw new Error(path)
    })
  })

  it("一覧は受け取った順で、契約者のIDはメールアドレス", async () => {
    renderPage()
    const links = await screen.findAllByRole("link", { name: /契約者|ward0002/ })
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/accounts/1", "/accounts/2"])
    expect(links[0].textContent).toContain("owner@example.com")
    expect(links[1].textContent).toContain("ward0002")
    expect(screen.getByRole("heading", { name: "アカウント一覧" })).toBeTruthy()
    expect(screen.getByText("権限")).toBeTruthy()
  })

  it("閉じても入力を残し、発行すると閉じて入力を消す", async () => {
    const user = userEvent.setup()
    renderPage()
    const open = await screen.findByRole("button", { name: "＋ アカウント発行" })
    const form = screen.getByRole("form", { name: "アカウント発行" })
    expect(form.className).not.toContain("is-open")
    expect(screen.getByRole("link", { name: "ダッシュボード" })).toBeTruthy()

    await user.click(open)
    expect(screen.getByRole("button", { name: "アカウント発行を閉じる" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "ダッシュボード" })).toBeTruthy()
    expect(form.className).toContain("is-open")

    const loginId = screen.getByRole("textbox", { name: "アカウントID" })
    await user.type(loginId, "ward0009")
    await user.click(screen.getByRole("button", { name: "アカウント発行を閉じる" }))
    expect(form.className).not.toContain("is-open")
    expect((loginId as HTMLInputElement).value).toBe("ward0009")

    await user.click(screen.getByRole("button", { name: "＋ アカウント発行" }))
    expect((screen.getByRole("textbox", { name: "アカウントID" }) as HTMLInputElement).value).toBe("ward0009")

    await user.type(screen.getByLabelText("初期パスワード"), "password12")
    await user.type(screen.getByLabelText("初期パスワード（確認）"), "password12")
    await user.click(screen.getByRole("button", { name: "発行する" }))

    await waitFor(() => {
      expect(form.className).not.toContain("is-open")
    })
    expect((screen.getByRole("textbox", { name: "アカウントID" }) as HTMLInputElement).value).toBe("")
    expect(screen.getByRole("button", { name: "＋ アカウント発行" })).toBeTruthy()
  })
})
