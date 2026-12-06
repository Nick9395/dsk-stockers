class Api::TaxRateNamesController < ApplicationController
  before_action :require_master_editor

  def index
    names = current_user.company.tax_rate_names.includes(:tax_rates).order(:name, :id)
    render json: { tax_rate_names: names.map { |name| name_json(name) } }
  end

  def update
    tax_name = nil
    messages = []
    begin
      current_user.company.with_lock do
        tax_name = current_user.company.tax_rate_names.find_by(id: params[:id])
        unless tax_name
          messages = ["税率が見つかりません"]
          next
        end

        tax_name.name = params[:name]
        next if tax_name.save

        messages = tax_name.errors.map(&:full_message)
        tax_name = nil
      end
    rescue ActiveRecord::RecordNotUnique
      tax_name = nil
      messages = ["この税率名はすでに使われています"]
    end

    if tax_name
      render json: { tax_rate_name: { id: tax_name.id, name: tax_name.name } }
    else
      status = messages == ["税率が見つかりません"] ? :not_found : :unprocessable_entity
      render_errors(messages.presence || ["税率を保存できませんでした。"], status: status)
    end
  end

  private

  def name_json(tax_name)
    rates = tax_name.tax_rates.sort_by { |rate| [rate.effective_on, rate.id] }.reverse
    {
      id: tax_name.id,
      name: tax_name.name,
      rates: rates.map { |rate| { id: rate.id, rate: rate.rate, effective_on: rate.effective_on.iso8601 } }
    }
  end
end
