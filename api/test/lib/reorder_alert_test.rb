require "test_helper"

class ReorderAlertTest < ActiveSupport::TestCase
  test "発注点以上から未満へ変わったときだけ文を作る" do
    company = Company.create!(code: "alertunit")
    tax_name = company.tax_rate_names.first
    item = company.items.create!(name: "手袋", kind: "consumable", unit: "箱", tax_rate_name: tax_name, reorder_point: "5")
    location = company.storage_locations.create!(name: "倉庫南")
    message = "手袋　倉庫南　残り4箱　発注点5箱"

    crossed = ReorderAlert.crossed([pair(item, location, "6", "5", "4", "5")])
    assert_equal [message], crossed
    assert_equal [], ReorderAlert.crossed([pair(item, location, "4", "5", "2", "5")])
    assert_equal [], ReorderAlert.crossed([pair(item, location, "6", "5", "5", "5")])
    assert_equal [message], ReorderAlert.crossed([pair(item, location, "6", "5", "4", "5")])
    assert_equal ["手袋　倉庫南　残り6箱　発注点7箱"], ReorderAlert.crossed([pair(item, location, "6", "5", "6", "7")])
    assert_equal [], ReorderAlert.crossed([pair(item, location, "6", "7", "6", "5")])
    assert_equal [], ReorderAlert.crossed([pair(item, location, "0", nil, "0", nil)])
  end

  test "通知の送信に失敗しても例外を外へ出さない" do
    company = Company.create!(code: "alertdeliver")
    singleton = PushDelivery.singleton_class
    original = PushDelivery.method(:send_bodies)
    singleton.define_method(:send_bodies) { |*| raise "届かない" }
    assert_nothing_raised do
      ReorderAlert.deliver(company, ["手袋　倉庫南　残り4箱　発注点5箱"])
    end
  ensure
    singleton.define_method(:send_bodies, original)
  end

  private

  def pair(item, location, before_quantity, before_point, after_quantity, after_point)
    {
      item: item,
      location: location,
      before_quantity: before_quantity && BigDecimal(before_quantity),
      before_point: before_point && BigDecimal(before_point),
      after_quantity: after_quantity && BigDecimal(after_quantity),
      after_point: after_point && BigDecimal(after_point)
    }
  end
end
