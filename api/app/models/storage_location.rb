class StorageLocation < ApplicationRecord
  NAME_MAX = 100

  belongs_to :company

  scope :active, -> { where(deleted_at: nil) }

  normalizes :name, with: ->(name) { TextNormalizer.strip_text(name) }

  validate :name_must_be_available

  def self.unique_error_message(_error)
    "この保管場所名はすでに使われています"
  end

  private

  def name_must_be_available
    if name.blank?
      errors.add(:base, "保管場所名を入力してください")
    elsif name.length > NAME_MAX
      errors.add(:base, "保管場所名は#{NAME_MAX}文字以内で入力してください")
    elsif company.storage_locations.active.where(name: name).where.not(id: id).exists?
      errors.add(:base, "この保管場所名はすでに使われています")
    end
  end
end
