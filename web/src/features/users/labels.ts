export const roleLabel = {
  admin: "契約者",
  editor: "担当者",
  recorder: "記録者",
} as const

export function canMaintainMasters(role: keyof typeof roleLabel | null) {
  return role === "admin" || role === "editor"
}

export function canRecordInbound(role: keyof typeof roleLabel | null) {
  return role === "admin" || role === "editor"
}
