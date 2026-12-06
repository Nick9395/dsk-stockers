class StaffMember < ApplicationRecord
  include CompanyNamed

  has_many :staff_member_departments, dependent: :destroy
  has_many :departments, through: :staff_member_departments

  def self.blank_message
    "職員名を入力してください"
  end

  def self.too_long_message
    "職員名は#{CompanyNamed::NAME_MAX}文字以内で入力してください"
  end

  def self.duplicate_message
    "この職員名はすでに使われています"
  end
end
