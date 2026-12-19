module StockBalance
  module_function

  def for(company, item_id, location_id)
    net(company.movements.where(item_id: item_id, storage_location_id: location_id))
  end

  # その日までに記録済みの動きを足した残り。同じ日の既存記録は含め、まだ保存していない棚卸しは含めない。
  def through(company, item_id, location_id, date)
    scope = company.movements.where(item_id: item_id, storage_location_id: location_id, occurred_on: ..date)
    net(scope)
  end

  def net(scope)
    added = scope.where(kind: %w[inbound warehouse_return]).sum(:quantity)
    removed = scope.where(kind: %w[outbound stock_reduction]).sum(:quantity)
    stocktake = scope.where(kind: "stocktake").sum(:quantity)
    added - removed + stocktake
  end
  private_class_method :net
end
