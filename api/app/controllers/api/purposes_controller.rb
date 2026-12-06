class Api::PurposesController < Api::CompanyNamesController
  private

  def collection_name
    :purposes
  end

  def record_name
    :purpose
  end

  def missing_message
    "用途が見つかりません"
  end
end
