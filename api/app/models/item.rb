class Item < ApplicationRecord
  KINDS = %w[consumable loan].freeze
  LIMIT = 1000
  NAME_MAX = 50
  UNIT_MAX = 12
  CATEGORY_MAX = 50
  NUMBER_MAX = 50
  BARCODE_MAX = 255
  NOTE_MAX = 500
  PRICE_MAX = 99_999_999
  REORDER_MAX = BigDecimal("9999999.999")

  belongs_to :company
  belongs_to :tax_rate_name, optional: true

  scope :active, -> { where(deleted_at: nil) }

  normalizes :name, :unit, :category, :management_number, :barcode, :note,
             with: ->(value) { TextNormalizer.strip_text(value) }

  before_validation :clear_blank_amounts
  validate :fields_must_be_usable
  after_commit :fulfill_item_requests, on: [:create, :update]

  def self.limit
    LIMIT
  end

  def fulfill_item_requests
    ItemRequest.fulfill_for_item(self)
  end

  def self.unique_error_message(error)
    if error.message.include?("barcode")
      "このバーコードはすでに使われています"
    else
      "この品名はすでに使われています"
    end
  end

  private

  def clear_blank_amounts
    self.unit_price = nil if unit_price_before_type_cast.blank?
    self.reorder_point = nil if reorder_point_before_type_cast.blank?
  end

  def fields_must_be_usable
    if name.blank?
      errors.add(:base, "品名を入力してください")
    elsif name.length > NAME_MAX
      errors.add(:base, "品名は#{NAME_MAX}文字以内で入力してください")
    elsif company.items.active.where(name: name).where.not(id: id).exists?
      errors.add(:base, "この品名はすでに使われています")
    end

    errors.add(:base, "管理種別を選択してください") unless KINDS.include?(kind)

    if unit.blank?
      errors.add(:base, "単位を入力してください")
    elsif unit.length > UNIT_MAX
      errors.add(:base, "単位は#{UNIT_MAX}文字以内で入力してください")
    end

    errors.add(:base, "税区分を選択してください") if tax_rate_name.nil? || tax_rate_name.company_id != company_id
    validate_unit_price
    validate_reorder_point
    errors.add(:base, "カテゴリーは#{CATEGORY_MAX}文字以内で入力してください") if category.present? && category.length > CATEGORY_MAX
    errors.add(:base, "管理番号は#{NUMBER_MAX}文字以内で入力してください") if management_number.present? && management_number.length > NUMBER_MAX
    validate_barcode
    errors.add(:base, "備考は#{NOTE_MAX}文字以内で入力してください") if note.present? && note.length > NOTE_MAX
  end

  def validate_unit_price
    raw_price = unit_price_before_type_cast
    return if raw_price.blank?
    return if raw_price.to_s.match?(/\A\d+\z/) && raw_price.to_i <= PRICE_MAX

    errors.add(:base, "税抜単価は0以上#{PRICE_MAX}以下の整数で入力してください")
  end

  def validate_reorder_point
    raw_point = reorder_point_before_type_cast
    return if raw_point.blank?

    if !raw_point.to_s.match?(/\A\d+(\.\d{1,3})?\z/)
      errors.add(:base, "発注点は0以上の数値で、小数は3桁までで入力してください")
    elsif raw_point.to_d > REORDER_MAX
      errors.add(:base, "発注点は9999999.999以下で入力してください")
    end
  end

  def validate_barcode
    return if barcode.blank?

    if barcode.length > BARCODE_MAX
      errors.add(:base, "バーコードは#{BARCODE_MAX}文字以内で入力してください")
    elsif company.items.active.where(barcode: barcode).where.not(id: id).exists?
      errors.add(:base, "このバーコードはすでに使われています")
    end
  end
end
