class Movement < ApplicationRecord
  KINDS = %w[inbound outbound warehouse_return].freeze
  TROUBLE_REASONS = %w[shortage damage wrong_delivery].freeze
  LIST_LIMIT = 50

  belongs_to :company
  belongs_to :item
  belongs_to :storage_location
  belongs_to :department, optional: true
  belongs_to :purpose, optional: true
  belongs_to :staff_member, optional: true
  belongs_to :recorded_by, class_name: "User"

  def self.recent(scope)
    scope.includes(:item, :storage_location, :department, :purpose, :staff_member)
         .order(occurred_on: :desc, id: :desc)
         .limit(LIST_LIMIT)
  end
end
