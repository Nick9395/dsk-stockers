import { beforeEach, describe, expect, it } from "vitest"
import type { CurrentUser } from "../../lib/api"
import {
  clearDrafts,
  pathAfterSignIn,
  readMovementDraft,
  writeMovementDraft,
  type MovementDraft,
} from "./draft"

const owner: CurrentUser["user"] = {
  email: "owner@example.com",
  login_id: null,
  display_name: null,
  role: "admin",
  company_code: "company01",
  department_ids: [],
}

const recorder: CurrentUser["user"] = {
  email: null,
  login_id: "ward0001",
  display_name: null,
  role: "recorder",
  company_code: "company01",
  department_ids: [],
}

function movementDraft(path: MovementDraft["path"], updatedAt: number, lines = 1): MovementDraft {
  return {
    path,
    updatedAt,
    occurredOn: "2026-11-25",
    staffMemberId: "",
    supplierName: "山田商店",
    troubleReason: "",
    lines: Array.from({ length: lines }, (_, index) => ({
      itemId: String(index + 1),
      storageLocationId: "2",
      quantity: String(index + 1),
      unitPrice: "",
      departmentId: "",
      purposeId: "",
    })),
  }
}

describe("入出庫の下書き", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it("同じアカウントの複数行を、再ログイン後の経路として戻す", () => {
    writeMovementDraft(owner, "inbound", movementDraft("/inbound", 10, 2))
    writeMovementDraft(owner, "outbound", movementDraft("/outbound", 20))

    expect(readMovementDraft(owner, "inbound")?.lines).toHaveLength(2)
    expect(readMovementDraft(owner, "inbound")?.lines[1]?.quantity).toBe("2")
    expect(pathAfterSignIn(owner)).toBe("/outbound")
  })

  it("別のアカウントの下書きは戻さず、ログアウトでは自分の分だけ消す", () => {
    writeMovementDraft(owner, "inbound", movementDraft("/inbound", 10))
    writeMovementDraft(recorder, "outbound", movementDraft("/outbound", 30))

    expect(readMovementDraft(recorder, "inbound")).toBeNull()
    expect(pathAfterSignIn(recorder)).toBe("/outbound")

    clearDrafts(owner)
    expect(readMovementDraft(owner, "inbound")).toBeNull()
    expect(readMovementDraft(recorder, "outbound")?.path).toBe("/outbound")
  })
})
