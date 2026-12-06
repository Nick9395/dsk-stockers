class TaxRateName < ApplicationRecord
  NAME_MAX = 50

  belongs_to :company
  has_many :tax_rates, dependent: :destroy
  has_many :items, dependent: :restrict_with_exception

  normalizes :name, with: ->(value) { TextNormalizer.strip_text(value) }

  validate :name_must_be_usable

  def percent_on(date)
    tax_rates.where(effective_on: ..date).order(effective_on: :desc, id: :desc).pick(:rate)
  end

  private

  def name_must_be_usable
    if name.blank?
      errors.add(:base, "税率名を入力してください")
    elsif name.length > NAME_MAX
      errors.add(:base, "税率名は#{NAME_MAX}文字以内で入力してください")
    elsif company.tax_rate_names.where(name: name).where.not(id: id).exists?
      errors.add(:base, "この税率名はすでに使われています")
    end
  end
end
