class Movement < ApplicationRecord
  STOCK_KINDS = %w[inbound outbound warehouse_return stocktake].freeze
  KINDS = (STOCK_KINDS + %w[trouble stock_reduction]).freeze
  TROUBLE_REASONS = %w[shortage defect wrong_delivery failure].freeze
  REDUCTION_REASONS = %w[defect wrong_delivery].freeze
  LIST_LIMIT = 50

  belongs_to :company
  belongs_to :item
  belongs_to :storage_location, optional: true
  belongs_to :department, optional: true
  belongs_to :purpose, optional: true
  belongs_to :staff_member, optional: true
  belongs_to :recorded_by, class_name: "User"
  belongs_to :source_movement, class_name: "Movement", optional: true
  has_many :stock_reductions, class_name: "Movement", foreign_key: :source_movement_id

  def reducible_reason?
    kind == "trouble" && REDUCTION_REASONS.include?(trouble_reason)
  end

  def self.reduced_quantities(company, ids)
    return {} if ids.blank?

    company.movements.where(kind: "stock_reduction", source_movement_id: ids).group(:source_movement_id).sum(:quantity).transform_keys(&:to_i)
  end

  def self.recent(scope)
    scope.includes(:item, :storage_location, :department, :purpose, :staff_member)
         .order(occurred_on: :desc, id: :desc)
         .limit(LIST_LIMIT)
  end
end
