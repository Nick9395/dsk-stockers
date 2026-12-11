require "test_helper"

class MovementHistoryTest < ActiveSupport::TestCase
  test "指定した日の記録だけを返し、その日は50件で切らない" do
    company, user, item, location = history_records
    record(company, user, item, location, "inbound", "10", Date.new(2026, 9, 1))
    outbound = record(company, user, item, location, "outbound", "4", Date.new(2026, 9, 2))
    day = Date.new(2026, 9, 1)
    now = Time.current
    Movement.insert_all(51.times.map do
      {
        company_id: company.id,
        batch_id: SecureRandom.uuid,
        kind: "inbound",
        occurred_on: day,
        item_id: item.id,
        storage_location_id: location.id,
        recorded_by_id: user.id,
        quantity: 1,
        unit_price: 0,
        tax_category: "標準",
        tax_rate: 10,
        tax_excluded_amount: 0,
        tax_amount: 0,
        tax_included_amount: 0,
        created_at: now,
        updated_at: now
      }
    end)

    listed = MovementHistory.list(company: company, user: user, params: {})
    assert_equal 50, listed.size

    matched = MovementHistory.list(company: company, user: user, params: { occurred_on: "2026-09-01" })
    assert_equal 52, matched.size
    assert matched.all? { |entry| entry[:occurred_on] == "2026-09-01" }
    day_two = MovementHistory.list(company: company, user: user, params: { occurred_on: "2026-09-02" })
    assert_equal [outbound.id], day_two.map { |entry| entry[:id] }
    assert_equal "57", day_two.first[:balance]
    assert_equal "history@example.com", day_two.first[:recorded_by_name]
    assert_equal "標準", day_two.first[:tax_category]
    assert_equal 10, day_two.first[:tax_rate]
    assert_equal 0, day_two.first[:tax_excluded_amount]
    assert_equal 0, day_two.first[:tax_amount]
    assert_nil day_two.first[:supplier_name]
    assert_nil day_two.first[:note]
    assert_empty MovementHistory.list(company: company, user: user, params: { occurred_on: "2026-02-31" })
  end

  test "削除ログは見られる人に、履歴の削除日で出す" do
    company, user, item, location = history_records
    department = company.departments.create!(name: "特養")
    movement = record(company, user, item, location, "inbound", "2", Date.new(2026, 9, 1), department)
    company.movement_deletions.create!(deleted_by: user, kind: "inbound", item_name: "手袋", quantity: "1", deleted_at: Time.zone.local(2026, 9, 1, 23, 59))
    company.movement_deletions.create!(deleted_by: user, kind: "inbound", item_name: "手袋", quantity: "1", deleted_at: Time.zone.local(2026, 9, 2, 0, 0))
    recorder = User.create!(email: "history-recorder@example.com", password: "password12", password_confirmation: "password12")
    editor = User.create!(email: "history-editor@example.com", password: "password12", password_confirmation: "password12")
    company.memberships.create!(user: recorder, role: "recorder")
    company.memberships.create!(user: editor, role: "editor")

    admin_entries = MovementHistory.list(company: company, user: user, params: { occurred_on: "2026-09-01" })
    assert_equal [movement.id], admin_entries.select { |entry| entry[:entry_type] == "movement" }.map { |entry| entry[:id] }
    assert_equal 1, admin_entries.count { |entry| entry[:entry_type] == "deletion" }
    deletion = admin_entries.find { |entry| entry[:entry_type] == "deletion" }
    assert_equal "2026-09-01", deletion[:occurred_on]
    assert_equal "inbound", deletion[:deleted_kind]
    assert_nil deletion[:supplier_name]
    assert_nil deletion[:note]
    assert_nil deletion[:recorded_by_name]
    assert_equal "history@example.com", deletion[:deleted_by_name]

    editor_entries = MovementHistory.list(company: company, user: editor, params: { occurred_on: "2026-09-01" })
    assert_equal 1, editor_entries.count { |entry| entry[:entry_type] == "deletion" }
    recorder_entries = MovementHistory.list(company: company, user: recorder, params: { occurred_on: "2026-09-01" })
    assert recorder_entries.none? { |entry| entry[:entry_type] == "deletion" }

    narrowed = MovementHistory.list(company: company, user: user, params: { occurred_on: "2026-09-01", department_id: department.id })
    assert_equal [movement.id], narrowed.map { |entry| entry[:id] }
    inbound = MovementHistory.list(company: company, user: user, params: { occurred_on: "2026-09-01", kind: "inbound" })
    assert_equal [movement.id], inbound.map { |entry| entry[:id] }
  end

  private

  def history_records
    company = Company.create!(code: "history01")
    user = User.create!(email: "history@example.com", password: "password12", password_confirmation: "password12")
    company.memberships.create!(user: user, role: "admin")
    tax_name = company.tax_rate_names.first
    item = company.items.create!(name: "手袋", kind: "consumable", unit: "箱", tax_rate_name: tax_name)
    location = company.storage_locations.create!(name: "倉庫南")
    [company, user, item, location]
  end

  def record(company, user, item, location, kind, quantity, date, department = nil)
    company.movements.create!(
      batch_id: SecureRandom.uuid,
      kind: kind,
      occurred_on: date,
      item: item,
      storage_location: location,
      department: department,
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
end
