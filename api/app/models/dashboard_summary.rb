class DashboardSummary
  LATEST_LIMIT = 10

  def self.build(company:, year:)
    new(company, year).build
  end

  def initialize(company, year)
    @company = company
    @year = year
  end

  def build
    {
      latest: latest_json,
      contribution: {
        year: selected_year,
        years: years,
        counts: counts
      }
    }
  end

  private

  def years
    return @years if defined?(@years)

    current = Time.zone.today.year
    first_on = @company.movements.minimum(:occurred_on)
    first_year = first_on&.year || current
    first_year = current if first_year > current
    @years = (first_year..current).to_a.reverse
  end

  def selected_year
    return @selected_year if defined?(@selected_year)

    requested = @year.to_s
    number = requested.match?(/\A\d{4}\z/) ? requested.to_i : nil
    @selected_year = years.include?(number) ? number : Time.zone.today.year
  end

  # その年の記録件数。削除ログは movements に残らないので数えない。
  def counts
    range = Date.new(selected_year, 1, 1)..Date.new(selected_year, 12, 31)
    @company.movements.where(occurred_on: range).group(:occurred_on).count
            .transform_keys { |day| day.to_date.iso8601 }
  end

  def latest_json
    movements = @company.movements
                        .includes(:item, :storage_location, :staff_member)
                        .order(occurred_on: :desc, id: :desc)
                        .limit(LATEST_LIMIT)
                        .to_a
    counted = movements.reject { |movement| movement.kind == "trouble" || movement.storage_location_id.nil? }
    balances = MovementBalance.after_all(@company, counted)
    movements.map { |movement| latest_row(movement, balances) }
  end

  def latest_row(movement, balances)
    balance = if movement.kind == "trouble" || movement.storage_location_id.nil?
      nil
    else
      DecimalText.format(balances.fetch(movement.id))
    end
    {
      id: movement.id,
      kind: movement.kind,
      occurred_on: movement.occurred_on.iso8601,
      item_name: movement.item.name,
      unit: movement.item.unit,
      quantity: DecimalText.format(movement.quantity),
      balance: balance,
      storage_location_name: movement.storage_location&.name,
      staff_member_name: movement.staff_member&.name,
      trouble_reason: movement.trouble_reason
    }
  end
end
