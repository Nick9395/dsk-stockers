class StockList
  def self.for(company)
    new(company).rows
  end

  def initialize(company)
    @company = company
  end

  # 有効な物品と保管場所の全組み合わせ。残り0も含む。トラブルは在庫を変えない。
  def rows
    items = @company.items.active.order(:name, :id).to_a
    locations = @company.storage_locations.active.order(:name, :id).to_a
    return [] if items.empty? || locations.empty?

    added = quantity_sums(%w[inbound warehouse_return])
    removed = quantity_sums(%w[outbound stock_reduction])
    stocktakes = quantity_sums(%w[stocktake])
    items.flat_map do |item|
      locations.map do |location|
        quantity = (added[[item.id, location.id]] || 0) - (removed[[item.id, location.id]] || 0) + (stocktakes[[item.id, location.id]] || 0)
        {
          item_id: item.id,
          storage_location_id: location.id,
          item_name: item.name,
          storage_location_name: location.name,
          unit: item.unit,
          quantity: DecimalText.format(quantity),
          reorder_point: item.reorder_point.nil? ? nil : DecimalText.format(item.reorder_point),
          last_occurred_on: last_occurred_on(item.id, location.id)
        }
      end
    end
  end

  private

  def quantity_sums(kinds)
    @company.movements.where(kind: kinds).group(:item_id, :storage_location_id).sum(:quantity)
  end

  # その保管場所の記録と、場所のないトラブル記録のうち、いちばん新しい日付。
  def last_occurred_on(item_id, location_id)
    dates = [located_last_ons[[item_id, location_id]], unlocated_last_ons[item_id]].compact
    dates.max&.iso8601
  end

  def located_last_ons
    @located_last_ons ||= @company.movements.where.not(storage_location_id: nil)
                                          .group(:item_id, :storage_location_id)
                                          .maximum(:occurred_on)
  end

  def unlocated_last_ons
    @unlocated_last_ons ||= @company.movements.where(storage_location_id: nil)
                                             .group(:item_id)
                                             .maximum(:occurred_on)
  end
end
