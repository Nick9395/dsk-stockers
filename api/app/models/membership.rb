class Membership < ApplicationRecord
  ROLES = %w[admin editor recorder].freeze
  ISSUE_ROLES = %w[editor recorder].freeze

  belongs_to :user
  belongs_to :company
  has_many :membership_departments, dependent: :destroy
  has_many :departments, through: :membership_departments

  validates :role, inclusion: { in: ROLES }
  validates :user_id, uniqueness: true
end
