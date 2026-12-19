require "test_helper"

class MovementBalanceTest < ActiveSupport::TestCase
  test "過去の記録を日付順に含め、1回の集計で直後の数を求める" do
    company = Company.create!(code: "balance01")
    user = User.create!(email: "balance@example.com", password: "password12", password_confirmation: "password12")
    tax_name = company.tax_rate_names.first
    gloves = company.items.create!(name: "手袋", kind: "consumable", unit: "箱", tax_rate_name: tax_name)
    tape = company.items.create!(name: "テープ", kind: "consumable", unit: "個", tax_rate_name: tax_name)
    south = company.storage_locations.create!(name: "倉庫南")
    north = company.storage_locations.create!(name: "倉庫北")

    earlier = record(company, user, gloves, south, "inbound", "10", Date.new(2026, 9, 1))
    later = record(company, user, gloves, south, "inbound", "1", Date.new(2026, 9, 3))
    between = record(company, user, gloves, south, "outbound", "4", Date.new(2026, 9, 2))
    trouble = record(company, user, gloves, south, "trouble", "100", Date.new(2026, 9, 2))
    other_location = record(company, user, gloves, north, "inbound", "4", Date.new(2026, 9, 2))
    other_item = record(company, user, tape, south, "warehouse_return", "2.5", Date.new(2026, 9, 1))
    reduced = record(company, user, tape, south, "stock_reduction", "0.25", Date.new(2026, 9, 4))

    queries = capture_queries do
      totals = MovementBalance.after_all(company, [later, other_location, other_item, reduced, trouble])
      assert_equal BigDecimal("7"), totals[later.id]
      assert_equal BigDecimal("4"), totals[other_location.id]
      assert_equal BigDecimal("2.5"), totals[other_item.id]
      assert_equal BigDecimal("2.25"), totals[reduced.id]
      assert_equal BigDecimal("6"), totals[trouble.id]
    end
    assert_equal 1, queries.count { |sql| sql.include?("SUM(") }

    assert_equal BigDecimal("10"), MovementBalance.after(earlier)
    assert_equal BigDecimal("6"), MovementBalance.after(between)
    assert_nil MovementBalance.after(record(company, user, gloves, nil, "inbound", "3", Date.new(2026, 9, 1)))
    assert_equal({}, MovementBalance.after_all(company, []))
  end

  test "棚卸しの数量は符号のまま在庫に足す" do
    company = Company.create!(code: "balance02")
    user = User.create!(email: "balance2@example.com", password: "password12", password_confirmation: "password12")
    tax_name = company.tax_rate_names.first
    gloves = company.items.create!(name: "手袋", kind: "consumable", unit: "箱", tax_rate_name: tax_name)
    south = company.storage_locations.create!(name: "倉庫南")
    date = Date.new(2026, 9, 1)

    inbound = record(company, user, gloves, south, "inbound", "10", date)
    down = record(company, user, gloves, south, "stocktake", "-4", date)
    up = record(company, user, gloves, south, "stocktake", "1", date)

    assert_equal BigDecimal("10"), MovementBalance.after(inbound)
    assert_equal BigDecimal("6"), MovementBalance.after(down)
    assert_equal BigDecimal("7"), MovementBalance.after(up)
  end

  private

  def record(company, user, item, location, kind, quantity, date)
    company.movements.create!(
      batch_id: SecureRandom.uuid,
      kind: kind,
      occurred_on: date,
      item: item,
      storage_location: location,
      recorded_by: user,
      quantity: quantity,
      unit_price: 0,
      tax_category: "標準",
      tax_rate: 10,
      tax_excluded_amount: 0,
      tax_amount: 0,
      tax_included_amount: 0
    )
  end

  def capture_queries
    queries = []
    subscriber = ActiveSupport::Notifications.subscribe("sql.active_record") do |*, payload|
      queries << payload[:sql] unless payload[:name] == "SCHEMA" || payload[:cached]
    end
    yield
    queries
  ensure
    ActiveSupport::Notifications.unsubscribe(subscriber) if subscriber
  end
end
