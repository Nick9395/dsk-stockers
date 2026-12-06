# 新しい会社には、日本の消費税率を初期の名前として入れておく。あとから変えてよい。
module TaxRateDefaults
  ROWS = [
    ["標準", 10],
    ["軽減", 8],
    ["税なし", 0]
  ].freeze
  EFFECTIVE_ON = Date.new(2019, 10, 1)

  def self.install!
    return unless TaxRateName.table_exists?

    Company.find_each { |company| install_for(company) }
  end

  def self.install_for(company)
    ROWS.each do |name, rate|
      tax_name = company.tax_rate_names.find_or_create_by!(name: name)
      tax_name.tax_rates.find_or_create_by!(effective_on: EFFECTIVE_ON) do |row|
        row.rate = rate
      end
    end
  end
end
