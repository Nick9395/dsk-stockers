class Purpose < ApplicationRecord
  include CompanyNamed

  NAME_MAX = 30

  def self.blank_message
    "用途名を入力してください"
  end

  def self.too_long_message
    "用途名は#{NAME_MAX}文字以内で入力してください"
  end

  def self.duplicate_message
    "この用途名はすでに使われています"
  end
end
