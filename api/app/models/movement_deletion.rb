class MovementDeletion < ApplicationRecord
  belongs_to :company
  belongs_to :deleted_by, class_name: "User"

  validates :kind, inclusion: { in: Movement::KINDS }
  validates :item_name, presence: true
  validates :quantity, numericality: { greater_than: 0 }
end
