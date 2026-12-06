module MovementBalance
  module_function

  # その記録の直後に、同じ物品と同じ保管場所へ残っている数。
  def after(movement)
    scope = movement.company.movements.where(item_id: movement.item_id, storage_location_id: movement.storage_location_id)
    scope = scope.where(
      "occurred_on < :day OR (occurred_on = :day AND id <= :id)",
      day: movement.occurred_on,
      id: movement.id
    )
    added = scope.where(kind: %w[inbound warehouse_return]).sum(:quantity)
    removed = scope.where(kind: "outbound").sum(:quantity)
    added - removed
  end
end
