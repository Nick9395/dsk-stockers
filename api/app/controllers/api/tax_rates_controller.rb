class Api::TaxRatesController < ApplicationController
  before_action :require_master_editor

  def create
    rate = nil
    messages = []
    begin
      current_user.company.with_lock do
        tax_name = find_or_build_name
        rate = tax_name.tax_rates.build(rate: params[:rate].to_s.strip, effective_on: params[:effective_on].to_s.strip)
        next if tax_name.save

        messages = [tax_name, rate].flat_map { |row| row.errors.map(&:full_message) }.uniq
        rate = nil
      end
    rescue ActiveRecord::RecordNotUnique => error
      rate = nil
      messages = [unique_message(error)]
    end

    if rate
      render json: { tax_rate: rate_json(rate) }, status: :created
    else
      render_errors(messages.presence || ["税率を保存できませんでした。"])
    end
  end

  def update
    rate = nil
    messages = []
    begin
      current_user.company.with_lock do
        rate = find_rate
        next unless rate

        rate.rate = params[:rate].to_s.strip
        rate.effective_on = params[:effective_on].to_s.strip
        next if rate.save

        messages = rate.errors.map(&:full_message)
        rate = nil
      end
    rescue ActiveRecord::RecordNotUnique => error
      rate = nil
      messages = [unique_message(error)]
    end

    return if performed?

    if rate
      render json: { tax_rate: rate_json(rate) }
    else
      render_errors(messages.presence || ["税率を保存できませんでした。"])
    end
  end

  def destroy
    deleted = false
    current_user.company.with_lock do
      rate = find_rate
      next unless rate

      tax_name = rate.tax_rate_name
      if tax_name.tax_rates.one? && tax_name.items.exists?
        render_errors(["この税率は物品が使っているため削除できません"])
        next
      end

      rate.destroy!
      tax_name.destroy! if tax_name.tax_rates.reload.none?
      deleted = true
    end
    head :no_content if deleted
  rescue ActiveRecord::DeleteRestrictionError, ActiveRecord::RecordNotDestroyed
    render_errors(["この税率は物品が使っているため削除できません"]) unless performed?
  end

  private

  def find_or_build_name
    normalized = TextNormalizer.strip_text(params[:name])
    current_user.company.tax_rate_names.find_by(name: normalized) || current_user.company.tax_rate_names.build(name: params[:name])
  end

  def find_rate
    rate = TaxRate.joins(:tax_rate_name).where(tax_rate_names: { company_id: current_user.company.id }).find_by(id: params[:id])
    return rate if rate

    render_errors(["税率が見つかりません"], status: :not_found)
    nil
  end

  def rate_json(rate)
    {
      id: rate.id,
      tax_rate_name_id: rate.tax_rate_name_id,
      name: rate.tax_rate_name.name,
      rate: rate.rate,
      effective_on: rate.effective_on.iso8601
    }
  end

  def unique_message(error)
    if error.message.include?("effective_on")
      "この適用日の税率はすでにあります"
    else
      "この税率名はすでに使われています"
    end
  end
end
