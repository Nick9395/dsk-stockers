class Department < ApplicationRecord
  include CompanyNamed

  NAME_MAX = 30

  has_many :staff_member_departments, dependent: :destroy
  has_many :staff_members, through: :staff_member_departments

  def self.blank_message
    "部署名を入力してください"
  end

  def self.too_long_message
    "部署名は#{NAME_MAX}文字以内で入力してください"
  end

  def self.duplicate_message
    "この部署名はすでに使われています"
  end
end
