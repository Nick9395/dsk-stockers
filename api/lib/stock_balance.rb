module StockBalance
  module_function

  def for(company, item_id, location_id)
    scope = company.movements.where(item_id: item_id, storage_location_id: location_id)
    added = scope.where(kind: %w[inbound warehouse_return]).sum(:quantity)
    removed = scope.where(kind: %w[outbound stock_reduction]).sum(:quantity)
    added - removed
  end
end
