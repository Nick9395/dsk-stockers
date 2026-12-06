class TaxRate < ApplicationRecord
  belongs_to :tax_rate_name

  validate :rate_must_be_percent
  validate :date_must_be_present
  validate :date_must_be_unique

  private

  def rate_must_be_percent
    raw = rate_before_type_cast
    return if raw.to_s.match?(/\A\d+\z/) && raw.to_i <= 100

    errors.add(:base, "税率は0以上100以下の整数で入力してください")
  end

  def date_must_be_present
    raw = effective_on_before_type_cast
    return if raw.is_a?(Date)
    return if raw.to_s.match?(/\A\d{4}-\d{2}-\d{2}\z/) && date_value

    errors.add(:base, "適用日を入力してください")
  end

  def date_must_be_unique
    return if tax_rate_name.nil? || date_value.nil?
    return unless tax_rate_name.tax_rates.where(effective_on: date_value).where.not(id: id).exists?

    errors.add(:base, "この適用日の税率はすでにあります")
  end

  def date_value
    raw = effective_on_before_type_cast
    return raw if raw.is_a?(Date)

    text = raw.to_s
    Date.iso8601(text) if text.match?(/\A\d{4}-\d{2}-\d{2}\z/)
  rescue Date::Error
    nil
  end
end
