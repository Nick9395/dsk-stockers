class ItemRequest < ApplicationRecord
  KINDS = %w[unregistered_item registered_barcode other].freeze
  KIND_LABELS = {
    "unregistered_item" => "未登録物品の登録依頼",
    "registered_barcode" => "登録済み物品のバーコード登録依頼",
    "other" => "その他"
  }.freeze
  STATUSES = %w[open withdrawing completed dismissed withdrawn].freeze
  VISIBLE_STATUSES = %w[open withdrawing].freeze
  BODY_MAX = 100
  BARCODE_MAX = 255

  belongs_to :company
  belongs_to :user
  belongs_to :staff_member, optional: true
  belongs_to :item, optional: true

  scope :visible, -> { where(status: VISIBLE_STATUSES) }
  scope :open, -> { where(status: "open") }

  normalizes :barcode, with: ->(value) { TextNormalizer.strip_text(value) }
  normalizes :body, :withdrawal_reason, with: ->(value) { TextNormalizer.strip_text(value).to_s }

  before_validation :blank_to_empty
  validates :kind, inclusion: { in: KINDS }
  validates :status, inclusion: { in: STATUSES }
  validates :requested_on, presence: true

  def kind_label
    KIND_LABELS[kind]
  end

  def notice_date
    status == "withdrawing" ? withdrawal_on : requested_on
  end

  def self.submit(user, attrs)
    request = new(company: user.company, user: user)
    errors = request.assign_submission(attrs)
    return [nil, errors] if errors.any?

    request.save ? [request, []] : [nil, request.errors.map(&:full_message)]
  end

  def self.withdraw(user, target_id, attrs)
    target = user.company.item_requests.find_by(id: target_id, user_id: user.id)
    return [nil, ["取り下げる依頼を選んでください"]] unless target
    return [nil, ["この依頼は取り下げできません"]] unless target.status == "open"

    errors = target.assign_withdrawal(attrs)
    return [nil, errors] if errors.any?

    target.status = "withdrawing"
    target.save ? [target, []] : [nil, target.errors.map(&:full_message)]
  end

  # 保存したバーコードと同じ未処理依頼を、会社単位で完了にする。
  def self.fulfill_for_item(item)
    return if item.barcode.blank? || item.deleted_at.present?

    open.where(company_id: item.company_id, barcode: item.barcode).find_each { |request| request.update!(status: "completed") }
    open.where(company_id: item.company_id, kind: "registered_barcode", item_id: item.id, barcode: [nil, ""]).find_each do |request|
      request.update!(status: "completed")
    end
  end

  def assign_submission(attrs)
    errors = []
    self.kind = attrs[:kind].to_s
    self.requested_on = parse_date(attrs[:requested_on])
    self.body = attrs[:body]
    self.barcode = attrs[:barcode]
    self.staff_member_id = attrs[:staff_member_id].presence
    self.item_id = attrs[:item_id].presence
    self.status = "open"

    errors << "要件を選んでください" unless KINDS.include?(kind)
    errors.concat(date_errors(requested_on, attrs[:requested_on]))
    errors << "内容は#{BODY_MAX}文字以内で入力してください" if body.present? && body.length > BODY_MAX
    errors.concat(barcode_errors)
    errors.concat(staff_errors)
    errors.concat(item_errors)
    errors
  end

  def assign_withdrawal(attrs)
    errors = []
    self.withdrawal_on = parse_date(attrs[:requested_on])
    self.withdrawal_reason = attrs[:body]
    self.staff_member_id = attrs[:staff_member_id].presence if attrs.key?(:staff_member_id)

    errors.concat(date_errors(withdrawal_on, attrs[:requested_on]))
    errors << "取り下げ理由は#{BODY_MAX}文字以内で入力してください" if withdrawal_reason.present? && withdrawal_reason.length > BODY_MAX
    errors.concat(staff_errors)
    errors
  end

  def dismiss!
    return false unless status == "open"

    update!(status: "dismissed")
    true
  end

  def confirm_withdrawal!
    return false unless status == "withdrawing"

    update!(status: "withdrawn")
    true
  end

  private

  def blank_to_empty
    self.body = "" if body.nil?
    self.withdrawal_reason = "" if withdrawal_reason.nil?
  end

  def parse_date(value)
    Date.iso8601(value.to_s)
  rescue ArgumentError, TypeError
    nil
  end

  def date_errors(parsed, raw)
    return ["日付を選んでください"] if raw.blank? || parsed.nil?
    return ["日付は今日以前にしてください"] if parsed > Time.zone.today

    []
  end

  def barcode_errors
    return [] if barcode.blank?
    return ["バーコードは#{BARCODE_MAX}文字以内で入力してください"] if barcode.length > BARCODE_MAX

    []
  end

  def staff_errors
    return [] if staff_member_id.blank?

    staff = company.staff_members.active.find_by(id: staff_member_id)
    staff ? [] : ["職員を選び直してください"]
  end

  def item_errors
    if kind == "registered_barcode"
      return ["物品を選んでください"] if item_id.blank?

      found = company.items.active.find_by(id: item_id)
      return ["物品を選び直してください"] unless found

      self.item = found
      return []
    end

    self.item_id = nil
    []
  end
end
