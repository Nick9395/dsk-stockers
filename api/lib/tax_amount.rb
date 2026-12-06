# 税抜単価から税込単価を出し、税込の行金額から税抜と税額へ分ける。端数は円未満を切り捨てる。
module TaxAmount
  module_function

  def included_unit_price(excluded_price, rate)
    excluded = excluded_price.to_i
    return excluded if rate.to_i.zero?

    (BigDecimal(excluded) * (100 + rate.to_i) / 100).floor
  end

  def included_amount(unit_price, quantity)
    (BigDecimal(unit_price.to_s) * BigDecimal(quantity.to_s)).floor
  end

  def split(tax_included:, rate:)
    included = tax_included.to_i
    if rate.to_i.zero?
      return { tax_excluded_amount: included, tax_amount: 0, tax_included_amount: included }
    end

    excluded = (BigDecimal(included) * 100 / (100 + rate)).floor
    {
      tax_excluded_amount: excluded,
      tax_amount: included - excluded,
      tax_included_amount: included
    }
  end
end
