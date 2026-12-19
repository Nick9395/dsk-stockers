module MovementBalance
  ADDED_KINDS = %w[inbound warehouse_return].freeze
  REMOVED_KINDS = %w[outbound stock_reduction].freeze

  module_function

  # その記録の直後に、同じ物品と同じ保管場所へ残っている数。
  def after(movement)
    return nil if movement.storage_location_id.nil?

    after_all(movement.company, [movement]).fetch(movement.id)
  end

  # 渡した記録それぞれの直後の数。対象の物品と保管場所については、画面に出ていない過去の記録も1回の集計に含める。
  def after_all(company, movements)
    located = movements.select { |movement| movement.storage_location_id.present? }
    return {} if located.empty?

    pairs = located.map { |movement| [movement.item_id, movement.storage_location_id] }.uniq
    totals = running_totals(company, pairs)
    located.each_with_object({}) do |movement, balances|
      balances[movement.id] = totals.fetch(movement.id)
    end
  end

  def running_totals(company, pairs)
    placeholders = pairs.map { "(?, ?)" }.join(", ")
    statement = <<~SQL.squish
      SELECT id, SUM(#{signed_quantity_sql}) OVER (
        PARTITION BY item_id, storage_location_id
        ORDER BY occurred_on, id
        ROWS UNBOUNDED PRECEDING
      ) AS balance
      FROM movements
      WHERE company_id = ?
        AND (item_id, storage_location_id) IN (#{placeholders})
    SQL
    binds = [company.id, *pairs.flatten]
    Movement.connection.select_all(Movement.sanitize_sql_array([statement, *binds])).each_with_object({}) do |row, totals|
      totals[row["id"].to_i] = row["balance"].to_d
    end
  end
  private_class_method :running_totals

  def signed_quantity_sql
    added = quoted_kinds(ADDED_KINDS)
    removed = quoted_kinds(REMOVED_KINDS)
    stocktake = Movement.connection.quote("stocktake")
    # 棚卸しの数量は、実数からその日付の残りを引いた差。増やすときは正、減らすときは負。
    "CASE WHEN kind IN (#{added}) THEN quantity WHEN kind IN (#{removed}) THEN -quantity WHEN kind = #{stocktake} THEN quantity ELSE 0 END"
  end
  private_class_method :signed_quantity_sql

  def quoted_kinds(kinds)
    kinds.map { |kind| Movement.connection.quote(kind) }.join(", ")
  end
  private_class_method :quoted_kinds
end
