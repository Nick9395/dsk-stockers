# 会社ごとの名前一覧。削除していない名前だけを重複禁止にする。
module CompanyNamed
  extend ActiveSupport::Concern

  NAME_MAX = 100

  included do
    belongs_to :company

    scope :active, -> { where(deleted_at: nil) }

    normalizes :name, with: ->(name) { TextNormalizer.strip_text(name) }

    validate :name_must_be_available
  end

  class_methods do
    def name_max
      self::NAME_MAX
    end
  end

  private

  def name_must_be_available
    if name.blank?
      errors.add(:base, self.class.blank_message)
    elsif name.length > self.class.name_max
      errors.add(:base, self.class.too_long_message)
    elsif self.class.active.where(company_id: company_id, name: name).where.not(id: id).exists?
      errors.add(:base, self.class.duplicate_message)
    end
  end
end
