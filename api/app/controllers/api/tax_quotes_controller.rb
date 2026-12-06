class Api::TaxQuotesController < ApplicationController
  before_action :require_active_user

  def show
    tax_name = current_user.company.tax_rate_names.find_by(id: params[:tax_rate_name_id])
    unless tax_name
      render_errors(["税区分を選択してください"])
      return
    end

    date = parse_date
    return if performed? || date.nil?

    price = parse_price
    return if performed? || price.nil?

    rate = tax_name.percent_on(date)
    if rate.nil?
      render_errors(["この日付の税率が設定されていません"])
      return
    end

    render json: {
      included_unit_price: TaxAmount.included_unit_price(price, rate),
      rate: rate,
      tax_rate_name: tax_name.name
    }
  end

  private

  def parse_date
    text = params[:on].to_s.strip
    return Date.current if text.empty?
    unless text.match?(/\A\d{4}-\d{2}-\d{2}\z/)
      render_errors(["日付を入力してください"])
      return nil
    end

    Date.iso8601(text)
  rescue Date::Error
    render_errors(["日付を入力してください"])
    nil
  end

  def parse_price
    text = params[:unit_price].to_s.strip
    text = "0" if text.empty?
    return text.to_i if text.match?(/\A\d+\z/) && text.to_i <= Item::PRICE_MAX

    render_errors(["税抜単価は0以上#{Item::PRICE_MAX}以下の整数で入力してください"])
    nil
  end
end
