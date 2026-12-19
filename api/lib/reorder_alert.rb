# 発注点以上から未満へ変わった物品と保管場所だけを、許可済みの端末へ知らせる。
module ReorderAlert
  module_function

  def capture(company, item_locations)
    item_locations.uniq { |item, location| [item.id, location.id] }.map do |item, location|
      {
        item: item,
        location: location,
        before_quantity: StockBalance.for(company, item.id, location.id),
        before_point: item.reorder_point
      }
    end
  end

  def crossed(pairs)
    pairs.filter_map do |pair|
      after_quantity = pair.fetch(:after_quantity) { StockBalance.for(pair[:item].company, pair[:item].id, pair[:location].id) }
      after_point = pair.fetch(:after_point, pair[:item].reorder_point)
      next if below?(pair[:before_quantity], pair[:before_point])
      next unless below?(after_quantity, after_point)

      message(pair[:item], pair[:location], after_quantity, after_point)
    end
  end

  def deliver(company, bodies)
    return if bodies.blank?

    PushDelivery.send_bodies(company, bodies)
  rescue StandardError => error
    Rails.logger.warn("発注点の通知を送れませんでした: #{error.class}")
  end

  def below?(quantity, point)
    point.present? && quantity.to_d < point.to_d
  end

  def message(item, location, quantity, point)
    "#{item.name}\u3000#{location.name}\u3000残り#{DecimalText.format(quantity)}#{item.unit}\u3000発注点#{DecimalText.format(point)}#{item.unit}"
  end
end
